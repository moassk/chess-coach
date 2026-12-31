import type { DrillRecord } from '../coach/drills/schedule';
import type { ReviewAnswer } from '../coach/talk/question';
import type { Rating } from '../coach/rating';
import { Game, otherColor, type Color } from '../engine/game';
import { continues, continuesTest, withAnswers, type Backup } from './backup';
import type { Database, SavedData } from './database';
import { playerRating } from './playerRating';
import {
  DEFAULT_CHOICES,
  isCounted,
  isVoided,
  type Choices,
  type GameRecord,
  type PlacementRecord,
  type PlayMode,
  type PracticeRecord,
} from './records';

export interface DataSnapshot {
  choices: Choices;
  /** من الأقدم إلى الأحدث */
  games: readonly GameRecord[];
  /** اختبارات المستوى، من الأقدم إلى الأحدث */
  placements: readonly PlacementRecord[];
  /** متى يرجع كل تمرين تدرّبت عليه، بمفتاح موقفه */
  drills: ReadonlyMap<string, DrillRecord>;
  /** الألغاز و«كمّل الفوز» والافتتاحيات، بمفتاح practiceKey */
  practice: ReadonlyMap<string, PracticeRecord>;
  /** المباراة التي لم تكتمل في كل وضع، ويكملها زر الوضع في الرئيسية */
  unfinished: Readonly<Record<PlayMode, GameRecord | null>>;
  /** نقاطك، محسوبة من أول اختبار والمصنفات المنتهية */
  rating: Rating;
  /** آخر مباراة اكتملت، وتعرضها شاشة النهاية. ليست ملغاة */
  lastFinished: GameRecord | null;
  /** فيه شي ما انحفظ على الجهاز */
  saveFailed: boolean;
}

/** أطول انتظار للقراءة قبل فتح التطبيق بدونها. iOS قد يعلّق القاعدة بدون خطأ. */
const LOAD_LIMIT_MS = 3_000;
const RETRY_MS = 5_000;

interface Started {
  startedAt: string;
}
const byStart = (a: Started, b: Started) => a.startedAt.localeCompare(b.startedAt);

const isOpen = ({ outcome, abandoned }: GameRecord) => outcome === null && !abandoned;

/** سجلات بمفتاح، وما لم يُكتب منها بعد: المتغيّر والمحذوف. */
class KeyedRecords<T extends { key: string }> {
  saved = new Map<string, T>();
  readonly unsaved = new Map<string, T>();
  readonly forgotten = new Set<string>();

  put(records: readonly T[]): void {
    for (const record of records) {
      this.saved.set(record.key, record);
      this.unsaved.set(record.key, record);
      this.forgotten.delete(record.key);
    }
  }

  /** false: لا شيء منها موجود */
  forget(keys: readonly string[]): boolean {
    const known = keys.filter((key) => this.saved.has(key));
    for (const key of known) {
      this.saved.delete(key);
      this.unsaved.delete(key);
      this.forgotten.add(key);
    }
    return known.length > 0;
  }

  /** المحفوظ على الجهاز، وما تغيّر في هذه الجلسة أحدث منه. */
  merge(records: readonly T[]): void {
    this.saved = new Map([...records.map((record) => [record.key, record] as const), ...this.saved]);
  }

  /** كُتبت. ما تغيّر أثناء الكتابة يبقى معلّمًا، وله كتابته. */
  written(records: readonly T[], forgotten: readonly string[]): void {
    for (const record of records) {
      if (this.unsaved.get(record.key) === record) this.unsaved.delete(record.key);
    }
    for (const key of forgotten) this.forgotten.delete(key);
  }

  clear(): void {
    this.saved.clear();
    this.unsaved.clear();
    this.forgotten.clear();
  }
}

/** سجل خربان لا يوقف التطبيق: يبقى محفوظًا ولا يُعرض للإكمال. */
function isBroken({ moves, outcome }: GameRecord): boolean {
  if (outcome) return false;
  try {
    return new Game(moves).position.outcome !== null;
  } catch {
    return true;
  }
}

/**
 * بيانات اللاعب: نسخة في الذاكرة تقرأ منها الشاشات، وكل تغيير يُكتب على الجهاز بعدها مباشرة.
 * ما لم يُكتب يبقى معلّمًا ويُعاد حفظه، و saveFailed صحيح إلى أن ينحفظ.
 */
export class LocalData {
  readonly #database: Database;
  readonly #requestPersistence: () => void;
  readonly #listeners = new Set<() => void>();
  #games = new Map<string, GameRecord>();
  #placements = new Map<string, PlacementRecord>();
  readonly #drills = new KeyedRecords<DrillRecord>();
  readonly #practice = new KeyedRecords<PracticeRecord>();
  /** معرّفات السجلات الخربانة، تُفحص مرة عند القراءة */
  #broken = new Set<string>();
  #choices = DEFAULT_CHOICES;
  #snapshot: DataSnapshot;
  /** تغييرات هذه الجلسة، تغلب المحفوظ إذا تأخرت قراءته */
  #changes: Partial<Choices> = {};
  #loaded = false;
  #saveFailed = false;
  #unsavedGames = new Map<string, GameRecord>();
  #unsavedPlacements = new Map<string, PlacementRecord>();
  #choicesUnsaved = false;
  #clearUnsaved = false;
  readonly #writing = new Set<Promise<void>>();
  #retry: ReturnType<typeof setTimeout> | undefined;
  #persistenceAsked = false;

  constructor(database: Database, requestPersistence: () => void = () => undefined) {
    this.#database = database;
    this.#requestPersistence = requestPersistence;
    this.#snapshot = this.#read();
  }

  get snapshot(): DataSnapshot {
    return this.#snapshot;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** يقرأ المحفوظ. إذا فشل أو تأخر يفتح التطبيق بدونه، ويحاول من جديد قبل أول حفظ. */
  async load(): Promise<void> {
    const reading = this.#readSaved();
    const limit = new Promise<'late'>((resolve) => setTimeout(() => resolve('late'), LOAD_LIMIT_MS));
    try {
      if ((await Promise.race([reading, limit])) !== 'late') return;
      this.#setFailed(true);
      // وصلت متأخرة: تظهر البيانات وتختفي الرسالة
      reading.then(
        () => this.#setFailed(false),
        () => undefined,
      );
    } catch {
      this.#setFailed(true);
    }
  }

  changeChoices(change: Partial<Choices>): void {
    this.#changes = { ...this.#changes, ...change };
    this.#choices = { ...this.#choices, ...change };
    this.#choicesUnsaved = true;
    this.#publish();
    this.#save();
  }

  saveGame(game: GameRecord): void {
    this.#games.set(game.id, game);
    this.#unsavedGames.set(game.id, game);
    this.#publish();
    this.#save();
    this.#askPersistence();
  }

  /**
   * «ابدأ جديدة»: كل ناقصة في الوضع تنتهي بلا نتيجة وتبقى في السجل. كلها، حتى لا ترجع أقدم منها مكانها.
   * المصنفة لا تُترك: تُكمل أو تُستسلم.
   */
  abandonUnfinished(mode: Exclude<PlayMode, 'rated'>): void {
    const savedAt = new Date().toISOString();
    for (const game of this.#games.values()) {
      if (game.mode === mode && isOpen(game) && !this.#broken.has(game.id)) this.saveGame({ ...game, savedAt, abandoned: true });
    }
  }

  /** اختبار المستوى بعد كل جواب ونقلة. */
  savePlacement(placement: PlacementRecord): void {
    this.#placements.set(placement.id, placement);
    this.#unsavedPlacements.set(placement.id, placement);
    this.#publish();
    this.#save();
    this.#askPersistence();
  }

  /** تمرين بعد جوابه. */
  saveDrills(records: readonly DrillRecord[]): void {
    if (records.length === 0) return;
    this.#drills.put(records);
    this.#publish();
    this.#save();
  }

  /** تمارين حُذفت مبارياتها كلها. */
  forgetDrills(keys: readonly string[]): void {
    if (!this.#drills.forget(keys)) return;
    this.#publish();
    this.#save();
  }

  /** لغز أو «كمّل الفوز» أو خط افتتاحية، بعد جوابه. */
  savePractice(records: readonly PracticeRecord[]): void {
    if (records.length === 0) return;
    this.#practice.put(records);
    this.#publish();
    this.#save();
    // قد يكون أول ما يُحفظ، قبل أي مباراة
    this.#askPersistence();
  }

  /** تدريب لم يعد له أصل. */
  forgetPractice(keys: readonly string[]): void {
    if (!this.#practice.forget(keys)) return;
    this.#publish();
    this.#save();
  }

  #askPersistence(): void {
    if (this.#persistenceAsked) return;
    this.#persistenceAsked = true;
    this.#requestPersistence();
  }

  /** جواب في المراجعة. جواب جديد على النقلة نفسها يحل محل القديم. */
  saveAnswer(id: string, answer: ReviewAnswer): void {
    const game = this.#games.get(id);
    if (!game) return;
    const others = (game.answers ?? []).filter(({ n }) => n !== answer.n);
    const answers = [...others, answer].sort((a, b) => a.n - b.n);
    this.saveGame({ ...game, savedAt: new Date().toISOString(), answers });
  }

  /**
   * يضيف المباريات الناقصة من ملف مفحوص، ولا يحذف الموجود. الاختيارات تؤخذ من الملف.
   * added: الجديدة، والموجودة التي أكملها الملف. kept: الموجودة كما هي.
   */
  restore({ games, placements, drills, practice, choices }: Backup): { added: number; kept: number } {
    const incoming = games.flatMap((game) => {
      const existing = this.#games.get(game.id);
      if (!existing || continues(game, existing)) return [game];
      // المباراة نفسها، وفي الملف أجوبة ليست هنا
      const merged = withAnswers(existing, game);
      return merged ? [merged] : [];
    });
    for (const game of incoming) {
      this.#games.set(game.id, game);
      this.#unsavedGames.set(game.id, game);
    }
    for (const placement of placements) {
      const existing = this.#placements.get(placement.id);
      if (existing && !continuesTest(placement, existing)) continue;
      this.#placements.set(placement.id, placement);
      this.#unsavedPlacements.set(placement.id, placement);
    }
    // الأحدث تدريبًا يغلب
    const newer = drills.filter(({ key, last }) => {
      const existing = this.#drills.saved.get(key);
      return !existing || last > existing.last;
    });
    this.saveDrills(newer);
    this.savePractice(
      practice.filter(({ key, at }) => {
        const existing = this.#practice.saved.get(key);
        return !existing || Date.parse(at) > Date.parse(existing.at);
      }),
    );
    // من فتح الإعدادات تجاوز أول دخول، حتى لو الملف أقدم منها
    this.changeChoices({ ...choices, welcomed: choices.welcomed || this.#choices.welcomed });
    return { added: incoming.length, kept: games.length - incoming.length };
  }

  /** «امسح التقدم»: كل المباريات والاختبارات والاختيارات. */
  clear(): void {
    this.#games.clear();
    this.#unsavedGames.clear();
    this.#placements.clear();
    this.#unsavedPlacements.clear();
    this.#drills.clear();
    this.#practice.clear();
    this.#choices = DEFAULT_CHOICES;
    this.#changes = {};
    this.#choicesUnsaved = false;
    this.#clearUnsaved = true;
    // لا نقرأ القديم بعد المسح
    this.#loaded = true;
    this.#publish();
    this.#save();
  }

  /** أول مباراة في كل وضع بالأبيض، ثم عكس لون آخر مباراة فيه. الملغاة كأنها لم تكن، فلا يُختار اللون بالاستسلام. */
  nextColor(mode: PlayMode): Color {
    const last = this.#snapshot.games.findLast((game) => game.mode === mode && !isVoided(game));
    return last ? otherColor(last.playerColor) : 'w';
  }

  /** ينتظر كل حفظ جارٍ. للاختبارات. */
  async settled(): Promise<void> {
    while (this.#writing.size > 0) await Promise.all(this.#writing);
  }

  async #readSaved(): Promise<void> {
    // محاولة ثانية باتصال جديد
    const saved = await this.#database.readAll().catch(() => this.#database.readAll());
    if (this.#loaded) return;
    this.#loaded = true;
    this.#merge(saved);
  }

  #merge({ games, placements, drills, practice, choices }: SavedData): void {
    this.#broken = new Set(games.filter(isBroken).map((game) => game.id));
    // ما لُعب في هذه الجلسة أحدث من المحفوظ
    this.#games = new Map([...games.map((game) => [game.id, game] as const), ...this.#games]);
    this.#placements = new Map([
      ...placements.map((placement) => [placement.id, placement] as const),
      ...this.#placements,
    ]);
    this.#drills.merge(drills);
    this.#practice.merge(practice);
    this.#choices = {
      ...DEFAULT_CHOICES,
      ...choices,
      ...this.#changes,
      settings: { ...DEFAULT_CHOICES.settings, ...choices?.settings, ...this.#changes.settings },
    };
    this.#publish();
  }

  /**
   * يكتب فورًا بدون انتظار الكتابة التي قبلها، فالإغلاق بعد النقلة مباشرة لا يضيّعها.
   * إذا فشلت تُعاد مرة بأحدث نسخة، لا بالنسخة التي فشلت، حتى لا يكتب القديم فوق الجديد.
   */
  #save(): void {
    clearTimeout(this.#retry);
    const writing = this.#writeUnsaved()
      .catch(() => this.#writeUnsaved())
      .then(
        () => this.#setFailed(false),
        () => {
          this.#setFailed(true);
          clearTimeout(this.#retry);
          this.#retry = setTimeout(() => this.#save(), RETRY_MS);
        },
      )
      .finally(() => this.#writing.delete(writing));
    this.#writing.add(writing);
  }

  async #writeUnsaved(): Promise<void> {
    // بدون قراءة المحفوظ أولًا نكتب فوق اختيارات قديمة ما شفناها
    if (!this.#loaded) await this.#readSaved();
    const clear = this.#clearUnsaved;
    const games = [...this.#unsavedGames.values()];
    const placements = [...this.#unsavedPlacements.values()];
    const drills = [...this.#drills.unsaved.values()];
    const forgotten = [...this.#drills.forgotten];
    const practice = [...this.#practice.unsaved.values()];
    const forgottenPractice = [...this.#practice.forgotten];
    const choices = this.#choicesUnsaved ? this.#choices : null;
    const records = [...games, ...placements, ...drills, ...forgotten, ...practice, ...forgottenPractice];
    if (!clear && records.length === 0 && !choices) return;

    await this.#database.write({ clear, games, placements, drills, forgotten, practice, forgottenPractice, choices });
    if (clear) this.#clearUnsaved = false;
    // ما تغيّر أثناء الكتابة يبقى معلّمًا، وله كتابته
    for (const game of games) {
      if (this.#unsavedGames.get(game.id) === game) this.#unsavedGames.delete(game.id);
    }
    for (const placement of placements) {
      if (this.#unsavedPlacements.get(placement.id) === placement) {
        this.#unsavedPlacements.delete(placement.id);
      }
    }
    this.#drills.written(drills, forgotten);
    this.#practice.written(practice, forgottenPractice);
    if (choices && choices === this.#choices) this.#choicesUnsaved = false;
  }

  #setFailed(failed: boolean): void {
    if (failed === this.#saveFailed) return;
    this.#saveFailed = failed;
    this.#publish();
  }

  #publish(): void {
    this.#snapshot = this.#read();
    for (const listener of this.#listeners) listener();
  }

  #read(): DataSnapshot {
    const games = [...this.#games.values()].sort(byStart);
    const placements = [...this.#placements.values()].sort(byStart);
    const unfinishedIn = (mode: PlayMode) =>
      games.findLast((game) => game.mode === mode && isOpen(game) && !this.#broken.has(game.id)) ?? null;
    return {
      choices: this.#choices,
      games,
      placements,
      // نسخة: من يقارن اللقطة بالتي قبلها يشوف أنها تغيّرت
      drills: new Map(this.#drills.saved),
      practice: new Map(this.#practice.saved),
      unfinished: {
        free: unfinishedIn('free'),
        training: unfinishedIn('training'),
        rated: unfinishedIn('rated'),
      },
      rating: playerRating(games, placements),
      lastFinished: games.findLast(isCounted) ?? null,
      saveFailed: this.#saveFailed,
    };
  }
}

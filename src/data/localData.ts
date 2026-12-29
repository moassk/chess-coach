import type { ReviewAnswer } from '../coach/talk/question';
import type { Rating } from '../coach/rating';
import { Game, otherColor, type Color } from '../engine/game';
import { continues, withAnswers, type Backup } from './backup';
import type { Database, SavedData } from './database';
import { playerRating } from './playerRating';
import { DEFAULT_CHOICES, type Choices, type GameRecord, type PlayMode } from './records';

export interface DataSnapshot {
  choices: Choices;
  /** من الأقدم إلى الأحدث */
  games: readonly GameRecord[];
  /** المباراة التي لم تكتمل في كل وضع، ويكملها زر الوضع في الرئيسية */
  unfinished: Readonly<Record<PlayMode, GameRecord | null>>;
  /** نقاطك، محسوبة من المصنفات المنتهية */
  rating: Rating;
  /** آخر مباراة اكتملت، وتعرضها شاشة النهاية */
  lastFinished: GameRecord | null;
  /** فيه شي ما انحفظ على الجهاز */
  saveFailed: boolean;
}

/** أطول انتظار للقراءة قبل فتح التطبيق بدونها. iOS قد يعلّق القاعدة بدون خطأ. */
const LOAD_LIMIT_MS = 3_000;
const RETRY_MS = 5_000;

const byStart = (a: GameRecord, b: GameRecord) => a.startedAt.localeCompare(b.startedAt);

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
  /** معرّفات السجلات الخربانة، تُفحص مرة عند القراءة */
  #broken = new Set<string>();
  #choices = DEFAULT_CHOICES;
  #snapshot: DataSnapshot;
  /** تغييرات هذه الجلسة، تغلب المحفوظ إذا تأخرت قراءته */
  #changes: Partial<Choices> = {};
  #loaded = false;
  #saveFailed = false;
  #unsavedGames = new Map<string, GameRecord>();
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
    if (!this.#persistenceAsked) {
      this.#persistenceAsked = true;
      this.#requestPersistence();
    }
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
  restore({ games, choices }: Backup): { added: number; kept: number } {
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
    // من فتح الإعدادات تجاوز أول دخول، حتى لو الملف أقدم منها
    this.changeChoices({ ...choices, welcomed: choices.welcomed || this.#choices.welcomed });
    return { added: incoming.length, kept: games.length - incoming.length };
  }

  /** «امسح التقدم»: كل المباريات والاختيارات. */
  clear(): void {
    this.#games.clear();
    this.#unsavedGames.clear();
    this.#choices = DEFAULT_CHOICES;
    this.#changes = {};
    this.#choicesUnsaved = false;
    this.#clearUnsaved = true;
    // لا نقرأ القديم بعد المسح
    this.#loaded = true;
    this.#publish();
    this.#save();
  }

  /** أول مباراة في كل وضع بالأبيض، ثم عكس لون آخر مباراة فيه. */
  nextColor(mode: PlayMode): Color {
    const last = this.#snapshot.games.findLast((game) => game.mode === mode);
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

  #merge({ games, choices }: SavedData): void {
    this.#broken = new Set(games.filter(isBroken).map((game) => game.id));
    // ما لُعب في هذه الجلسة أحدث من المحفوظ
    this.#games = new Map([...games.map((game) => [game.id, game] as const), ...this.#games]);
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
    const choices = this.#choicesUnsaved ? this.#choices : null;
    if (!clear && games.length === 0 && !choices) return;

    await this.#database.write({ clear, games, choices });
    if (clear) this.#clearUnsaved = false;
    // ما تغيّر أثناء الكتابة يبقى معلّمًا، وله كتابته
    for (const game of games) {
      if (this.#unsavedGames.get(game.id) === game) this.#unsavedGames.delete(game.id);
    }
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
    const unfinishedIn = (mode: PlayMode) =>
      games.findLast((game) => game.mode === mode && !game.outcome && !this.#broken.has(game.id)) ??
      null;
    return {
      choices: this.#choices,
      games,
      unfinished: {
        free: unfinishedIn('free'),
        training: unfinishedIn('training'),
        rated: unfinishedIn('rated'),
      },
      rating: playerRating(games),
      lastFinished: games.findLast(({ outcome }) => outcome !== null) ?? null,
      saveFailed: this.#saveFailed,
    };
  }
}

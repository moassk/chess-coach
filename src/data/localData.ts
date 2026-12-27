import { Game, otherColor, type Color } from '../engine/game';
import type { Database, SavedData } from './database';
import { DEFAULT_CHOICES, type Choices, type GameRecord } from './records';

export interface DataSnapshot {
  choices: Choices;
  /** من الأقدم إلى الأحدث */
  games: readonly GameRecord[];
  /** المباراة اللي ما اكتملت، ويكملها زر «كمّل مباراتك» */
  unfinished: GameRecord | null;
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
  #saving: Promise<void> | null = null;
  #saveAgain = false;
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
    void this.#save();
  }

  saveGame(game: GameRecord): void {
    this.#games.set(game.id, game);
    this.#unsavedGames.set(game.id, game);
    this.#publish();
    void this.#save();
    if (!this.#persistenceAsked) {
      this.#persistenceAsked = true;
      this.#requestPersistence();
    }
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
    void this.#save();
  }

  /** أول مباراة بالأبيض، ثم عكس لون آخر مباراة. */
  nextColor(): Color {
    const last = this.#snapshot.games[this.#snapshot.games.length - 1];
    return last ? otherColor(last.playerColor) : 'w';
  }

  /** ينتظر كل حفظ جارٍ. للاختبارات. */
  async settled(): Promise<void> {
    while (this.#saving) await this.#saving;
  }

  async #readSaved(): Promise<void> {
    const saved = await this.#database.readAll();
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

  /** عملية حفظ واحدة في كل وقت، وأي تغيير أثناءها يُحفظ بعدها. */
  #save(): Promise<void> {
    if (this.#saving) {
      this.#saveAgain = true;
      return this.#saving;
    }
    clearTimeout(this.#retry);
    this.#saving = this.#writeAll().finally(() => {
      this.#saving = null;
      if (this.#saveFailed) this.#retry = setTimeout(() => void this.#save(), RETRY_MS);
    });
    return this.#saving;
  }

  async #writeAll(): Promise<void> {
    do {
      this.#saveAgain = false;
      try {
        await this.#writeOnce();
        this.#setFailed(false);
      } catch {
        this.#setFailed(true);
      }
    } while (this.#saveAgain);
  }

  async #writeOnce(): Promise<void> {
    // بدون قراءة المحفوظ أولًا نكتب فوق اختيارات قديمة ما شفناها
    if (!this.#loaded) await this.#readSaved();
    if (this.#clearUnsaved) {
      await this.#database.clear();
      this.#clearUnsaved = false;
    }
    for (const [id, game] of [...this.#unsavedGames]) {
      await this.#database.saveGame(game);
      if (this.#unsavedGames.get(id) === game) this.#unsavedGames.delete(id);
    }
    if (this.#choicesUnsaved) {
      const choices = this.#choices;
      await this.#database.saveChoices(choices);
      if (choices === this.#choices) this.#choicesUnsaved = false;
    }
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
    return {
      choices: this.#choices,
      games,
      unfinished: games.findLast(({ id, outcome }) => !outcome && !this.#broken.has(id)) ?? null,
      saveFailed: this.#saveFailed,
    };
  }
}

import { collectDrills, type Drill, type MistakesOfGame } from '../coach/drills/collect';
import type { GameMistake } from '../coach/drills/mistakes';
import { dayOf, withSaneClock, type Day } from '../coach/drills/schedule';
import type { Analyses } from './analyses';
import type { DataSnapshot, LocalData } from './localData';
import type { GameRecord } from './records';

export interface DrillShelf {
  /** كل التمارين من المباريات المحللة، الأكبر خسارة أولًا */
  drills: readonly Drill[];
  /** المباريات المحللة، الأقدم أولًا، وغلطاتها */
  games: readonly MistakesOfGame[];
  /** منتهية ولا تحليل محفوظ لها، الأحدث أولًا: خرجت قبل أن يكتمل، أو رجعت من نسخة احتياطية */
  waiting: readonly GameRecord[];
  /** مرّ على كل المباريات. قبله الأعداد ناقصة */
  isReady: boolean;
}

const EMPTY: DrillShelf = { drills: [], games: [], waiting: [], isReady: false };
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** بين مباراة ومباراة لم تُحسب غلطاتها من قبل، حتى لا تتجمد الشاشة. */
const REST_MS = 30;

/**
 * تمارين غلطاتك: تُحسب من السجلات وتحليلها المحفوظ، ولا يُحفظ منها إلا متى يرجع كل تمرين.
 * يعمل وشاشة تعرضه مفتوحة فقط (watch)، فلا يزاحم مباراة جارية.
 */
export class DrillBook {
  readonly #data: LocalData;
  readonly #analyses: Analyses;
  readonly #today: () => Day;
  readonly #listeners = new Set<() => void>();
  readonly #mistakes = new Map<string, readonly GameMistake[]>();
  #shelf = EMPTY;
  #watchers = 0;
  #running: Promise<void> | null = null;
  #stale = true;

  constructor(data: LocalData, analyses: Analyses, today: () => Day = () => dayOf(new Date())) {
    this.#data = data;
    this.#analyses = analyses;
    this.#today = today;
    const changed = () => {
      this.#stale = true;
      void this.#run();
    };
    let games: DataSnapshot['games'] = data.snapshot.games;
    data.subscribe(() => {
      // كل تغيير ينشر لقطة. يهمنا المباريات وحدها
      if (sameGames(games, data.snapshot.games)) return;
      games = data.snapshot.games;
      changed();
    });
    // التحليل ينشر مع كل موقف. يهمنا اكتماله
    analyses.subscribe(() => {
      const isNew = ({ id, outcome }: GameRecord) =>
        outcome !== null && !this.#mistakes.has(id) && analyses.state(id).status === 'ready';
      if (games.some(isNew)) changed();
    });
  }

  get shelf(): DrillShelf {
    return this.#shelf;
  }

  get today(): Day {
    return this.#today();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** شاشة تحتاجه فُتحت. يرجع دالة إغلاقها. */
  watch(): () => void {
    this.#watchers += 1;
    void this.#run();
    return () => void (this.#watchers -= 1);
  }

  /** ينتظر أن يُجمع كل ما اكتمل تحليله. */
  collected(): Promise<void> {
    return this.#run();
  }

  #run(): Promise<void> {
    this.#running ??= (async () => {
      while (this.#stale && this.#watchers > 0) await this.#read();
    })().finally(() => {
      this.#running = null;
    });
    return this.#running;
  }

  async #read(): Promise<void> {
    this.#stale = false;
    const finished = this.#data.snapshot.games.filter(({ outcome }) => outcome !== null);
    const games: MistakesOfGame[] = [];
    const waiting: GameRecord[] = [];
    for (const game of finished) {
      const mistakes = await this.#mistakesOf(game);
      if (this.#watchers === 0) {
        this.#stale = true;
        return;
      }
      const { id, startedAt, playerColor } = game;
      if (mistakes) games.push({ id, startedAt, playerColor, mistakes });
      else waiting.unshift(game);
    }
    this.#shelf = { drills: collectDrills(games), games, waiting, isReady: true };
    this.#tidy(this.#shelf.drills);
    for (const listener of this.#listeners) listener();
  }

  async #mistakesOf(game: GameRecord): Promise<readonly GameMistake[] | undefined> {
    const known = this.#mistakes.get(game.id);
    if (known) return known;
    const found = await this.#analyses.mistakes(game);
    if (found) {
      this.#mistakes.set(game.id, found);
      await pause(REST_MS);
    }
    return found;
  }

  /** الساعة رجعت، أو حُذفت كل مباريات تمرين. مباراة لم تُحلل بعد على هذا الجهاز ليست محذوفة. */
  #tidy(drills: readonly Drill[]): void {
    const { games, drills: records } = this.#data.snapshot;
    const ids = new Set(games.map(({ id }) => id));
    const keys = new Set(drills.map(({ key }) => key));
    const orphans = [...records.values()].filter(({ key, games: from }) => !keys.has(key) && !from.some((id) => ids.has(id)));
    this.#data.forgetDrills(orphans.map(({ key }) => key));
    const today = this.#today();
    const sane = [...records.values()].filter((record) => !orphans.includes(record) && record.last > today);
    this.#data.saveDrills(sane.map((record) => withSaneClock(record, today)));
  }
}

const sameGames = (a: DataSnapshot['games'], b: DataSnapshot['games']) =>
  a.length === b.length && a.every((game, i) => game.id === b[i]?.id && game.outcome === b[i]?.outcome);

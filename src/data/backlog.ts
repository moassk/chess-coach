import type { Analyses } from './analyses';
import type { GameRecord } from './records';

export interface BacklogState {
  /** رقم المباراة التي تُحلل الآن، من total */
  at: number;
  total: number;
  /** تعطل المحرك. الضغط ثانية يكمل */
  failed: boolean;
}

/**
 * «حلّلها»: مباريات منتهية بلا تحليل، واحدة واحدة بترتيبها. لا يبدأ إلا بضغطة، ويقف مع خروج شاشته، فلا يزاحم
 * مباراة. ما اكتمل محفوظ، والتي في نصها تكمل من مكانها في المرة الثانية ما دام التطبيق مفتوحًا.
 */
export class Backlog {
  readonly #analyses: Analyses;
  readonly #listeners = new Set<() => void>();
  #state: BacklogState | null = null;
  /** يتغير مع كل بداية ووقوف: ما بدأ قبله يقف */
  #run = 0;
  #current: string | null = null;

  constructor(analyses: Analyses) {
    this.#analyses = analyses;
  }

  /** null: لا يحلل الآن */
  get state(): BacklogState | null {
    return this.#state;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** games الأحدث أولًا. collected ينتظر أن تُجمع غلطاتها، قبل أن يختفي التقدم. */
  async start(games: readonly GameRecord[], collected: () => Promise<void>): Promise<void> {
    if (games.length === 0 || (this.#state && !this.#state.failed)) return;
    const run = (this.#run += 1);
    const isOn = () => this.#run === run;
    for (const [i, game] of games.entries()) {
      this.#current = game.id;
      this.#set({ at: i + 1, total: games.length, failed: false });
      const isDone = await this.#analyses.complete(game, isOn);
      if (!isOn()) return;
      if (!isDone) return this.#set({ at: i + 1, total: games.length, failed: true });
    }
    this.#current = null;
    await collected();
    if (isOn()) this.#set(null);
  }

  stop(): void {
    this.#run += 1;
    if (this.#current !== null) this.#analyses.pause(this.#current);
    this.#current = null;
    if (this.#state) this.#set(null);
  }

  #set(state: BacklogState | null): void {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }
}

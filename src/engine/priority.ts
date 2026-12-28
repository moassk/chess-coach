import type { MoveRequest, Opponent } from './match';

/**
 * الخصم أولًا: التحليل يتوقف من طلب نقلته إلى أن يرد، وأثناء تحميل محركه.
 * hold هي GameAnalyzer.hold، وترجع دالة تنهي التوقف.
 */
export class PriorityOpponent implements Opponent {
  readonly #opponent: Opponent;
  readonly #hold: () => () => void;

  constructor(opponent: Opponent, hold: () => () => void) {
    this.#opponent = opponent;
    this.#hold = hold;
  }

  prepare(onProgress: (ratio: number) => void): Promise<void> {
    return this.#first(() => this.#opponent.prepare(onProgress));
  }

  choose(request: MoveRequest): Promise<string> {
    return this.#first(() => this.#opponent.choose(request));
  }

  async #first<T>(work: () => Promise<T>): Promise<T> {
    const release = this.#hold();
    try {
      return await work();
    } finally {
      release();
    }
  }
}

import { ActiveTimer, withActiveLimit } from '../activeTimer';
import type { MoveRequest, Opponent } from '../match';
import { opponentElos, pickMove } from '../pick';
import { Maia } from './client';
import type { MaiaInput, MaiaResult } from './session';

/** النقلة تأخذ أقل من 0.1 ثانية على الآيفون. 4 ثوان بدون رد تعني أن المحرك توقف. */
const REPLY_LIMIT_MS = 4_000;
/** التحميل قد يطول، فالمهلة تبدأ من جديد مع كل تقدم. */
const STALLED_LOAD_MS = 20_000;

/** خصم Maia. المحرك يُحمَّل مرة ويبقى لكل المباريات، وإذا توقف يُعاد تشغيله. */
export class MaiaOpponent implements Opponent {
  #maia: Maia | null = null;
  #ready: Promise<Maia> | null = null;
  #onProgress: (ratio: number) => void = () => undefined;
  readonly #random: () => number;

  constructor(random: () => number = Math.random) {
    this.#random = random;
  }

  async prepare(onProgress: (ratio: number) => void): Promise<void> {
    this.#onProgress = onProgress;
    await this.#engine();
  }

  async choose({ fen, strength, playerPoints }: MoveRequest): Promise<string> {
    const { moves } = await this.evaluate({ fen, ...opponentElos(strength, playerPoints) });
    return pickMove(moves, this.#random);
  }

  /** محاولة، وإذا فشلت يُعاد تشغيل المحرك وتُعاد مرة واحدة. بعدها يُترك القرار للاعب. */
  async evaluate(input: MaiaInput): Promise<MaiaResult> {
    try {
      return await this.#evaluate(input);
    } catch {
      this.close();
      return this.#evaluate(input);
    }
  }

  close(): void {
    this.#maia?.close();
    this.#maia = null;
    this.#ready = null;
  }

  async #evaluate(input: MaiaInput): Promise<MaiaResult> {
    const maia = await this.#engine();
    return withActiveLimit(maia.evaluate(input), REPLY_LIMIT_MS, 'المحرك لم يرد');
  }

  #engine(): Promise<Maia> {
    this.#ready ??= this.#start().catch((error: unknown) => {
      this.close();
      throw error;
    });
    return this.#ready;
  }

  async #start(): Promise<Maia> {
    const maia = new Maia();
    this.#maia = maia;
    const timer = new ActiveTimer(STALLED_LOAD_MS, 'تحميل المحرك توقف');
    try {
      const loading = maia.load((ratio) => {
        timer.restart();
        this.#onProgress(ratio);
      });
      await Promise.race([loading, timer.expired]);
      return maia;
    } finally {
      timer.stop();
    }
  }
}

/**
 * زمن كل نقلة لك: من ظهور موقفك إلى أن تلعب، بلا وقت إخفاء الصفحة.
 * نقلة رجعت (تراجع، أو أرجعها المدرب) يكمل زمنها من مكانه، لأن التفكير في الموقف نفسه.
 */
export class MoveClock {
  readonly #now: () => number;
  /** كم أُنفق في كل موقف، برقمه: عدد النقلات قبله */
  readonly #spent = new Map<number, number>();
  /** الموقف الذي دوره لك الآن */
  #ply: number | null = null;
  #since = 0;
  #hidden = false;

  constructor(now: () => number = () => performance.now()) {
    this.#now = now;
  }

  /** الدور لك في هذا الموقف. null: ليس دورك. */
  turn(ply: number | null): void {
    if (ply === this.#ply) return;
    this.#settle();
    this.#ply = ply;
  }

  /** الصفحة اختفت أو رجعت. */
  hidden(isHidden: boolean): void {
    if (isHidden === this.#hidden) return;
    this.#settle();
    this.#hidden = isHidden;
  }

  /** زمن النقلة التي لُعبت من هذا الموقف، بالمللي ثانية. null: ما كان الدور لك فيه في هذه الجلسة. */
  spent(ply: number): number | null {
    this.#settle();
    const spent = this.#spent.get(ply);
    return spent === undefined ? null : Math.round(spent);
  }

  #settle(): void {
    const now = this.#now();
    if (this.#ply !== null) {
      const more = this.#hidden ? 0 : now - this.#since;
      this.#spent.set(this.#ply, (this.#spent.get(this.#ply) ?? 0) + more);
    }
    this.#since = now;
  }
}

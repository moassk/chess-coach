const TICK_MS = 250;

/**
 * مهلة تحسب الوقت الذي كان فيه التطبيق يعمل فقط.
 * الآيفون يجمّد الصفحة والمحرك معًا إذا خرجت للتطبيقات، فالمهلة العادية تنتهي ظلمًا لحظة رجوعك.
 */
export class ActiveTimer {
  /** يُرفض إذا انتهت المهلة. */
  readonly expired: Promise<never>;
  #left: number;
  readonly #limit: number;
  readonly #interval: ReturnType<typeof setInterval>;

  constructor(limitMs: number, message: string) {
    this.#limit = limitMs;
    this.#left = limitMs;
    let last = performance.now();
    let reject: (error: Error) => void = () => undefined;
    this.expired = new Promise<never>((_, fail) => {
      reject = fail;
    });
    // قد لا ينتظرها أحد إذا انتهى العمل قبلها
    this.expired.catch(() => undefined);
    this.#interval = setInterval(() => {
      const now = performance.now();
      // فجوة كبيرة تعني أن الصفحة كانت مجمّدة، فلا تُحسب كلها
      this.#left -= Math.min(now - last, TICK_MS * 2);
      last = now;
      if (this.#left <= 0) {
        this.stop();
        reject(new Error(message));
      }
    }, TICK_MS);
  }

  /** تقدّم جديد: تبدأ المهلة من أولها. */
  restart(): void {
    this.#left = this.#limit;
  }

  stop(): void {
    clearInterval(this.#interval);
  }
}

/** ينتظر العمل، ويرفض إذا انتهت المهلة قبله. */
export async function withActiveLimit<T>(
  work: Promise<T>,
  limitMs: number,
  message: string,
): Promise<T> {
  const timer = new ActiveTimer(limitMs, message);
  try {
    return await Promise.race([work, timer.expired]);
  } finally {
    timer.stop();
  }
}

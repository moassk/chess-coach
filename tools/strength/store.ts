import { appendFileSync, existsSync, mkdirSync, readFileSync, truncateSync } from 'node:fs';
import { dirname } from 'node:path';
import { elosOf, type GameResult } from './game';
import type { Pairing } from './plan';

const same = (one: unknown, two: unknown) => JSON.stringify(one) === JSON.stringify(two);

/**
 * النتائج في ملف نصي، سطر لكل مباراة، يُكتب عند نهايتها.
 * إذا انقطع البرنامج أثناء الكتابة يُحذف السطر الناقص، وتُعاد مباراته.
 */
export class ResultStore {
  readonly #path: string;
  readonly #results = new Map<string, GameResult>();

  constructor(path: string, plan: readonly Pairing[]) {
    this.#path = path;
    mkdirSync(dirname(path), { recursive: true });
    if (!existsSync(path)) return;
    const text = readFileSync(path, 'utf8');
    const complete = text.slice(0, text.lastIndexOf('\n') + 1);
    if (complete !== text) truncateSync(path, Buffer.byteLength(complete));
    for (const line of complete.split('\n').filter(Boolean)) {
      const result = JSON.parse(line) as GameResult;
      const pairing = plan.find(({ id }) => id === result.pair);
      // نتيجة بإعداد ثانٍ، أو قبل تغيّر دالة القوة، لا تُخلط مع هذا القياس
      const matches =
        pairing &&
        same(pairing.a, result.a) &&
        same(pairing.b, result.b) &&
        same(pairing.archived ? undefined : elosOf(pairing), result.elos) &&
        result.seed === pairing.firstSeed + result.game;
      if (!matches) throw new Error(`مباراة من قياس مختلف في ${path}: ${line.slice(0, 120)}`);
      this.#results.set(this.#key(result.pair, result.game), result);
    }
  }

  has(pair: string, game: number): boolean {
    return this.#results.has(this.#key(pair, game));
  }

  add(result: GameResult): void {
    appendFileSync(this.#path, `${JSON.stringify(result)}\n`);
    this.#results.set(this.#key(result.pair, result.game), result);
  }

  /** بترتيب رقم المباراة، لا بترتيب انتهائها. */
  of(pair: string): GameResult[] {
    return [...this.#results.values()]
      .filter((result) => result.pair === pair)
      .sort((one, two) => one.game - two.game);
  }

  #key(pair: string, game: number): string {
    return `${pair}#${game}`;
  }
}

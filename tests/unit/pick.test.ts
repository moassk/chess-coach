import { describe, expect, it } from 'vitest';
import { opponentElos, pickMove, seededRandom } from '../../src/engine/pick';

const MOVES = [
  { uci: 'e2e4', probability: 0.6 },
  { uci: 'd2d4', probability: 0.3 },
  { uci: 'a2a3', probability: 0.1 },
];

describe('اختيار نقلة الخصم', () => {
  it('حسب الاحتمال، لا الأعلى دائمًا', () => {
    const random = seededRandom(1);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 20_000; i += 1) {
      const uci = pickMove(MOVES, random);
      counts[uci] = (counts[uci] ?? 0) + 1;
    }
    for (const { uci, probability } of MOVES) {
      expect((counts[uci] ?? 0) / 20_000).toBeCloseTo(probability, 1);
    }
  });

  it('نفس البذرة تعطي نفس الاختيارات', () => {
    const run = (seed: number) => {
      const random = seededRandom(seed);
      return Array.from({ length: 30 }, () => pickMove(MOVES, random));
    };
    expect(run(7)).toEqual(run(7));
    expect(run(7)).not.toEqual(run(8));
  });

  it('أطراف المجال: 0 يعطي الأولى، وقريب من 1 يعطي الأخيرة', () => {
    expect(pickMove(MOVES, () => 0)).toBe('e2e4');
    expect(pickMove(MOVES, () => 0.999999)).toBe('a2a3');
    // مجموع ناقص بسبب التقريب
    expect(pickMove([{ uci: 'e2e4', probability: 0.9999 }], () => 1)).toBe('e2e4');
    expect(() => pickMove([], () => 0)).toThrow();
  });

  it('الخصم بقوته، واللاعب بنقاطه وأقلها 600', () => {
    expect(opponentElos(900, 700)).toEqual({ eloSelf: 900, eloOppo: 700 });
    expect(opponentElos(700, 400)).toEqual({ eloSelf: 700, eloOppo: 600 });
  });
});

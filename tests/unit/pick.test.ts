import { describe, expect, it } from 'vitest';
import {
  maiaElo,
  MIN_PROBABILITY,
  opponentElos,
  pickMove,
  seededRandom,
} from '../../src/engine/pick';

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

  it('النقلة النادرة جدًا (0.12%) لا تُختار أبدًا', () => {
    // احتمال 1...h6 في البلاغ، ومعه أسوأ الأرقام العشوائية: أول المجال وآخره
    const moves = [
      { uci: 'h7h6', probability: 0.0012 },
      { uci: 'e7e5', probability: 0.9976 },
      { uci: 'a7a6', probability: 0.0012 },
    ];
    expect(pickMove(moves, () => 0)).toBe('e7e5');
    expect(pickMove(moves, () => 0.999999)).toBe('e7e5');
    const random = seededRandom(2);
    const picked = new Set(Array.from({ length: 20_000 }, () => pickMove(moves, random)));
    expect([...picked]).toEqual(['e7e5']);
  });

  it('نقلة 6% تُختار بنسبتها بعد استبعاد النادر، ومنه 4%', () => {
    const rare = Array.from({ length: 5 }, (_, i) => ({ uci: `rare${i}`, probability: 0.04 }));
    const moves = [
      { uci: 'e7e5', probability: 0.74 },
      { uci: 'b8c6', probability: 0.06 },
      ...rare,
    ];
    const random = seededRandom(3);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 100_000; i += 1) {
      const uci = pickMove(moves, random);
      counts[uci] = (counts[uci] ?? 0) + 1;
    }
    expect(Object.keys(counts).sort()).toEqual(['b8c6', 'e7e5']);
    // 6 من 80 = 7.5%. الخطأ العشوائي المعتاد هنا 0.08%
    expect(Math.abs((counts.b8c6 ?? 0) / 100_000 - 0.06 / 0.8)).toBeLessThan(0.003);
  });

  it('الحد نفسه (5%) يبقى، وأقل منه بقليل يُستبعد', () => {
    const at = (probability: number) => [
      { uci: 'e7e5', probability: 1 - probability },
      { uci: 'b8c6', probability },
    ];
    expect(pickMove(at(0.05), () => 0.999999)).toBe('b8c6');
    expect(pickMove(at(0.0499), () => 0.999999)).toBe('e7e5');
  });

  it('إذا كانت كل النقلات تحت الحد تُلعب الأعلى دائمًا', () => {
    // الأعلى ليست الأولى ولا الأخيرة
    const moves = Array.from({ length: 100 }, (_, i) => ({
      uci: `move${i}`,
      probability: i === 41 ? 0.0499 : 0.0095,
    }));
    for (const random of [() => 0, () => 0.5, () => 0.999999]) {
      expect(pickMove(moves, random)).toBe('move41');
    }
  });

  it('الحد 0 للقياس فقط: كل النقلات ممكنة بنسبها، والافتراضي حد التطبيق', () => {
    const moves = [
      { uci: 'e7e5', probability: 0.99 },
      { uci: 'h7h6', probability: 0.01 },
    ];
    expect(pickMove(moves, () => 0.995, 0)).toBe('h7h6');
    expect(pickMove(moves, () => 0.985, 0)).toBe('e7e5');
    expect(pickMove(moves, () => 0.995)).toBe('e7e5');
    expect(pickMove(moves, () => 0.995, MIN_PROBABILITY)).toBe('e7e5');
  });
});

describe('من القوة المعروضة إلى تقييم Maia', () => {
  it('الجدول المعتمد: 70% لكل 200 نقطة', () => {
    const table = [600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600].map(maiaElo);
    expect(table).toEqual([600, 672, 753, 843, 945, 1058, 1186, 1328, 1488, 1667, 1867]);
  });

  it('داخل مدى النموذج دائمًا: من 600 إلى 2600', () => {
    // نقاط اللاعب تنزل إلى 400، وقد تتجاوز أعلى الشريط
    expect([0, 400, 599].map(maiaElo)).toEqual([600, 600, 600]);
    expect([1892, 2500].map(maiaElo)).toEqual([2600, 2600]);
  });

  it('الخصم بقوته، واللاعب بنقاطه، وكلاهما بالدالة نفسها', () => {
    expect(opponentElos(1000, 700)).toEqual({ eloSelf: 945, eloOppo: 672 });
    expect(opponentElos(700, 1000)).toEqual({ eloSelf: 672, eloOppo: 945 });
    expect(opponentElos(700, 400)).toEqual({ eloSelf: 672, eloOppo: 600 });
  });
});

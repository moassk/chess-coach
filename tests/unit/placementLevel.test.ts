import { describe, expect, it } from 'vitest';
import { itemEvidence, measureLevel, rawLevel } from '../../src/coach/placement/level';
import { LEVELS, moveEvidence } from '../../src/engine/maia/levels';
import { maiaElo } from '../../src/engine/pick';

/** لاعب كل نقلاته أكثر احتمالًا عند هذه القوة. */
const evidenceAt = (strength: number) =>
  LEVELS.map((level) => -(((level - strength) / 100) ** 2) / 2);

describe('دليل نقلة واحدة', () => {
  it('احتمالها عند كل قوة من 600 إلى 1800، ضد الخصم نفسه', async () => {
    const asked: [number, number][] = [];
    const evidence = await moveEvidence(
      async ({ eloSelf, eloOppo }) => {
        asked.push([eloSelf, eloOppo]);
        return { moves: [{ uci: 'e2e4', probability: 0.5 }, { uci: 'd2d4', probability: 0.5 }] };
      },
      { fen: 'x', uci: 'd2d4' },
      800,
    );
    expect(evidence).toEqual(LEVELS.map(() => Math.log(0.5)));
    expect(asked).toEqual(LEVELS.map((level) => [maiaElo(level), maiaElo(800)]));
    expect([LEVELS[0], LEVELS.at(-1), LEVELS.length]).toEqual([600, 1800, 13]);
  });

  it('زلة إصبع واحدة لا تحسم: لها حد أدنى', async () => {
    const evaluate = async () => ({ moves: [{ uci: 'a2a3', probability: 1e-9 }] });
    const evidence = await moveEvidence(evaluate, { fen: 'x', uci: 'a2a3' }, 700);
    expect(Math.min(...evidence)).toBe(-6);
  });
});

describe('القوة من الأدلة', () => {
  it('الأدلة تتجمع: كلها عند 1000 فالخام 1000، وكلما زادت ضاق الهامش', () => {
    const one = rawLevel([evidenceAt(1000)]);
    const five = rawLevel(Array.from({ length: 5 }, () => evidenceAt(1000)));
    expect(one.mean).toBeCloseTo(1000, 0);
    expect(five.mean).toBeCloseTo(1000, 0);
    expect(five.deviation).toBeLessThan(one.deviation / 2);
  });

  it('الأقوى يطلع أقوى، ولا يخرج عن 400 إلى 1800', () => {
    const levels = [600, 900, 1200, 1500, 1800].map(
      (strength) => measureLevel([evidenceAt(strength), evidenceAt(strength)]).level,
    );
    expect([...levels].sort((a, b) => a - b)).toEqual(levels);
    expect(new Set(levels).size).toBe(5);
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(400);
    expect(Math.max(...levels)).toBeLessThanOrEqual(1800);
  });

  it('حل موقف يرفع، والغلط ينزل، ولا واحد منهما يحسم وحده', () => {
    const item = { solves: LEVELS.map((_, i) => 0.2 + i * 0.06) };
    const [right, wrong] = [true, false].map((answer) => rawLevel([itemEvidence(item, answer)]).mean);
    const none = rawLevel([]).mean;
    expect(right).toBeGreaterThan(none);
    expect(wrong).toBeLessThan(none);
    // نسبة 100% أو صفر لا تصير يقينًا
    expect(itemEvidence({ solves: LEVELS.map(() => 1) }, false).every(Number.isFinite)).toBe(true);
  });
});

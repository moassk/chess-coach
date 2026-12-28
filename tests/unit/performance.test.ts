import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ACCURACY_CURVE,
  LEAST_UNDECIDED,
  performanceOf,
  risingCurve,
  strengthOfAccuracy,
} from '../../src/coach/performance';
import type { AnalyzedMove } from '../../src/coach/moves';
import { reviewGame } from '../../src/coach/gameReview';
import { curveFrom, type AccuracyResult } from '../../tools/strength/curveStats';
import { linesOf, USER_A, USER_B, USER_C } from '../games';

const measured = readFileSync('tools/strength/results/accuracy.jsonl', 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line) as AccuracyResult);

describe('المنحنى', () => {
  it('محسوب من 200 مباراة قياس، 40 من كل زوج', () => {
    const games = new Set(measured.map(({ pair, game }) => `${pair}#${game}`));
    expect(games.size).toBe(200);
    expect(measured).toHaveLength(400);
    expect(ACCURACY_CURVE).toEqual(curveFrom(measured));
  });

  it('لا ينزل مع زيادة القوة', () => {
    const accuracies = ACCURACY_CURVE.map(([, accuracy]) => accuracy);
    expect(accuracies).toEqual([...accuracies].sort((a, b) => a - b));
    // المخالف يأخذ متوسطه مع جيرانه، ولو رجع إلى الخلف أكثر من خطوة
    expect(risingCurve([[1, 60], [2, 50], [3, 70]])).toEqual([[1, 55], [2, 55], [3, 70]]);
    expect(risingCurve([[1, 60], [2, 62], [3, 52]])).toEqual([[1, 58], [2, 58], [3, 58]]);
    expect(risingCurve([[1, 40], [2, 50]])).toEqual([[1, 40], [2, 50]]);
  });

  it('عكسه: على نقاطه وبينها، وبين 400 و2000 خارجها', () => {
    const curve = [[600, 50], [800, 60], [1000, 60], [1200, 80]] as const;
    expect(strengthOfAccuracy(50, curve)).toBe(600);
    // 800 و1000 بدقة واحدة: وسطهما
    expect(strengthOfAccuracy(60, curve)).toBe(900);
    expect(strengthOfAccuracy(70, curve)).toBe(1050);
    expect(strengthOfAccuracy(80, curve)).toBe(1200);
    // خارجه بميل المنحنى كله: 20 نقطة لكل 1%
    expect(strengthOfAccuracy(45, curve)).toBe(500);
    expect(strengthOfAccuracy(90, curve)).toBe(1400);
    expect(strengthOfAccuracy(0, curve)).toBe(400);
    expect(strengthOfAccuracy(100, [[600, 50], [1600, 60]])).toBe(2000);
  });

  it('الدقة الأعلى لا تعطي رقمًا أقل أبدًا', () => {
    const levels = Array.from({ length: 101 }, (_, accuracy) => strengthOfAccuracy(accuracy));
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect([levels[0], levels[100]]).toEqual([400, 2000]);
  });
});

describe('الرقم', () => {
  const game = (undecided: number, decided = 0): AnalyzedMove[] =>
    Array.from(
      { length: undecided + decided },
      (_, i) => ({ side: 'w', chanceBefore: i < undecided ? 50 : 98 }) as AnalyzedMove,
    );

  it('نصفه من المنحنى ونصفه قوة الخصم، لأقرب 50، وبالطريقة نفسها للاعبين', () => {
    const strength = strengthOfAccuracy(80);
    for (const opponent of [600, 700, 1600]) {
      const level = performanceOf(game(10), 'w', 80, opponent) ?? 0;
      expect(level % 50).toBe(0);
      expect(Math.abs(level - (strength + opponent) / 2)).toBeLessThanOrEqual(25);
    }
    const other = game(10).map((move): AnalyzedMove => ({ ...move, side: 'b' }));
    expect(performanceOf(other, 'b', 80, 700)).toBe(performanceOf(game(10), 'w', 80, 700));
  });

  it('أقل من 10 نقلات غير محسومة: لا رقم، ونقلات الخصم والمحسومة لا تُحسب', () => {
    expect(LEAST_UNDECIDED).toBe(10);
    expect(performanceOf(game(9, 30), 'w', 80, 700)).toBeNull();
    expect(performanceOf(game(10, 30), 'w', 80, 700)).not.toBeNull();
    expect(performanceOf(game(30), 'b', 80, 700)).toBeNull();
    // حدود 3% و97% نفسها غير محسومة
    const edges = game(10).map((move, i): AnalyzedMove => ({ ...move, chanceBefore: i % 2 ? 3 : 97 }));
    expect(performanceOf(edges, 'w', 80, 700)).not.toBeNull();
    const outside = edges.map((move, i): AnalyzedMove => ({ ...move, chanceBefore: i % 2 ? 2.9 : 97.1 }));
    expect(performanceOf(outside, 'w', 80, 700)).toBeNull();
  });

  it('مباريات المستخدم الثلاث ضد 700: رقمه ثم رقم خصمه', () => {
    const levels = [USER_A, USER_B, USER_C].map((record) => {
      const review = reviewGame(record.moves, linesOf(record), record.playerColor, record.strength);
      const { w, b } = review.summary;
      const [mine, his] = record.playerColor === 'w' ? [w, b] : [b, w];
      return [mine.accuracy, mine.performance, his.accuracy, his.performance];
    });
    expect(levels).toEqual([
      [38, 550, 62, 550],
      [58, 550, 66, 550],
      [79, 950, 80, 1000],
    ]);
  });
});

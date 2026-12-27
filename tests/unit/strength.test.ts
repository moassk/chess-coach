import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MaiaInput } from '../../src/engine/maia/session';
import { MOVE_LIMIT, playGame, type Evaluate, type GameResult } from '../../tools/strength/game';
import { PLANS, type Pairing } from '../../tools/strength/plan';
import { reportText } from '../../tools/strength/report';
import { eloOf, expectedScore, summarize } from '../../tools/strength/stats';
import { ResultStore } from '../../tools/strength/store';

const PAIR: Pairing = {
  id: 'اختبار',
  a: { strength: 800, floor: 0.02 },
  b: { strength: 600, floor: 0 },
  firstSeed: 50,
};

/**
 * مات الأحمق بدل Maia: كل طرف يختار في أول نقلة بين شائعة ونادرة، والمباراة تنتهي بنفس المات في 4 أدوار.
 * rare احتمال النادرة.
 */
const LINES = [
  ['f2f3', 'f2f4'],
  ['e7e5', 'e7e6'],
  ['g2g4', 'g2g4'],
  ['d8h4', 'd8h4'],
] as const;
const foolsMate =
  (rare: number): Evaluate =>
  async ({ fen }) => {
    const [, turn, , , , fullMove] = fen.split(' ');
    const line = LINES[(Number(fullMove) - 1) * 2 + (turn === 'w' ? 0 : 1)];
    if (!line) throw new Error('المباراة المفروض انتهت');
    return {
      moves: [
        { uci: line[0], probability: 1 - rare },
        { uci: line[1], probability: rare },
      ],
    };
  };

describe('مباراة القياس', () => {
  it('كل طرف يأخذ تقييمه وتقييم خصمه، والألوان بالدور', async () => {
    for (const [number, aColor] of [
      [0, 'w'],
      [1, 'b'],
    ] as const) {
      const seen: MaiaInput[] = [];
      const evaluate: Evaluate = (input) => {
        seen.push(input);
        return foolsMate(0)(input);
      };
      const result = await playGame(evaluate, PAIR, number);
      expect(result).toMatchObject({ aColor, seed: 50 + number, game: number });
      const asWhite = aColor === 'w' ? [800, 600] : [600, 800];
      const asBlack = [...asWhite].reverse();
      expect(seen.map(({ eloSelf, eloOppo }) => [eloSelf, eloOppo])).toEqual([
        asWhite,
        asBlack,
        asWhite,
        asBlack,
      ]);
    }
  });

  it('الحد لكل طرف لوحده: النقلة النادرة يلعبها من بلا حد فقط', async () => {
    // المباريات الزوجية: a أبيض وله حد، وb أسود بلا حد. والفردية بالعكس
    const games = await Promise.all(
      Array.from({ length: 300 }, (_, i) => playGame(foolsMate(0.019), PAIR, i)),
    );
    const rare = { a: 0, b: 0 };
    for (const { moves, aColor } of games) {
      const [white, black] = moves.split(' ');
      if (white === 'f2f4') rare[aColor === 'w' ? 'a' : 'b'] += 1;
      if (black === 'e7e6') rare[aColor === 'b' ? 'a' : 'b'] += 1;
    }
    expect(rare.a).toBe(0);
    expect(rare.b).toBeGreaterThan(0);
  });

  it('نفس الزوج والرقم يعطي نفس المباراة، والأرقام المختلفة تعطي غيرها', async () => {
    const play = () =>
      Promise.all(Array.from({ length: 12 }, (_, i) => playGame(foolsMate(0.5), PAIR, i)));
    const first = await play();
    expect(await play()).toEqual(first);
    expect(new Set(first.map(({ moves }) => moves)).size).toBe(4);
  });

  it('النتيجة من جهة a: الفائز بالمات واحد، والخاسر صفر', async () => {
    const win = { reason: 'checkmate', moves: 'f2f3 e7e5 g2g4 d8h4' };
    expect(await playGame(foolsMate(0), PAIR, 0)).toMatchObject({ aColor: 'w', score: 0, ...win });
    expect(await playGame(foolsMate(0), PAIR, 1)).toMatchObject({ aColor: 'b', score: 1, ...win });
  });

  it('بعد 200 نقلة كاملة تُحسب تعادلًا، والمات في آخر نقلة يبقى ماتًا', async () => {
    expect(MOVE_LIMIT).toBe(200);
    expect(await playGame(foolsMate(0), PAIR, 0, 1)).toMatchObject({
      reason: 'move-limit',
      score: 0.5,
      moves: 'f2f3 e7e5',
    });
    expect(await playGame(foolsMate(0), PAIR, 0, 2)).toMatchObject({ reason: 'checkmate' });
  });
});

const result = (game: number, score: 0 | 0.5 | 1): GameResult => ({
  pair: PAIR.id,
  game,
  seed: PAIR.firstSeed + game,
  a: PAIR.a,
  b: PAIR.b,
  aColor: game % 2 === 0 ? 'w' : 'b',
  score,
  reason: 'checkmate',
  moves: 'e2e4 e7e5',
});

describe('الحساب', () => {
  it('فرق 200 نقطة هو 76%، والعكس', () => {
    expect(expectedScore(200)).toBeCloseTo(0.76, 2);
    expect(eloOf(expectedScore(200))).toBeCloseTo(200);
    expect(eloOf(0.5)).toBe(0);
  });

  it('النسبة وهامش 95%', () => {
    // 150 فوز و50 خسارة: 75% ± 6.0
    const wins = Array.from({ length: 200 }, (_, i) => result(i, i < 150 ? 1 : 0));
    const summary = summarize(wins);
    expect(summary).toMatchObject({ games: 200, wins: 150, draws: 0, losses: 50, overLimit: 0 });
    expect(summary.score.value).toBe(0.75);
    expect(summary.score.high - 0.75).toBeCloseTo(1.96 * Math.sqrt((0.75 * 0.25) / 200), 6);
    expect(summary.elo.value).toBeCloseTo(190.8, 1);
    expect(summary.averageMoves).toBe(1);
  });

  it('التعادل نصف نقطة ويقلل الهامش، والتجاوز يُعد', () => {
    const draws = Array.from({ length: 100 }, (_, i) => result(i, 0.5));
    const over = draws.map((draw) => ({ ...draw, reason: 'move-limit' as const }));
    expect(summarize(draws).score).toEqual({ value: 0.5, low: 0.5, high: 0.5 });
    expect(summarize(over)).toMatchObject({ draws: 100, overLimit: 100 });
    expect(() => summarize([])).toThrow();
  });
});

it('الجدول: صف لكل زوج فيه نتائج، واللانهاية بإشارتها', () => {
  const games = [result(0, 1), result(1, 0)];
  const text = reportText([PAIR, { ...PAIR, id: 'فاضي' }], (id) => (id === PAIR.id ? games : []));
  expect(text).toContain('| اختبار | 2 | 1 / 0 / 1 | 50.0% ± 50.0 | 0 (-∞ إلى ∞) | 100.0% / 0.0% |');
  expect(text).not.toContain('فاضي');
});

describe('الحفظ والإكمال', () => {
  let folder: string;
  let path: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'strength-'));
    path = join(folder, 'new', 'results.jsonl');
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  it('كل مباراة تُكتب فورًا، وتُقرأ بعد إعادة التشغيل بترتيبها', () => {
    const store = new ResultStore(path, [PAIR]);
    store.add(result(3, 1));
    store.add(result(0, 0.5));
    const again = new ResultStore(path, [PAIR]);
    expect(again.of(PAIR.id)).toEqual([result(0, 0.5), result(3, 1)]);
    expect([again.has(PAIR.id, 3), again.has(PAIR.id, 1)]).toEqual([true, false]);
  });

  it('سطر انقطع في نصه يُحذف، وتُعاد مباراته، والباقي سليم', () => {
    new ResultStore(path, [PAIR]).add(result(0, 1));
    appendFileSync(path, JSON.stringify(result(1, 1)).slice(0, 40));
    const store = new ResultStore(path, [PAIR]);
    expect(store.has(PAIR.id, 1)).toBe(false);
    store.add(result(1, 0));
    expect(readFileSync(path, 'utf8').trim().split('\n').map((line) => JSON.parse(line))).toEqual([
      result(0, 1),
      result(1, 0),
    ]);
  });

  it('نتائج بإعداد أو بذور مختلفة تُرفض ولا تُخلط', () => {
    new ResultStore(path, [PAIR]).add(result(0, 1));
    const changed = { ...PAIR, a: { ...PAIR.a, floor: 0.03 } };
    expect(() => new ResultStore(path, [changed])).toThrow(/قياس مختلف/);
    expect(() => new ResultStore(path, [{ ...PAIR, firstSeed: 51 }])).toThrow(/قياس مختلف/);
    expect(() => new ResultStore(path, [])).toThrow(/قياس مختلف/);
  });
});

it('الخطط: الأزواج المطلوبة، ولا بذرة مكررة في 10 آلاف مباراة لكل زوج', () => {
  const strengths = (name: string) =>
    PLANS[name]?.map(({ a, b }) => [a.strength, a.floor, b.strength, b.floor]);
  expect(strengths('order')).toEqual([
    [800, 0.02, 600, 0.02],
    [1000, 0.02, 800, 0.02],
    [1200, 0.02, 1000, 0.02],
    [1400, 0.02, 1200, 0.02],
    [1600, 0.02, 1400, 0.02],
  ]);
  expect(strengths('floor')).toEqual([
    [600, 0.02, 600, 0],
    [1000, 0.02, 1000, 0],
    [1600, 0.02, 1600, 0],
  ]);
  const seeds = Object.values(PLANS)
    .flat()
    .map(({ firstSeed }) => firstSeed)
    .sort((one, two) => one - two);
  for (const [i, seed] of seeds.slice(1).entries()) {
    expect(seed - (seeds[i] ?? 0)).toBeGreaterThanOrEqual(10_000);
  }
});

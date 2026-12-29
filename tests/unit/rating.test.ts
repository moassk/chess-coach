import { describe, expect, it } from 'vitest';
import { glicko2, type GlickoRating } from '../../src/coach/glicko';
import {
  afterGame,
  LEAST_POINTS,
  pointsText,
  ratingOf,
  settleText,
  startingPoints,
  startingRating,
  type RatedResult,
} from '../../src/coach/rating';
import { autoStrength } from '../../src/coach/strength';
import { seededRandom } from '../../src/engine/pick';

describe('Glicko-2', () => {
  it('مثال ورقة Glickman بأرقامه', () => {
    const next = glicko2({ points: 1500, deviation: 200, volatility: 0.06 }, [
      { points: 1400, deviation: 30, score: 1 },
      { points: 1550, deviation: 100, score: 0 },
      { points: 1700, deviation: 300, score: 0 },
    ]);
    expect(next.points).toBeCloseTo(1464.06, 1);
    expect(next.deviation).toBeCloseTo(151.52, 1);
    expect(next.volatility).toBeCloseTo(0.05999, 4);
  });

  it('نتيجة مفاجئة جدًا ترفع التقلب، ولا تعلق', () => {
    const next = glicko2({ points: 1500, deviation: 50, volatility: 0.06 }, [
      { points: 2600, deviation: 30, score: 1 },
    ]);
    expect(next.volatility).toBeGreaterThan(0.06);
    expect(next.points).toBeGreaterThan(1500);
  });
});

const game = (day: number, strength: number, score: 0 | 0.5 | 1): RatedResult => ({
  id: `g${day}`,
  startedAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`,
  strength,
  score,
});
const start = startingRating(700, false);

describe('نقاطك من السجلات', () => {
  const games = [game(1, 700, 1), game(2, 800, 0), game(3, 800, 0.5), game(4, 700, 1), game(5, 800, 1)];

  it('ترتيب السجلات لا يغيّر النتيجة', () => {
    const rating = ratingOf(start, games);
    expect(rating.ratedGames).toBe(5);
    expect(ratingOf(start, [...games].reverse())).toEqual(rating);
    expect(ratingOf(start, [2, 0, 4, 1, 3].flatMap((i) => games[i] ?? []))).toEqual(rating);
  });

  it('وقت واحد لمباراتين: المعرّف يحسم، فلا يختلف الجهازان', () => {
    const twins = [game(1, 700, 1), { ...game(1, 900, 0), id: 'a' }];
    expect(ratingOf(start, twins)).toEqual(ratingOf(start, [...twins].reverse()));
  });

  it('كل مباراة تبدأ من حيث انتهت التي قبلها، وآخرها رقمك', () => {
    const { points, steps } = ratingOf(start, games);
    const list = games.map(({ id }) => steps.get(id));
    expect(list[0]?.before).toBe(700);
    list.slice(1).forEach((step, i) => expect(step?.before).toBe(list[i]?.after));
    expect(list.at(-1)?.after).toBe(points);
  });

  it('الفوز يرفع والخسارة تنزل، والأقوى يعطي أكثر', () => {
    const change = (strength: number, score: 0 | 0.5 | 1) =>
      ratingOf(start, [game(1, strength, score)]).points - 700;
    expect(change(700, 1)).toBeGreaterThan(0);
    expect(change(900, 1)).toBeGreaterThan(change(700, 1));
    expect(change(700, 0)).toBeLessThan(0);
    expect(change(600, 0)).toBeLessThan(change(700, 0));
    // التعادل مع خصم بقوتك لا يغيّر شيئًا
    expect(change(700, 0.5)).toBe(0);
  });

  it('لا تنزل تحت 400', () => {
    const lost = Array.from({ length: 28 }, (_, i) => game(i + 1, 600, 0));
    expect(ratingOf(startingRating(600, false), lost).points).toBe(LEAST_POINTS);
  });

  it('بلا مصنفات: رقم البداية', () => {
    expect(ratingOf(start, [])).toEqual({ points: 700, ratedGames: 0, steps: new Map() });
  });
});

describe('رقم البداية', () => {
  it('بلا اختبار: اختيارك', () => {
    expect(startingPoints(900, null)).toBe(900);
  });
  it('الاختبار يقرّبه منه، ووزنه أكبر لأنه أدق', () => {
    const points = startingPoints(700, { level: 800, margin: 150 });
    expect(points).toBe(780);
  });
  it('لا يبعد عن اختيارك أكثر من 200', () => {
    expect(startingPoints(700, { level: 1500, margin: 100 })).toBe(900);
    expect(startingPoints(1200, { level: 650, margin: 100 })).toBe(1000);
    expect(startingPoints(500, { level: 0, margin: 10 })).toBe(LEAST_POINTS);
  });
});

it('«؟» إلى 10 مصنفات، وتحته كم باقي', () => {
  expect(pointsText(742, 9)).toBe('742؟');
  expect(pointsText(742, 10)).toBe('742');
  expect([0, 7, 8, 9, 10].map(settleText)).toEqual([
    'باقي 10 مباريات ويثبت رقمك',
    'باقي 3 مباريات ويثبت رقمك',
    'باقي مباراتين ويثبت رقمك',
    'باقي مباراة وحدة ويثبت رقمك',
    null,
  ]);
});

/**
 * محاكاة الخطة (docs/steps/step-7.md، القسم 2) بكود التطبيق: 1500 لاعب من 600 إلى 1400، والخصم أقرب
 * 100 لنقاطهم. النتائج من قياس الـ1000 مباراة: فرق 200 يعطي الأقوى 68.3%، و10.1% تعادل.
 */
describe('المحاكاة تعيد جدول الخطة', () => {
  const PLAYERS = 1500;
  const DRAWS = 0.101;
  const SPREAD = 200 / Math.log10(0.6835 / 0.3165);
  const CHECKS = [5, 10, 20, 40];

  /** startError: خطأ رقم البداية المعياري. null: الكل يبدأ من 700 بلا اختبار. gain: كم يتحسن في 40 مباراة */
  function simulate(startError: number | null, gain = 0) {
    const random = seededRandom(7);
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const errors = new Map<number, number[]>(CHECKS.map((n) => [n, []]));
    const moves: number[] = [];
    for (let i = 0; i < PLAYERS; i += 1) {
      const strength = 600 + 100 * Math.floor(random() * 9);
      const from = startError === null ? 700 : Math.max(400, strength + startError * normal());
      let rating: GlickoRating = startingRating(from, startError !== null);
      for (let n = 1; n <= 40; n += 1) {
        const now = strength + (gain * n) / 40;
        const opponent = autoStrength(rating.points);
        const expected = 1 / (1 + 10 ** (-(now - opponent) / SPREAD));
        const draws = Math.min(DRAWS, 2 * expected, 2 * (1 - expected));
        const luck = random();
        const wins = expected - draws / 2;
        const score = luck < wins ? 1 : luck < wins + draws ? 0.5 : 0;
        const next = afterGame(rating, { strength: opponent, score });
        if (n > 30) moves.push(Math.abs(next.points - rating.points));
        rating = next;
        errors.get(n)?.push(rating.points - now);
      }
    }
    const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    return {
      error: CHECKS.map((n) => mean((errors.get(n) ?? []).map(Math.abs))),
      lag: mean(errors.get(40) ?? []),
      move: mean(moves),
    };
  }
  /** أبعد فرق مقبول عن رقم الجدول: ضجيج 1500 لاعب */
  const near = (actual: readonly number[], table: readonly number[]) =>
    actual.forEach((value, i) => expect(Math.abs(value - (table[i] ?? 0)), `${value}`).toBeLessThan(7));

  it('بعد الاختبار: 109 ثم 91 ثم 75 ثم 62، وكل مباراة تحرّك حوالي 20', () => {
    const { error, move } = simulate(148);
    near(error, [109, 91, 75, 62]);
    expect(move).toBeGreaterThan(17);
    expect(move).toBeLessThan(23);
  });
  it('لو كان خطأ الاختبار ضعفه: 139 ثم 109 ثم 86 ثم 65', () => {
    near(simulate(300).error, [139, 109, 86, 65]);
  });
  it('بلا اختبار من 700: 168 ثم 128 ثم 95 ثم 67', () => {
    near(simulate(null).error, [168, 128, 95, 67]);
  });
  it('لاعب تحسّن 200 نقطة في 40 مباراة يلحقه رقمه متأخرًا حوالي 90', () => {
    const { lag } = simulate(148, 200);
    expect(lag).toBeLessThan(-80);
    expect(lag).toBeGreaterThan(-102);
  });
});

import { isUndecided } from './accuracy';
import type { AnalyzedMove, Side } from './moves';

/**
 * وسيط الدقة لكل قوة معروضة، من 200 مباراة بين Maia وMaia بحد 5%، بعد جعله لا ينزل مع القوة.
 * مصدره tools/strength/results/accuracy.jsonl، واختبار الوحدة يحسبه منه من جديد.
 */
export const ACCURACY_CURVE: readonly (readonly [strength: number, accuracy: number])[] = [
  [600, 72],
  [800, 72.5],
  [1000, 76.5],
  [1200, 76.5],
  [1400, 82],
  [1600, 85.5],
];

const RANGE = { min: 400, max: 2000 };
const STEP = 50;
/** نقلات غير محسومة أقل من هذا لا تكفي لتقدير. */
export const LEAST_UNDECIDED = 10;

type Point = readonly [strength: number, accuracy: number];

/** يجعل المنحنى لا ينزل: القوى المتجاورة التي تخالف الترتيب تأخذ متوسطها كله. */
export function risingCurve(points: readonly Point[]): Point[] {
  const groups: { sum: number; strengths: number[] }[] = [];
  const mean = ({ sum, strengths }: (typeof groups)[number]) => sum / strengths.length;
  for (const [strength, accuracy] of points) {
    let group = { sum: accuracy, strengths: [strength] };
    for (let last = groups.at(-1); last && mean(last) >= mean(group); last = groups.at(-1)) {
      groups.pop();
      group = { sum: last.sum + group.sum, strengths: [...last.strengths, ...group.strengths] };
    }
    groups.push(group);
  }
  return groups.flatMap((group) => group.strengths.map((strength): Point => [strength, mean(group)]));
}

/**
 * عكس المنحنى: القوة التي تلعب عادة بهذه الدقة، بين 400 و2000.
 * خارج أطرافه يكمل بميل المنحنى كله، لأن ميل الجزء الأول وحده 400 نقطة لكل 1% من ضجيج القياس.
 */
export function strengthOfAccuracy(accuracy: number, curve: readonly Point[] = ACCURACY_CURVE): number {
  // قوى بدقة واحدة تصير نقطة واحدة في وسطها
  const knots: Point[] = [];
  for (const value of new Set(curve.map(([, at]) => at))) {
    const strengths = curve.filter(([, at]) => at === value).map(([strength]) => strength);
    knots.push([strengths.reduce((sum, strength) => sum + strength, 0) / strengths.length, value]);
  }
  const [first, last] = [knots[0], knots[knots.length - 1]];
  if (!first || !last || first === last) throw new Error('المنحنى يحتاج دقتين مختلفتين على الأقل');
  /** على الخط بين نقطتين، أو على امتداده بعد from */
  const along = (from: Point, a: Point, b: Point) =>
    from[0] + ((accuracy - from[1]) * (b[0] - a[0])) / (b[1] - a[1]);
  const above = knots.findIndex(([, at]) => at >= accuracy);
  const [low, high] = [knots[above - 1], knots[above]];
  const outside = above < 0 ? last : first;
  const strength = low && high ? along(low, low, high) : along(outside, first, last);
  return Math.min(RANGE.max, Math.max(RANGE.min, strength));
}

/**
 * «مستوى الأداء» في مباراة واحدة، والمصدر الوحيد له: نصفه من دقتك على المنحنى، ونصفه قوة الخصم
 * المختارة في المباراة. تقدير للعرض فقط، ولا يغيّر النقاط.
 * null إذا كانت نقلاتك غير المحسومة أقل من 10.
 */
export function performanceOf(
  game: readonly AnalyzedMove[],
  side: Side,
  accuracy: number | null,
  opponentStrength: number,
): number | null {
  const undecided = game.filter((move) => move.side === side && isUndecided(move)).length;
  if (accuracy === null || undecided < LEAST_UNDECIDED) return null;
  const level = (strengthOfAccuracy(accuracy) + opponentStrength) / 2;
  return Math.round(level / STEP) * STEP;
}

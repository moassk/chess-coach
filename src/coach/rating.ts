import { gameCountText } from './countText';
import { glicko2, type GlickoRating } from './glicko';

/** الرقم مؤقت وجنبه «؟» لين تكمل 10 مباريات مصنفة. */
export const RATED_GAMES_TO_SETTLE = 10;
/** أقل نقاط */
export const LEAST_POINTS = 400;
/** بلا اختبار ولا اختيار: «ما أعرف رقمي» */
export const UNKNOWN_POINTS = 700;
/** «كم تلعب شطرنج؟» قبل الاختبار */
export const STARTING_CHOICES = [
  { title: 'جديد', points: 600 },
  { title: 'ألعب أحيانًا', points: 900 },
  { title: 'ألعب كثير', points: 1200 },
  { title: 'ما أعرف رقمي', points: UNKNOWN_POINTS },
] as const;
/** الاختبار يبعد عن اختيارك هذا أو أقل. قرار المستخدم. */
export const TEST_REACH = 200;

/** الهامش: اختيار وحده، وبعد الاختبار. من محاكاة docs/steps/step-7.md. */
const CHOSEN_DEVIATION = 350;
const TESTED_DEVIATION = 250;
/** أقل هامش، فتبقى المباراة تحرّك الرقم حوالي 20 نقطة. */
const LEAST_DEVIATION = 90;
const VOLATILITY = 0.06;
/** قوة Maia ثابتة ومقيسة، فهامشها صغير. */
const OPPONENT_DEVIATION = 30;
/** كم نثق في اختيارك جنب الاختبار. */
const CHOICE_MARGIN = 300;

/** نتيجة مباراة مصنفة. */
export interface RatedResult {
  id: string;
  /** وقت بدايتها، ISO */
  startedAt: string;
  /** قوة الخصم */
  strength: number;
  score: 0 | 0.5 | 1;
}

/** ما قاسه الاختبار، وهامشه. */
export interface MeasuredLevel {
  level: number;
  margin: number;
}

export interface RatingStep {
  before: number;
  after: number;
  /** ترتيبها بين المصنفات، من 1 */
  n: number;
}

export interface Rating {
  points: number;
  ratedGames: number;
  /** أثر كل مباراة، بمعرّفها */
  steps: ReadonlyMap<string, RatingStep>;
}

/** رقم البداية: اختيارك، ومعه الاختبار إن وُجد. الأدق منهما وزنه أكبر. */
export function startingPoints(chosen: number, test: MeasuredLevel | null): number {
  if (!test) return chosen;
  const [trustTest, trustChoice] = [1 / test.margin ** 2, 1 / CHOICE_MARGIN ** 2];
  const mixed = (test.level * trustTest + chosen * trustChoice) / (trustTest + trustChoice);
  const reached = Math.min(chosen + TEST_REACH, Math.max(chosen - TEST_REACH, mixed));
  return Math.max(LEAST_POINTS, Math.round(reached));
}

/** الرقم والهامش بعد مباراة مصنفة واحدة. */
export function afterGame(
  rating: GlickoRating,
  { strength, score }: Pick<RatedResult, 'strength' | 'score'>,
): GlickoRating {
  const next = glicko2(rating, [{ points: strength, deviation: OPPONENT_DEVIATION, score }]);
  return {
    ...next,
    points: Math.max(LEAST_POINTS, next.points),
    deviation: Math.max(LEAST_DEVIATION, next.deviation),
  };
}

export const startingRating = (points: number, tested: boolean): GlickoRating => ({
  points,
  deviation: tested ? TESTED_DEVIATION : CHOSEN_DEVIATION,
  volatility: VOLATILITY,
});

const byStart = (a: RatedResult, b: RatedResult) =>
  a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id);

/**
 * نقاطك من سجلات المصنفات كلها، بترتيب وقتها مهما كان ترتيبها هنا. لا تُحفظ رقمًا في أي مكان.
 * النتيجة وحدها تحركها: لا النقلات ولا الدقة.
 */
export function ratingOf(start: GlickoRating, games: readonly RatedResult[]): Rating {
  const steps = new Map<string, RatingStep>();
  let rating = start;
  for (const game of [...games].sort(byStart)) {
    const next = afterGame(rating, game);
    const [before, after] = [Math.round(rating.points), Math.round(next.points)];
    steps.set(game.id, { before, after, n: steps.size + 1 });
    rating = next;
  }
  return { points: Math.round(rating.points), ratedGames: games.length, steps };
}

export function ratedGamesLeft(ratedGames: number): number {
  return Math.max(0, RATED_GAMES_TO_SETTLE - ratedGames);
}

export function pointsText(points: number, ratedGames: number): string {
  return ratedGamesLeft(ratedGames) > 0 ? `${points}؟` : String(points);
}

/** سطر النقاط في نهاية المصنفة: «نقاطك 742، زادت 18». لمباراة قديمة: «نقاطك بعدها 742». */
export function pointsChangeText({ before, after, n }: RatingStep, isLast: boolean): string {
  const change = after - before;
  const verb = change > 0 ? `زادت ${change}` : change < 0 ? `نقصت ${-change}` : 'ما تغيّرت';
  return `نقاطك ${isLast ? '' : 'بعدها '}${pointsText(after, n)}، ${verb}`;
}

/** سطر صغير تحته في أول 10: أول خسارة تنقص أكثر من 100، فيعرف اللاعب السبب. null بعدها. */
export function unsettledText({ n }: RatingStep): string | null {
  return n > RATED_GAMES_TO_SETTLE
    ? null
    : `أول ${gameCountText(RATED_GAMES_TO_SETTLE)} رقمك يتحرك كثير`;
}

/** «باقي 3 مباريات ويثبت رقمك». null إذا ثبت. */
export function settleText(ratedGames: number): string | null {
  const left = ratedGamesLeft(ratedGames);
  return left > 0 ? `باقي ${gameCountText(left)} ويثبت رقمك` : null;
}

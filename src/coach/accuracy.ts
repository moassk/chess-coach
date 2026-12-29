import type { AnalyzedMove, Side } from './moves';

/**
 * دقة المباراة كما يحسبها Lichess، منقولة من كوده لا من الذاكرة:
 *   lila، modules/analyse/src/main/AccuracyPercent.scala (gameAccuracy وphaseAccuracies)، commit bdedaa8
 *   scalalib، Maths.scala (standardDeviation وharmonicMean وweightedMean)، commit 931c7e3
 *
 * هي متوسط رقمين: المتوسط الموزون بتقلب المباراة حول كل نقلة، والمتوسط التوافقي الذي تسحبه الأخطاء للأسفل.
 * فرق واحد مقصود: Lichess يضيف نقطة لكل نقلة «لعدم دقة التحليل»، ودقة النقلة عندنا بدونها.
 */

/** نافذة التقلب: عُشر عدد النقلات، بين هذين. */
const WINDOW = { share: 10, min: 2, max: 8 };
const WEIGHT = { min: 0.5, max: 12 };
/** المتوسط التوافقي ينهار عند الصفر، فأي دقة أقل من هذا تُحسب به. */
const LEAST_ACCURACY = 1;

/** خارج هذا المدى الموقف محسوم: لا يُحسب في «مستوى الأداء»، والمدرب يعلّق على المهم فقط. */
const DECIDED = { below: 3, above: 97 };
/**
 * نقلات فرصتها قبلها خارج هذا المدى لا تُحسب في المراحل، لأن أي نقلة فيها تطلع قريبة من 100%.
 * أدناه 10 لا 3: لاعب خسران يسلّم قطعه ولا تنزل فرصته، فترتفع مرحلته بلا سبب.
 */
const PHASE_OPEN = { below: 10, above: 97 };
/** الموقف ليس محسومًا لأحد. المكان الوحيد لهذا الحد. */
export const isOpen = (chance: number): boolean =>
  chance >= DECIDED.below && chance <= DECIDED.above;
/** المباراة لم تكن محسومة قبل هذه النقلة. */
export const isUndecided = ({ chanceBefore }: Pick<AnalyzedMove, 'chanceBefore'>): boolean =>
  isOpen(chanceBefore);
/** أقل من هذا العدد لا يكفي لنسبة مرحلة. */
const LEAST_MOVES = 3;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** دقة نقلة واحدة من 0 إلى 100، بمعادلة Lichess. */
export function moveAccuracy(loss: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return clamp(raw, 0, 100);
}

/** الانحراف المعياري للمجتمع كله، لا للعينة. */
function standardDeviation(values: readonly number[]): number {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

/** فرص الأبيض في كل موقف: قبل أول نقلة، ثم بعد كل نقلة. */
function whiteChances(moves: readonly AnalyzedMove[]): number[] {
  const white = ({ side }: AnalyzedMove, chance: number) => (side === 'w' ? chance : 100 - chance);
  const [first] = moves;
  if (!first) return [];
  return [
    white(first, first.chanceBefore),
    ...moves.map((move) => white(move, move.chanceAfter)),
  ];
}

/** وزن كل نقلة: كم تأرجحت المباراة في النافذة التي تنتهي عندها. */
function volatilityWeights(moves: readonly AnalyzedMove[]): number[] {
  const chances = whiteChances(moves);
  const size = clamp(Math.floor(moves.length / WINDOW.share), WINDOW.min, WINDOW.max);
  return moves.map((_, i) => {
    // أول النقلات تشترك في أول نافذة كاملة
    const start = Math.max(0, i + 2 - size);
    const window = chances.slice(start, start + size);
    return clamp(standardDeviation(window), WEIGHT.min, WEIGHT.max);
  });
}

/** دقة لاعب في نقلات متتالية للونين. counts تحدد أي نقلاته تُحسب، والوزن من كل النقلات. */
function accuracyOf(
  moves: readonly AnalyzedMove[],
  side: Side,
  counts: (move: AnalyzedMove) => boolean,
  least: number,
): number | null {
  const weights = volatilityWeights(moves);
  const own = moves.flatMap((move, i) =>
    move.side === side && counts(move)
      ? [{ accuracy: moveAccuracy(move.loss), weight: weights[i] as number }]
      : [],
  );
  if (own.length < least) return null;
  const totalWeight = own.reduce((sum, { weight }) => sum + weight, 0);
  const weighted = own.reduce((sum, { accuracy, weight }) => sum + accuracy * weight, 0) / totalWeight;
  const harmonic =
    own.length / own.reduce((sum, { accuracy }) => sum + 1 / Math.max(LEAST_ACCURACY, accuracy), 0);
  return (weighted + harmonic) / 2;
}

/** دقة المباراة كلها. null إذا لم يلعب هذا اللون. */
export const gameAccuracy = (moves: readonly AnalyzedMove[], side: Side): number | null =>
  accuracyOf(moves, side, () => true, 1);

/** دقة مرحلة: الحساب نفسه على نقلاتها، بدون النقلات التي كانت فيها المباراة محسومة. */
export const phaseAccuracy = (moves: readonly AnalyzedMove[], side: Side): number | null =>
  accuracyOf(
    moves,
    side,
    ({ chanceBefore }) => chanceBefore >= PHASE_OPEN.below && chanceBefore <= PHASE_OPEN.above,
    LEAST_MOVES,
  );

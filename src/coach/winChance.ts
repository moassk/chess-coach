import type { Score } from '../engine/stockfish/lines';

/** معادلة Lichess: https://lichess.org/page/accuracy */
const SLOPE = 0.00368208;
/** Lichess يقص التقييم عند 10 بيادق، وكش المات القادم مثلها. فأعلى فرصة 97.5%. */
const CEILING = 1000;

/** فرصة الفوز من 0 إلى 100 لصاحب الدور. */
export function winChance(score: Score): number {
  const cp = 'mate' in score ? Math.sign(score.mate) * CEILING : score.cp;
  const capped = Math.max(-CEILING, Math.min(CEILING, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-SLOPE * capped)) - 1);
}

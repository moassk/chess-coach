import { opponentElos } from '../pick';
import type { MaiaInput, MaiaResult } from './session';

/** القوى المعروضة التي نسأل عنها Maia. تحت 600 لا يفرّق، لأنه لم يتدرّب عليها. */
export const LEVELS: readonly number[] = Array.from({ length: 13 }, (_, i) => 600 + i * 100);

/** لكل قوة من LEVELS: لوغاريتم احتمال ما لعبه اللاعب عندها. تُجمع من نقلة لنقلة. */
export type LevelEvidence = readonly number[];

/** نقلة لا يلعبها أحد تقريبًا لا تحسم وحدها: قد تكون زلة إصبع. */
const LEAST_LOG = -6;

/**
 * ما تقوله نقلة واحدة عن قوة لاعبها: كم احتمالها عند كل قوة، ضد الخصم نفسه.
 * قوة بعد قوة، فطلب نقلة الخصم لا ينتظر إلا واحدة منها.
 */
export async function moveEvidence(
  evaluate: (input: MaiaInput) => Promise<Pick<MaiaResult, 'moves'>>,
  { fen, uci }: { fen: string; uci: string },
  opponentStrength: number,
): Promise<LevelEvidence> {
  const evidence: number[] = [];
  for (const level of LEVELS) {
    const { moves } = await evaluate({ fen, ...opponentElos(level, opponentStrength) });
    const { probability = 0 } = moves.find((move) => move.uci === uci) ?? {};
    evidence.push(Math.max(LEAST_LOG, Math.log(probability)));
  }
  return evidence;
}

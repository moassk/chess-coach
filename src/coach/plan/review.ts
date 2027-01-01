import type { Color } from '../../engine/game';
import { FenTrail } from '../../engine/replay';
import { Scene } from '../../engine/scene';
import { WIDE_LIMIT, type PositionLines, type SearchLimit } from '../../engine/stockfish/lines';
import { say, type Say } from '../talk/game';
import type { TrainingLog } from '../trainer';
import { moveNumber, openingEnd } from './calm';
import { findPlans } from './find';
import { goalFrom, type Goal } from './goal';
import { followPlan } from './progress';
import { VOID_TEXT, whatText, whyText } from './words';

/** الخطة المناسبة عند نهاية الافتتاح، في المراجعة. */
export interface GamePlan {
  /** كم نقلة لُعبت قبلها. النقلة التي قبلها هي رد الخصم */
  ply: number;
  says: Say[];
}

interface Reviewed {
  moves: readonly string[];
  player: Color;
  /** في التدريب: ما قاله المدرب وقتها هو ما نراجعه */
  training?: TrainingLog | undefined;
}

function told(goal: Goal, moves: readonly string[], ply: number): Say[] {
  const end = followPlan(goal, moves, ply);
  // جملتان منفصلتان: كل واحدة في سطرين أو أقل
  const first = [say(`هنا كانت خطتك المناسبة: ${whatText(goal)}.`), say(whyText(goal))];
  if (end?.state.state === 'done') return [...first, say(`ومشيت عليها في نقلتك ${moveNumber(end.at)}.`)];
  if (end?.state.state === 'void') return [...first, say(`وما مشيت عليها، ثم بطلت: ${VOID_TEXT[end.state.reason]}.`)];
  return [...first, say('وما مشيت عليها.')];
}

/** null: لم تصل المباراة نهاية الافتتاح، أو لا خطة تثبت، أو المحرك سكت. */
export async function planOfGame(
  { moves, player, training }: Reviewed,
  probe: (fen: string, limit: SearchLimit) => Promise<PositionLines | null>,
): Promise<GamePlan | null> {
  const trail = new FenTrail();
  const [said] = training?.plans ?? [];
  if (said) {
    const ply = (said.from - 1) * 2 + (player === 'w' ? 0 : 1);
    const goal = ply < moves.length ? goalFrom(said.kind, new Scene(trail.at(moves, ply))) : null;
    if (goal) return { ply, says: told(goal, moves, ply) };
  }
  const ply = openingEnd(moves, player);
  if (ply === null) return null;
  const position = new Scene(trail.at(moves, ply));
  const [plan] = findPlans(position, (await probe(position.fen, WIDE_LIMIT)) ?? []);
  return plan ? { ply, says: told(plan.goal, moves, ply) } : null;
}

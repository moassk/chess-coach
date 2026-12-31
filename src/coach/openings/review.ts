import type { Side } from '../moves';
import { describeMove } from '../moves';
import { say, type Say } from '../talk/game';
import { judgeBookMove } from './lesson';
import { openingOf } from './match';

/** ما يُقال عن الافتتاحية في أول المراجعة، والخط الذي يراجعه الزر. */
export interface OpeningReview {
  line: string;
  says: Say[];
}

export function reviewOpening(moves: readonly string[], player: Side): OpeningReview | null {
  const found = openingOf(moves, player);
  if (!found) return null;
  const { opening, line, left } = found;
  const name = say(`الافتتاحية: ${opening.name}.`);
  if (!left) return { line: line.id, says: [name, say('ومشينا على الخط.')] };
  const n = Math.floor(left.ply / 2) + 1;
  if (!left.isMine) return { line: line.id, says: [name, say(`أنا خرجت عن الخط في نقلتي ${n}: ${describeMove(left.san)}.`)] };
  const verdict = judgeBookMove(left.book, moves[left.ply] ?? '');
  const end = verdict === 'fine' ? 'ونقلتك زينة.' : verdict === 'costly' ? 'نقلتك تنلعب، بس يروح فيها بيدق.' : null;
  const moved = `خرجت عن الخط في نقلتك ${n}: ${describeMove(left.san)}، والخط ${describeMove(left.book.san)}.`;
  return { line: line.id, says: [name, say(moved), ...(end ? [say(end)] : [])] };
}

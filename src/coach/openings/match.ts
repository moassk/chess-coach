import { replay } from '../../engine/replay';
import type { Side } from '../moves';
import { OPENINGS, type Opening, type OpeningLine } from './book';
import { movesOf, type BookMove } from './lines';

/** المباراة بدأت بإحدى الثلاث. */
export interface GameOpening {
  opening: Opening;
  line: OpeningLine;
  /** أول نقلة خرجت عن كل الخطوط، برقمها من صفر، وما كان في الخط بدلها. null: مشت على الخط كله، أو انتهت قبله */
  left: { ply: number; isMine: boolean; san: string; book: BookMove } | null;
}

/** أطول خط يطابق بداية المباراة، ووصلت لأول نقلة تعرّفه. null: ليست من الثلاث. */
export function openingOf(moves: readonly string[], player: Side): GameOpening | null {
  let found: { opening: Opening; line: OpeningLine; same: number } | null = null;
  for (const opening of OPENINGS.filter(({ side }) => side === player)) {
    for (const line of opening.lines) {
      const book = movesOf(line, opening.side);
      const different = book.findIndex(({ uci }, i) => uci !== moves[i]);
      const same = different < 0 ? book.length : different;
      if (same >= line.known && same > (found?.same ?? 0)) found = { opening, line, same };
    }
  }
  if (!found) return null;
  const { opening, line, same } = found;
  const book = movesOf(line, opening.side)[same];
  const played = moves[same];
  if (!book || played === undefined) return { opening, line, left: null };
  const san = replay(moves.slice(0, same + 1))[same]?.san ?? '';
  return { opening, line, left: { ply: same, isMine: book.isMine, san, book } };
}

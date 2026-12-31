import { sanOf } from '../../engine/replay';
import { Scene } from '../../engine/scene';
import type { Side } from '../moves';
import { OPENINGS, WHY, type Opening, type OpeningLine } from './book';

export interface BookMove {
  san: string;
  uci: string;
  isMine: boolean;
  /** الموقف قبلها */
  fen: string;
  /** لنقلاتي فقط */
  why: string | null;
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const parsed = new Map<string, readonly BookMove[]>();

/** نقلات الخط بمواقفها وشرحها. يرمي خطأ إذا فيه نقلة غير قانونية أو نقلة لي بلا شرح. */
export function movesOf(line: OpeningLine, side: Side): readonly BookMove[] {
  const known = parsed.get(line.id);
  if (known) return known;
  let scene = new Scene(START);
  const sans = line.moves.split(' ');
  const moves = sans.map((san, i): BookMove => {
    const { fen } = scene;
    const isMine = (i % 2 === 0) === (side === 'w');
    const uci = scene.replies().find((one) => sanOf(fen, one) === san);
    const next = uci && scene.after(uci);
    if (!uci || !next) throw new Error(`نقلة غير قانونية في ${line.id}: ${san}`);
    scene = next;
    const why = isMine ? WHY[sans.slice(0, i + 1).join(' ')] : null;
    if (why === undefined) throw new Error(`لا شرح لـ${sans.slice(0, i + 1).join(' ')}`);
    return { san, uci, isMine, fen, why };
  });
  parsed.set(line.id, moves);
  return moves;
}

export const openingById = (id: string | null): Opening | null => OPENINGS.find((one) => one.id === id) ?? null;

export function lineById(id: string | null | undefined): { opening: Opening; line: OpeningLine } | null {
  for (const opening of OPENINGS) {
    const line = opening.lines.find((one) => one.id === id);
    if (line) return { opening, line };
  }
  return null;
}

import type { MistakeReason, Note } from '../../src/coach/findings';
import { noteWords } from '../../src/coach/noteWords';
import { ownMistake } from '../../src/coach/talk/words';
import type { PieceCode } from '../../src/engine/fen';
import type { ScenePiece } from '../../src/engine/scene';
import { allFindings } from './findings';

const piece = (kind: PieceCode, square = 'd4'): ScenePiece => ({ kind, square, color: 'w' });

/** كل أنواع الملاحظات بكل القطع: لفحص طولها. ليست مواقف حقيقية. */
export const allNotes = (): Note[] => [
  { kind: 'no-castling' },
  { kind: 'open-file', king: 'g1', walked: false },
  { kind: 'open-file', king: 'g1', walked: true },
  { kind: 'shield', from: 'g2' },
  ...(['q', 'b', 'n'] as const).flatMap((kind): Note[] =>
    [2, 3, 4].map((waiting) => ({ kind: 'same-piece', piece: piece(kind), waiting })),
  ),
  { kind: 'early-queen', queen: piece('q', 'h5'), san: 'Nf6' },
  { kind: 'early-queen', queen: piece('q', 'h5'), san: 'Rd4+' },
  { kind: 'lonely-pawn', pawn: piece('p') },
  ...(['q', 'r', 'b', 'n'] as const).map(
    (kind): Note => ({ kind: 'fewer-moves', piece: piece(kind), before: 27, after: 13 }),
  ),
];

/** الملاحظة وحدها، وفي الرد على جوابك، وأسباب البيدق لما يغلط المدرب نفسه. */
export function noteSpeeches(): string[] {
  const notes = allNotes().map((note) => noteWords(note));
  const pawns = allFindings()
    .filter(({ kind }) => kind === 'lost-pawn' || kind === 'missed-pawn')
    .flatMap((finding) => ownMistake(finding as MistakeReason) ?? []);
  return [...notes, ...notes.map((note) => `فيه أحسن منها. ${note}`), ...pawns];
}

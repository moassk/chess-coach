import type { PieceCode } from '../engine/fen';

interface PieceWords {
  /** «حصان» بدون تعريف. تنضاف له «ك» و«ه» */
  stem: string;
  name: string;
  feminine?: true;
}

const WORDS: Record<PieceCode, PieceWords> = {
  k: { stem: 'ملك', name: 'الملك' },
  q: { stem: 'وزير', name: 'الوزير' },
  r: { stem: 'قلعت', name: 'القلعة', feminine: true },
  b: { stem: 'فيل', name: 'الفيل' },
  n: { stem: 'حصان', name: 'الحصان' },
  p: { stem: 'بيدق', name: 'البيدق' },
};

interface Placed {
  kind: PieceCode;
  square: string;
}

export const isFeminine = ({ kind }: { kind: PieceCode }): boolean => WORDS[kind].feminine ?? false;

/** كلمتان حسب جنس القطعة: by(piece, 'مكشوف', 'مكشوفة'). */
export const by = (piece: { kind: PieceCode }, masculine: string, feminine: string): string =>
  isFeminine(piece) ? feminine : masculine;

/** «الحصان». */
export const pieceName = ({ kind }: { kind: PieceCode }): string => WORDS[kind].name;

/** «حصانك». */
export const yourName = ({ kind }: { kind: PieceCode }): string => `${WORDS[kind].stem}ك`;

/** «حصانك على f3». */
export const yours = (piece: Placed): string => `${yourName(piece)} على ${piece.square}`;

/** «بحصانك على d5». */
export const withPiece = (piece: Placed): string => `ب${yours(piece)}`;

/** «بيدقي على b5»: قطعة المدرب، وهو الخصم. */
export const mine = ({ kind, square }: Placed): string => `${mineName({ kind })} على ${square}`;

/** «بيدقي». */
export const mineName = ({ kind }: { kind: PieceCode }): string => `${WORDS[kind].stem}ي`;

/** «فيل» و«قلعة»، بلا تعريف. */
export const anyPiece = ({ kind }: { kind: PieceCode }): string => WORDS[kind].name.slice(2);

/** «وزيره على b6». */
export const theirs = ({ kind, square }: Placed): string => `${WORDS[kind].stem}ه على ${square}`;

/** «بيدقك على e5»، و«بيدقك على e5 وبيدقك على d4»، و«3 بيادق، أولها على e5». */
export function pawnsText(pawns: readonly Placed[], name = yours): string {
  const [first, second] = pawns;
  if (!first) return '';
  if (pawns.length > 2) return `${pawns.length} بيادق، أولها على ${first.square}`;
  return second ? `${name(first)} و${name(second)}` : name(first);
}

/** البيدق جزء من السبب لا كله: «خسرت بيدقك على e5، وموقفك صار أضعف كمان.» والنقطة منه. */
export const alsoWorse = (text: string, partial: boolean, position = 'موقفك'): string =>
  partial ? `${text}، و${position} صار أضعف كمان.` : `${text}.`;

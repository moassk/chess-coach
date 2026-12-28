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

/** «حصانك على f3». */
export const yours = ({ kind, square }: Placed): string => `${WORDS[kind].stem}ك على ${square}`;

/** «وزيره على b6». */
export const theirs = ({ kind, square }: Placed): string => `${WORDS[kind].stem}ه على ${square}`;

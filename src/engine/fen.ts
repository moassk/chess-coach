export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = [8, 7, 6, 5, 4, 3, 2, 1] as const;

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

export type PieceCode = 'p' | 'r' | 'n' | 'b' | 'q' | 'k';

export interface BoardSquare {
  name: string;
  /** من 0 (العمود a) إلى 7 */
  file: number;
  /** من 0 (الصف 8، فوق) إلى 7 */
  row: number;
  dark: boolean;
  piece: { kind: PieceCode; white: boolean } | null;
}

/** يحوّل FEN إلى 64 مربعًا، من a8 إلى h1. */
export function parseFen(fen: string): BoardSquare[] {
  const rows = (fen.split(' ')[0] ?? '').split('/');
  if (rows.length !== 8) throw new Error(`FEN غير صحيح: ${fen}`);
  return rows.flatMap((text, row) => {
    const pieces = [...text].flatMap((char): BoardSquare['piece'][] => {
      if (/[1-8]/.test(char)) return Array.from({ length: Number(char) }, () => null);
      if (!/[prnbqk]/i.test(char)) throw new Error(`FEN غير صحيح: ${fen}`);
      return [{ kind: char.toLowerCase() as PieceCode, white: char !== char.toLowerCase() }];
    });
    if (pieces.length !== 8) throw new Error(`FEN غير صحيح: ${fen}`);
    return pieces.map((piece, file) => ({
      name: `${FILES[file]}${RANKS[row]}`,
      file,
      row,
      dark: (file + row) % 2 === 1,
      piece,
    }));
  });
}

export function squarePosition(name: string): { file: number; row: number } {
  const file = FILES.indexOf(name.charAt(0) as (typeof FILES)[number]);
  const row = 8 - Number(name.charAt(1));
  if (name.length !== 2 || file < 0 || !(row >= 0 && row <= 7)) {
    throw new Error(`مربع غير صحيح: ${name}`);
  }
  return { file, row };
}

import type { Color } from '../../engine/game';

/** نوع اللغز، من وسوم Lichess. لا يُذكر للاعب قبل الجواب. */
export type PuzzleTheme = 'mate' | 'hanging' | 'fork' | 'defence' | 'pin' | 'discovered';

export interface Puzzle {
  /** رقمه في Lichess */
  id: string;
  /** الموقف الذي يراه اللاعب، والدور له */
  fen: string;
  /** الحل: نقلته، ثم رد الخصم، ثم نقلته… أولها وآخرها له */
  moves: readonly string[];
  rating: number;
  theme: PuzzleTheme;
}

/** اللغز في bank.json: الرقم، والموقف، والحل، والتقييم، والنوع. */
export type PuzzleRow = readonly [id: string, fen: string, moves: string, rating: number, theme: PuzzleTheme];

export const readPuzzle = ([id, fen, moves, rating, theme]: PuzzleRow): Puzzle => ({
  id,
  fen,
  moves: moves.split(' '),
  rating,
  theme,
});

/** لون اللاعب: صاحب الدور في الموقف. */
export const solverOf = ({ fen }: Pick<Puzzle, 'fen'>): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

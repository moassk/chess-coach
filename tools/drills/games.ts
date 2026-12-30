import { existsSync, readFileSync } from 'node:fs';
import type { PositionLines } from '../../src/engine/stockfish/lines';

/** مباراة آلية وتحليلها بمحرك التطبيق وحدّه. */
export interface AnalyzedGame {
  pair: string;
  game: number;
  moves: string[];
  lines: PositionLines[];
}

/** خارج المستودع، لأن حجمه كبير. يُولَّد بـ npm run drills:games. */
export const ANALYZED = 'node_modules/.drills/games.json';

export const readAnalyzed = (): AnalyzedGame[] =>
  existsSync(ANALYZED) ? (JSON.parse(readFileSync(ANALYZED, 'utf8')) as AnalyzedGame[]) : [];

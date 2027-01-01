import { existsSync, readFileSync } from 'node:fs';
import type { Side } from '../../src/coach/moves';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { linesOf, USER_A, USER_B, USER_C } from '../../tests/games';
import { readAnalyzed, type AnalyzedGame } from '../drills/games';

export interface Job {
  set: 'user' | 'auto';
  name: string;
  moves: readonly string[];
  lines: readonly PositionLines[];
  side: Side;
}

/** مباريات المستخدم الثلاث، و40 مباراة آلية (npm run drills:games) كل واحدة مرة لكل لون. */
export function jobs(): Job[] {
  const user = [USER_A, USER_B, USER_C].map(
    (game, i): Job => ({ set: 'user', name: 'أبج'.charAt(i), moves: game.moves, lines: linesOf(game), side: game.playerColor }),
  );
  const auto = readAnalyzed().flatMap(({ pair, game, moves, lines }) =>
    (['w', 'b'] as const).map((side): Job => ({ set: 'auto', name: `${pair} رقم ${game}`, moves, lines, side })),
  );
  return [...user, ...auto];
}

/** مباريات المراجعة، خارج المستودع: npm run tool -- coach/moreGames */
export const MORE_GAMES = 'node_modules/.drills/more.json';
export const moreJobs = (): Job[] =>
  (existsSync(MORE_GAMES) ? (JSON.parse(readFileSync(MORE_GAMES, 'utf8')) as AnalyzedGame[]) : []).flatMap(({ pair, game, moves, lines }) =>
    (['w', 'b'] as const).map((side): Job => ({ set: 'auto', name: `${pair} رقم ${game}`, moves, lines, side })),
  );

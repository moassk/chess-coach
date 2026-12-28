import { Chess } from 'chess.js';
import type { Color } from './game';
import { Game } from './game';

export interface ReplayedMove {
  uci: string;
  san: string;
  color: Color;
  fenBefore: string;
  fenAfter: string;
}

/** يعيد لعب مباراة ويرجع كل نقلة بموقفها قبلها وبعدها. */
export function replay(moves: readonly string[]): ReplayedMove[] {
  const game = new Game();
  return moves.map((uci) => {
    const { fen: fenBefore, turn: color } = game.position;
    game.play(uci);
    const { fen: fenAfter, sans } = game.position;
    return { uci, san: sans[sans.length - 1] as string, color, fenBefore, fenAfter };
  });
}

/** «e3d5» تصير «Nd5» في هذا الموقف. */
export function sanOf(fen: string, uci: string): string {
  const promotion = uci.slice(4);
  return new Chess(fen).move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    ...(promotion ? { promotion } : {}),
  }).san;
}

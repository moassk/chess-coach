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

/** يعيد لعب مباراة ويرجع كل نقلة بموقفها قبلها وبعدها. startFen: إذا لا تبدأ من أول المباراة. */
export function replay(moves: readonly string[], startFen?: string): ReplayedMove[] {
  const game = new Game([], startFen);
  return moves.map((uci) => {
    const { fen: fenBefore, turn: color } = game.position;
    game.play(uci);
    const { fen: fenAfter, sans } = game.position;
    return { uci, san: sans[sans.length - 1] as string, color, fenBefore, fenAfter };
  });
}

/** مواقف مباراة تطول وتقصر أثناء اللعب، بدون إعادة لعبها من أولها كل مرة. */
export class FenTrail {
  #moves: readonly string[] = [];
  readonly #fens: string[] = [new Chess().fen()];

  /** الموقف بعد ply نقلة من هذه المباراة. */
  at(moves: readonly string[], ply: number): string {
    const different = moves.findIndex((uci, i) => uci !== this.#moves[i]);
    const shared = different < 0 ? moves.length : different;
    this.#fens.length = Math.min(this.#fens.length, shared + 1);
    this.#moves = moves;
    while (this.#fens.length <= ply) {
      const uci = moves[this.#fens.length - 1];
      const chess = new Chess(this.#fens[this.#fens.length - 1]);
      if (!uci) throw new Error(`المباراة أقصر من ${ply} نقلة`);
      const promotion = uci.slice(4);
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(promotion ? { promotion } : {}) });
      this.#fens.push(chess.fen());
    }
    return this.#fens[ply] as string;
  }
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

import { Game } from '../src/engine/game';

export const KIWIPETE = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';

/** عدد المواقف بعد كل النقلات الممكنة. الأرقام المعروفة من chessprogramming.org/Perft_Results. */
export function perft(fen: string | undefined, depth: number): number {
  const { legal, fen: current } = new Game([], fen).position;
  if (depth === 1) return legal.length;
  return legal.reduce(
    (sum, { uci }) => sum + perft(new Game([uci], current).position.fen, depth - 1),
    0,
  );
}

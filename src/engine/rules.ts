import { Chess } from 'chess.js';

/**
 * النقلات القانونية في موقف منفرد، بصيغة UCI: «e2e4»، والترقية «a7a8q»، والتبييت «e1g1».
 * لمباراة كاملة استخدم Game، لأنها تعرف نهاية المباراة والتكرار.
 */
export function legalMoves(fen: string): string[] {
  return new Chess(fen)
    .moves({ verbose: true })
    .map((move) => `${move.from}${move.to}${move.promotion ?? ''}`);
}

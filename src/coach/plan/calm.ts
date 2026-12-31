import type { Color } from '../../engine/game';
import { replay, type ReplayedMove } from '../../engine/replay';
import { Scene } from '../../engine/scene';
import { mateThreats } from '../threats';

/** عندها ينتهي الافتتاح ولو لم تبيّت. */
export const OPENING_MOVES = 10;

/** لا كش، ولا تهديد بكش مات، ولا أكل يكسب شيئًا لأحد، ولو بيدقًا. كله من الرقعة. */
export function isCalm(position: Scene): boolean {
  const idle = position.pass();
  if (!idle || position.matesInOne || mateThreats(position).length > 0) return false;
  const wins = (scene: Scene) =>
    scene.pieces(scene.turn === 'w' ? 'b' : 'w').some(({ kind, square }) => kind !== 'k' && scene.exchange(square) > 0);
  return !wins(position) && !wins(idle);
}

const isCastling = ({ san }: Pick<ReplayedMove, 'san'>) => san.startsWith('O-O');

/** رقم نقلتك التي دورها بعد ply نقلة. */
export const moveNumber = (ply: number): number => Math.floor(ply / 2) + 1;

/** بيّتّ أو وصلت النقلة 10، والدور لك والموقف هادي بعد رد الخصم. */
export function isOpeningOver(played: readonly ReplayedMove[], player: Color): boolean {
  const last = played[played.length - 1];
  if (!last || last.color === player) return false;
  const isDone =
    moveNumber(played.length) >= OPENING_MOVES || played.some((move) => move.color === player && isCastling(move));
  // أكل للتو: قد يبقى ردك
  return isDone && new Scene(last.fenBefore).captured(last.uci) === null && isCalm(new Scene(last.fenAfter));
}

/** أول موقف لك بعد نهاية الافتتاح: كم نقلة لُعبت قبله. null: لم تصل له المباراة، أو لم تلعب بعده. */
export function openingEnd(moves: readonly string[], player: Color): number | null {
  const played = replay(moves);
  for (let ply = 1; ply < played.length; ply += 1) {
    if (isOpeningOver(played.slice(0, ply), player)) return ply;
  }
  return null;
}

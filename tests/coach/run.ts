import { commentOnRound, whyHePlayed, type Round } from '../../src/coach/comment';
import { passPosition } from '../../src/coach/hisMove';
import { stopForLoss, stopForThreat, type Stop } from '../../src/coach/stops';
import { readYourMove } from '../../src/coach/yourMove';
import type { GameRecord } from '../../src/data/records';
import { replay } from '../../src/engine/replay';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { linesOf } from '../games';

/**
 * يمر على مباراة لُعبت كما هي، ويسجل أين كان المدرب سيتوقف أو ينبّه. النقلة التي يرجّعها تُعتبر مكررة،
 * لأن المباراة أكملت بها.
 */
export async function runTraining(engine: UciEngine, game: GameRecord, limit: number) {
  const lines = linesOf(game);
  const played = replay(game.moves);
  let stops: readonly Stop[] = [];
  const alerts: number[] = [];
  const comments: { n: number; kind: string }[] = [];
  for (const [ply, move] of played.entries()) {
    if (move.color !== game.playerColor) continue;
    const n = Math.floor(ply / 2) + 1;
    const [before, after] = [lines[ply] ?? [], lines[ply + 1] ?? []];
    const { fenBefore, uci } = move;
    const yours = { fenBefore, uci, before, after, previous: played[ply - 1] ?? null };
    stops = stopForLoss(stops, { n, uci, finding: readYourMove(yours) }, limit) ?? stops;
    const reply = played[ply + 1];
    const now = lines[ply + 2];
    if (!reply || !now?.length) continue;
    const his = { fenBefore: reply.fenBefore, uci: reply.uci };
    const pass = passPosition({ ...his, yours });
    const round: Round = { yours, his, now, ifPass: pass === null ? null : await engine.probe(pass) };
    const comment = commentOnRound(round, 'chatty');
    if (comment) comments.push({ n: n + 1, kind: comment.kind });
    if (comment?.kind === 'mate-in-one') alerts.push(n + 1);
    else stops = stopForThreat(stops, { n: n + 1, finding: whyHePlayed(round) }, limit) ?? stops;
  }
  return { stops, alerts, comments };
}

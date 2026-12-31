import { Alarms } from '../../src/coach/alarms';
import { commentOnRound, whyHePlayed, type Round } from '../../src/coach/comment';
import { stopForLoss, stopForThreat, type Stop } from '../../src/coach/stops';
import type { TrainingAlert } from '../../src/coach/trainer';
import { deepMateThreat } from '../../src/coach/mates';
import { readYourMove } from '../../src/coach/yourMove';
import type { GameRecord } from '../../src/data/records';
import { replay } from '../../src/engine/replay';
import { Scene } from '../../src/engine/scene';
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
  const alarms = new Alarms();
  const alerts: number[] = [];
  const comments: { n: number; kind: string }[] = [];
  for (const [ply, move] of played.entries()) {
    if (move.color !== game.playerColor) continue;
    const n = Math.floor(ply / 2) + 1;
    const [before, after] = [lines[ply] ?? [], lines[ply + 1] ?? []];
    const { fenBefore, uci } = move;
    const yours = { fenBefore, uci, before, after, previous: played[ply - 1] ?? null };
    const attempt = { n, before: new Scene(fenBefore), uci, lines: before };
    const alarm = alarms.judge(attempt);
    if (alarm) alarms.commit(alarm, attempt);
    else stops = stopForLoss(stops, { n, uci, finding: readYourMove(yours) }, limit) ?? stops;
    const reply = played[ply + 1];
    const now = lines[ply + 2];
    if (!reply || !now?.length) continue;
    const his = { fenBefore: reply.fenBefore, uci: reply.uci };
    const position = new Scene(reply.fenAfter);
    const idle = position.pass();
    const ifPass = !idle || idle.matesInOne ? null : await engine.probe(idle.fen);
    const round: Round = { yours, his, now, ifPass };
    const comment = commentOnRound(round, 'chatty');
    if (comment) comments.push({ n: n + 1, kind: comment.kind });
    if (comment?.kind === 'mate-in-one') alerts.push(n + 1);
    else if (deepMateThreat(position, now, ifPass) && alarms.askMate(n + 1)) continue;
    else stops = stopForThreat(stops, { n: n + 1, finding: whyHePlayed(round) }, limit) ?? stops;
  }
  const alarmed: readonly TrainingAlert[] = alarms.alerts;
  return { stops, alerts, alarmed, comments };
}

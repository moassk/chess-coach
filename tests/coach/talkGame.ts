import { reviewGame } from '../../src/coach/gameReview';
import { passNeededAfter, type TalkGame } from '../../src/coach/talk/game';
import type { GameRecord } from '../../src/data/records';
import { replay } from '../../src/engine/replay';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';

type Finished = Pick<GameRecord, 'moves' | 'playerColor' | 'strength' | 'coachId'>;

/** مباراة جاهزة للمراجعة، وتحليل «لو مرّرت» من المحرك الحقيقي، كما يحسبه Analyses. */
export async function talkGameOf(
  engine: UciEngine,
  game: Finished,
  lines: readonly PositionLines[],
): Promise<TalkGame> {
  const { moves, playerColor: player, coachId } = game;
  const passes: Record<number, PositionLines> = {};
  const played = replay(moves);
  for (const [i, move] of played.entries()) {
    const fen = move.color === player ? null : passNeededAfter(move, played[i - 1] ?? null);
    const answer = fen && (await engine.probe(fen));
    if (answer) passes[i + 1] = answer;
  }
  return { review: reviewGame(moves, lines, player, game.strength), lines, passes, player, coachId };
}

/** بلا تحليل «لو مرّرت»، كما إذا لم يجب المحرك. */
export function talkGameWithout(game: Finished, lines: readonly PositionLines[]): TalkGame {
  const { moves, playerColor: player, coachId } = game;
  return { review: reviewGame(moves, lines, player, game.strength), lines, passes: {}, player, coachId };
}

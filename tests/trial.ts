import { trialMoves, type Trial } from '../src/coach/talk/trial';
import type { TalkGame } from '../src/coach/talk/game';
import { Game } from '../src/engine/game';
import type { PositionLines } from '../src/engine/stockfish/lines';

export const fenAfter = (moves: readonly string[]) => new Game(moves).position.fen;

/** أجوبة محرك وهمي لمواقف: لكل موقف تقييم مختلف، وخط من نقلات قانونية فعلًا. */
export function fakeLines(positions: readonly (readonly string[])[]): Record<string, PositionLines> {
  const found: Record<string, PositionLines> = {};
  for (const [i, moves] of positions.entries()) {
    const line = new Game(moves);
    const pv: string[] = [];
    for (let step = 0; step < 4 && line.position.legal.length > 0; step += 1) {
      const { legal } = line.position;
      const { uci } = legal[(i * 7 + step * 3) % legal.length] as { uci: string };
      pv.push(uci);
      line.play(uci);
    }
    if (pv.length > 0) found[fenAfter(moves)] = [{ score: { cp: 40 + i * 90 }, pv }];
  }
  return found;
}

/** تحليل كل موقف في التجربة: المحفوظ إذا كان من المباراة، وإلا جواب المحرك الوهمي. */
export function linesFor(game: TalkGame, trial: Trial, probes: Record<string, PositionLines>) {
  const moves = trialMoves(trial);
  return (ply: number): PositionLines | undefined => {
    const isReal = moves.slice(0, ply).every((uci, i) => game.review.moves[i]?.uci === uci);
    return isReal && game.lines[ply]?.length ? game.lines[ply] : probes[fenAfter(moves.slice(0, ply))];
  };
}

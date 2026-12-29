import { Game, type Outcome } from '../../engine/game';
import type { PositionLines } from '../../engine/stockfish/lines';
import { classifyGame } from '../classify';
import { outcomeText } from '../outcome';
import { winChance } from '../winChance';
import { say, type Say, type TalkGame } from './game';
import { playedTalk } from './moveTalk';

/** تجربة في المراجعة: موقف منها، ثم نقلات لم تُلعب. المباراة نفسها لا تتغير. */
export interface Trial {
  /** النقلات من أول المباراة إلى الموقف الذي بدأت منه */
  base: readonly string[];
  /** ما جرّبته بعدها، للطرفين */
  tried: readonly string[];
}

/** تحليل موقف بعد هذا العدد من النقلات من أول المباراة. undefined: لم يُحسب. */
export type LinesAt = (ply: number) => PositionLines | undefined;

export const trialMoves = ({ base, tried }: Trial): string[] => [...base, ...tried];

/** فرصتك أنت في موقف. النهاية معروفة من الرقعة: المات 100 أو صفر، والتعادل 50. null: لا جواب من المحرك. */
export function chanceIn(
  game: TalkGame,
  { turn, outcome }: { turn: 'w' | 'b'; outcome: Outcome | null },
  lines: PositionLines | undefined,
): number | null {
  if (outcome) return outcome.winner === null ? 50 : outcome.winner === game.player ? 100 : 0;
  const [best] = lines ?? [];
  if (!best) return null;
  const chance = winChance(best.score);
  return turn === game.player ? chance : 100 - chance;
}

/**
 * آخر نقلة في التجربة كأنها نقلة في مباراة، ليقول عنها المدرب ما يقوله في المراجعة، من القوالب نفسها.
 * معها النقلة التي قبلها إذا كان تحليلها معروفًا: «رديت وأخذت» يحتاجها. null: ينقصها تحليل.
 */
function lastMoves(game: TalkGame, moves: readonly string[], linesAt: LinesAt): TalkGame | null {
  const end = moves.length;
  const { outcome } = new Game(moves).position;
  const known = (ply: number) => (ply === end && outcome ? [] : linesAt(ply));
  const start = [end - 2, end - 1].find(
    (from) => from >= 0 && Array.from({ length: end - from + 1 }, (_, i) => known(from + i)).every(Boolean),
  );
  if (start === undefined) return null;
  const lines = Array.from({ length: end - start + 1 }, (_, i) => known(start + i) ?? []);
  // موقف بلا خطوط والمباراة لم تنتهِ: المحرك لم يجب
  if (lines.some((position, i) => position.length === 0 && !(i === lines.length - 1 && outcome))) return null;
  const { fen } = new Game(moves.slice(0, start)).position;
  const played = classifyGame(moves.slice(start), lines, fen);
  return { ...game, review: { ...game.review, moves: played, mine: [], moments: [] }, lines, passes: {} };
}

/** قبل أول نقلة: بعد «كمّل التجربة»، أو رجّعت كل النقلات. */
const EMPTY = 'حرّك أي قطعة، لك أو لي، وأقول لك وش يصير.';
export const NO_ANSWER = 'ما قدرت أحسبها الحين. رجّع النقلة وجرّبها مرة ثانية.';

/** ما يقوله المدرب عن آخر نقلة جرّبتها، أو عن نهاية المباراة داخل التجربة. */
export function trialTalk(game: TalkGame, trial: Trial, linesAt: LinesAt): Say[] {
  if (trial.tried.length === 0) return [say(EMPTY)];
  const moves = trialMoves(trial);
  const { outcome } = new Game(moves).position;
  if (outcome) return [say(`هنا تنتهي المباراة: ${outcomeText(outcome, game.player)}.`)];
  const played = lastMoves(game, moves, linesAt);
  if (!played) return [say(NO_ANSWER)];
  return playedTalk(played, played.review.moves.length - 1, trial.tried.length);
}

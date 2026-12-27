import { uciSquares, type AnalyzedMove } from '../../coach/moves';
import { closestMove, type ReviewView } from '../../coach/review';
import { sampleGame, type KeyMoment } from '../../data/sampleGame';
import type { BoardArrow } from '../board/Board';
import { setQuery, useQuery } from '../router';

const ALL_MOVES = sampleGame.moves.filter((move) => move.side === 'w');
const KEY_MOVES = sampleGame.keyMoments.map(({ move }) => closestMove(ALL_MOVES, move));
const VIEWS: Record<ReviewView, AnalyzedMove[]> = { key: KEY_MOVES, all: ALL_MOVES };

/** التحليل يفتح على اللحظة اللي لها شرح مكتوب، مثل الصورة المرجعية. */
const FIRST_SHOWN = sampleGame.keyMoments.find((moment) => moment.text)?.move ?? 1;

function arrowsFor(move: AnalyzedMove): BoardArrow[] {
  const [bestFrom, bestTo] = uciSquares(move.bestUci);
  const best: BoardArrow = { from: bestFrom, to: bestTo, kind: 'best' };
  if (move.uci === move.bestUci) return [best];
  const [from, to] = uciSquares(move.uci);
  return [{ from, to, kind: 'played' }, best];
}

/** حالة شاشة التحليل كلها في الرابط: العرض ورقم النقلة. */
export function useReview() {
  const query = useQuery();
  const view: ReviewView = query.get('view') === 'all' ? 'all' : 'key';
  const moves = VIEWS[view];
  const move = closestMove(moves, Number(query.get('move')) || FIRST_SHOWN);
  const index = moves.indexOf(move);
  const moment: KeyMoment | undefined = sampleGame.keyMoments.find(({ move: n }) => n === move.n);

  const show = (nextView: ReviewView, n: number) =>
    setQuery({ view: nextView, move: String(closestMove(VIEWS[nextView], n).n) });

  return {
    view,
    moves,
    move,
    index,
    moment,
    arrows: arrowsFor(move),
    counts: { key: KEY_MOVES.length, all: ALL_MOVES.length },
    select: (n: number) => show(view, n),
    changeView: (nextView: ReviewView) => show(nextView, move.n),
    previous: moves[index - 1],
    next: moves[index + 1],
  };
}

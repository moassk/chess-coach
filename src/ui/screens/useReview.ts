import { isReason } from '../../coach/explain';
import type { GameReview, ReviewedMove } from '../../coach/gameReview';
import { uciSquares } from '../../coach/moves';
import { closestMove, type ReviewView } from '../../coach/review';
import type { BoardArrow } from '../board/Board';
import { setQuery, useQuery } from '../router';

/** سهم النقلة الملعوبة وسهم الأفضل. واحد إذا كانت هي الأفضل. */
export function arrowsFor(move: ReviewedMove): BoardArrow[] {
  const [bestFrom, bestTo] = uciSquares(move.bestUci);
  const best: BoardArrow = { from: bestFrom, to: bestTo, kind: 'best' };
  if (move.uci === move.bestUci) return [best];
  const [from, to] = uciSquares(move.uci);
  return [{ from, to, kind: 'played' }, best];
}

/** حالة شاشة التحليل كلها في الرابط: العرض ورقم النقلة. */
export function useReview({ mine, moments }: GameReview) {
  const query = useQuery();
  const views: Record<ReviewView, ReviewedMove[]> = { key: moments, all: mine };
  // مباراة بلا أخطاء ولا «رائع»: كل النقلات فقط
  const view: ReviewView = query.get('view') === 'all' || moments.length === 0 ? 'all' : 'key';
  const moves = views[view];
  // تفتح على أول لحظة لها سبب مثبت
  const first = moments.find(({ explanation }) => isReason(explanation)) ?? moments[0];
  const move = closestMove(moves, Number(query.get('move')) || (first?.n ?? 1));
  const index = moves.indexOf(move);

  const show = (nextView: ReviewView, n: number) =>
    setQuery({ view: nextView, move: String(closestMove(views[nextView], n).n) });

  return {
    view,
    moves,
    move,
    index,
    select: (n: number) => show(view, n),
    changeView: (nextView: ReviewView) => show(nextView, move.n),
    previous: moves[index - 1],
    next: moves[index + 1],
  };
}

import { useMemo } from 'react';
import { closestMove, type ReviewView } from '../../../coach/review';
import { isMistake } from '../../../coach/gameReview';
import { turningPoint } from '../../../coach/talk/gameTalk';
import type { TalkGame } from '../../../coach/talk/game';
import { setQuery, useQuery } from '../../router';

/** أين نحن في المراجعة: كلمة الافتتاح، أو نقلة برقمها من صفر، أو الختام. */
export type Stop = 'start' | number | 'end';

/** النقلة التي على الرقعة وفي الجدول. الافتتاح يعرض مكان الانقلاب، والختام الموقف الأخير. */
export function shownPly(game: TalkGame, stop: Stop): number {
  if (typeof stop === 'number') return stop;
  return (stop === 'start' ? turningPoint(game) : null) ?? game.review.moves.length - 1;
}

/**
 * المكان كله في الرابط: العرض والنقلة، فتحديث الصفحة يبقيه. at هو رقم الموقف بعد النقلة.
 * planAt نقلة الخصم التي بعدها خطتك: تقف عندها المراجعة مع اللحظات.
 */
export function useTalk({ review, player }: TalkGame, planAt: number | null) {
  const query = useQuery();
  const { moves, moments, mine } = review;
  const plyOf = useMemo(() => {
    const plies = new Map(moves.map(({ n, side }, ply) => [`${n}${side}`, ply]));
    return (n: number) => plies.get(`${n}${player}`) ?? 0;
  }, [moves, player]);
  const stopsOf: Record<ReviewView, Stop[]> = {
    key: ['start', ...[...moments.map(({ n }) => plyOf(n)), ...(planAt === null ? [] : [planAt])].sort((a, b) => a - b), 'end'],
    all: ['start', ...moves.keys(), 'end'],
  };
  const view: ReviewView = query.get('view') === 'all' || moments.length === 0 ? 'all' : 'key';

  /** at من شاشتنا، وmove رقم نقلة لك من رابط قديم. */
  const wanted = (): Stop => {
    const at = query.get('at');
    if (at === 'end') return 'end';
    const ply = Number(at) - 1;
    if (moves[ply]) return ply;
    const n = Number(query.get('move'));
    return n > 0 ? plyOf(closestMove(view === 'key' ? moments : mine, n).n) : 'start';
  };
  const asked = wanted();
  const stops = stopsOf[view];
  const stop = stops.includes(asked) ? asked : 'start';

  const go = (nextView: ReviewView, next: Stop) => {
    const game = query.get('game');
    const at = typeof next === 'number' ? String(next + 1) : next;
    setQuery({ ...(game ? { game } : {}), view: nextView, at });
  };

  return {
    view,
    stops,
    stop,
    index: stops.indexOf(stop),
    previous: stops[stops.indexOf(stop) - 1] ?? null,
    next: stops[stops.indexOf(stop) + 1] ?? null,
    select: (next: Stop) => go(view, next),
    /** من الرسم: لحظة مهمة تبقى في عرضها، وأي نقلة ثانية في «كل النقلات» */
    pick: (at: number) => {
      const target: Stop = at === 0 ? 'start' : at - 1;
      go(stops.includes(target) ? view : 'all', target);
    },
    changeView: (nextView: ReviewView) => {
      if (nextView === 'all' || typeof stop !== 'number') return go(nextView, stop);
      // أقرب لحظة مهمة للنقلة المعروضة
      const plies = moments.map(({ n }) => plyOf(n));
      const [closest] = plies.sort((a, b) => Math.abs(a - stop) - Math.abs(b - stop));
      return go('key', closest ?? 'start');
    },
    isMistakeOfMine: (ply: number) => {
      const move = moves[ply];
      return move !== undefined && move.side === player && isMistake(move);
    },
  };
}

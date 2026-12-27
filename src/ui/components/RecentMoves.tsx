import { pairMoves } from '../../engine/moveList';
import './moves.css';

/** شريط آخر 3 نقلات في الجوال. آخر نقلة بخط عريض. */
export function RecentMoves({ moves }: { moves: readonly string[] }) {
  const recent = pairMoves(moves).slice(-3);
  return (
    <div className="recent-moves" dir="ltr" aria-label="آخر النقلات" role="group">
      {recent.map(({ n, white, black }, i) => {
        const isLast = i === recent.length - 1;
        return (
          <span key={n}>
            <span className="muted">{n}.</span>{' '}
            {isLast && black === null ? <strong>{white}</strong> : white}
            {black !== null && <> {isLast ? <strong>{black}</strong> : black}</>}
          </span>
        );
      })}
    </div>
  );
}

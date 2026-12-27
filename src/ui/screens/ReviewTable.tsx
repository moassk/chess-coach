import type { AnalyzedMove, Side } from '../../coach/moves';
import { tableWindow } from '../../coach/review';
import { MoveBadge } from '../components/MoveBadge';
import '../components/moves.css';

interface ReviewTableProps {
  game: readonly AnalyzedMove[];
  current: AnalyzedMove;
}

function MoveCell({ move, isCurrent }: { move: AnalyzedMove | undefined; isCurrent: boolean }) {
  return (
    <td className="review-table-move" aria-current={isCurrent ? 'true' : undefined}>
      {move && (
        <span>
          <MoveBadge label={move.label} size="row" />
          {move.san}
        </span>
      )}
    </td>
  );
}

/** 8 نقلات حول النقلة الحالية، على الكمبيوتر فقط. */
export function ReviewTable({ game, current }: ReviewTableProps) {
  const total = game[game.length - 1]?.n ?? 0;
  const [first, last] = tableWindow(current.n, total);
  const find = (n: number, side: Side) =>
    game.find((move) => move.n === n && move.side === side);
  const numbers = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return (
    <table className="review-table" dir="ltr" aria-label="تصنيف النقلات">
      <tbody>
        {numbers.map((n) => (
          <tr key={n}>
            <td className="review-table-number">{n}</td>
            <MoveCell move={find(n, 'w')} isCurrent={find(n, 'w') === current} />
            <MoveCell move={find(n, 'b')} isCurrent={find(n, 'b') === current} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

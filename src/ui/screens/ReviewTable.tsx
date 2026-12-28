import { useEffect, useRef } from 'react';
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

/** 8 نقلات حول النقلة الحالية، على الكمبيوتر فقط. في النافذة القصيرة يتمرر داخل مكانه. */
export function ReviewTable({ game, current }: ReviewTableProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = box.current;
    const row = view?.querySelector('[aria-current]')?.closest('tr');
    if (!view || !row) return;
    // يعمل مرة في البداية، ثم مع كل تغيّر في المقاس: وصول الخط، أو تغيير حجم النافذة.
    // ويمرّر الصندوق وحده، لأن scrollIntoView قد يحرّك الصفحة كلها
    const observer = new ResizeObserver(() => {
      view.scrollTop = row.offsetTop - (view.clientHeight - row.offsetHeight) / 2;
    });
    observer.observe(view);
    observer.observe(row);
    return () => observer.disconnect();
  }, [current]);
  const total = game[game.length - 1]?.n ?? 0;
  const [first, last] = tableWindow(current.n, total);
  const find = (n: number, side: Side) =>
    game.find((move) => move.n === n && move.side === side);
  const isCurrent = (n: number, side: Side) => current.n === n && current.side === side;
  const numbers = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return (
    <div className="review-scroll" ref={box}>
      <table className="review-table" dir="ltr" aria-label="تصنيف النقلات">
        <tbody>
          {numbers.map((n) => (
            <tr key={n}>
              <td className="review-table-number">{n}</td>
              <MoveCell move={find(n, 'w')} isCurrent={isCurrent(n, 'w')} />
              <MoveCell move={find(n, 'b')} isCurrent={isCurrent(n, 'b')} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import type { LabeledMove, Side } from '../../coach/moves';
import { tableWindow } from '../../coach/review';
import { MoveBadge } from '../components/MoveBadge';
import '../components/moves.css';

interface ReviewTableProps {
  game: readonly LabeledMove[];
  current: LabeledMove;
  /** الضغط على نقلة ينقل لها. بدونه الجدول للعرض فقط */
  onPick?: ((ply: number) => void) | undefined;
}

interface MoveCellProps {
  move: LabeledMove | undefined;
  isCurrent: boolean;
  onPick?: (() => void) | undefined;
}

function MoveCell({ move, isCurrent, onPick }: MoveCellProps) {
  const Cell = onPick ? 'button' : 'span';
  const press = onPick && move && { type: 'button' as const, onClick: onPick, 'aria-label': `نقلة ${move.n}: ${move.san}` };
  return (
    <td className="review-table-move" aria-current={isCurrent ? 'true' : undefined}>
      {move && (
        <Cell {...press}>
          <MoveBadge label={move.label} size="row" />
          {move.san}
        </Cell>
      )}
    </td>
  );
}

/** 8 نقلات حول النقلة الحالية، على الكمبيوتر فقط. في النافذة القصيرة يتمرر داخل مكانه. */
export function ReviewTable({ game, current, onPick }: ReviewTableProps) {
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
  const cell = (n: number, side: Side) => {
    const move = find(n, side);
    const pick = onPick && move ? () => onPick(game.indexOf(move)) : undefined;
    return <MoveCell move={move} isCurrent={current.n === n && current.side === side} onPick={pick} />;
  };
  const numbers = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return (
    <div className="review-scroll" ref={box}>
      <table className="review-table" dir="ltr" aria-label="تصنيف النقلات">
        <tbody>
          {numbers.map((n) => (
            <tr key={n}>
              <td className="review-table-number">{n}</td>
              {cell(n, 'w')}
              {cell(n, 'b')}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

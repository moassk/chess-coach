import { useEffect, useRef } from 'react';
import type { LabeledMove, Side } from '../../coach/moves';
import { tableWindow } from '../../coach/review';
import { MoveBadge } from '../components/MoveBadge';
import { MoveColumns, type MoveNames } from '../components/MoveColumns';
import '../components/moves.css';

interface ReviewTableProps extends MoveNames {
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
          <bdi dir="ltr">{move.san}</bdi>
        </Cell>
      )}
    </td>
  );
}

/** 8 نقلات حول النقلة الحالية، على الكمبيوتر فقط. في النافذة القصيرة يتمرر داخل مكانه. */
export function ReviewTable({ game, current, onPick, white, black }: ReviewTableProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = box.current;
    const row = view?.querySelector('[aria-current]')?.closest('tr');
    const table = row?.closest('table');
    if (!view || !row || !table) return;
    // يعمل مرة في البداية، ثم مع كل تغيّر في المقاس: وصول الخط، أو تغيير حجم النافذة.
    // ويمرّر الصندوق وحده، لأن scrollIntoView قد يحرّك الصفحة كلها
    const observer = new ResizeObserver(() => {
      const head = table.tHead?.offsetHeight ?? 0;
      const end = table.offsetHeight - view.clientHeight;
      const middle = Math.min(row.offsetTop - (view.clientHeight - row.offsetHeight) / 2, end);
      // يبدأ من أول صف، فلا يبقى جزء من صف تحت الرأس
      const starts = [...(table.tBodies[0]?.rows ?? [])].map(({ offsetTop }) => offsetTop - head);
      view.scrollTop = Math.min(starts.find((start) => start >= middle) ?? middle, row.offsetTop - head);
    });
    observer.observe(view);
    // الجدول لا الصف: الخط قد يطوّل الرأس وحده، فتنزل الصفوف وهي بمقاسها
    observer.observe(table);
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
      <table className="review-table" aria-label="تصنيف النقلات">
        <MoveColumns white={white} black={black} />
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

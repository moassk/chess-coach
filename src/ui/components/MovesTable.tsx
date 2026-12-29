import { useEffect, useRef } from 'react';
import { pairMoves } from '../../engine/moveList';
import type { Color } from '../../engine/game';
import { MoveColumns, type MoveNames } from './MoveColumns';
import './moves.css';

interface MovesTableProps extends MoveNames {
  moves: readonly string[];
  /** الموقف المعروض وأنت تتفرج، بعدد نقلاته. null: الموقف الحالي */
  shown: number | null;
  /** الضغط على نقلة يعرض الموقف بعدها */
  onPick: (ply: number) => void;
}

/** أسماء العمودين: من يبدأ أولًا. */
export const moveNames = (playerColor: Color, opponent: string): MoveNames =>
  playerColor === 'w' ? { white: 'أنت', black: opponent } : { white: opponent, black: 'أنت' };

/** جدول النقلات في شاشات اللعب على الكمبيوتر. إذا طال يتمرر ويلحق آخر نقلة. */
export function MovesTable({ moves, white, black, shown, onPick }: MovesTableProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [moves]);
  // أزرار التنقل قد تعرض نقلة خارج الظاهر من القائمة
  useEffect(() => {
    const view = box.current;
    const row = view?.querySelector('[aria-current]')?.closest('tr');
    const head = view?.querySelector('thead');
    if (!view || !row || !head) return;
    const [frame, line] = [view.getBoundingClientRect(), row.getBoundingClientRect()];
    const top = frame.top + head.getBoundingClientRect().height;
    if (line.top < top) view.scrollTop -= top - line.top;
    if (line.bottom > frame.bottom) view.scrollTop += line.bottom - frame.bottom;
  }, [shown]);
  const cell = (san: string | null, n: number, ply: number) => (
    <td className="moves-table-move">
      {san && (
        <button
          type="button"
          aria-label={`نقلة ${n}: ${san}`}
          aria-current={ply === shown ? 'true' : undefined}
          onClick={() => onPick(ply)}
        >
          <bdi dir="ltr">{san}</bdi>
        </button>
      )}
    </td>
  );
  return (
    <div className="moves-scroll" ref={box}>
      <table className="moves-table" aria-label="النقلات">
        <MoveColumns white={white} black={black} />
        <tbody>
          {pairMoves(moves).map((pair) => (
            <tr key={pair.n}>
              <td className="moves-table-number">{pair.n}</td>
              {cell(pair.white, pair.n, pair.n * 2 - 1)}
              {cell(pair.black, pair.n, pair.n * 2)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

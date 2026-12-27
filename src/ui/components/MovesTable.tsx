import { useEffect, useRef } from 'react';
import { pairMoves } from '../../engine/moveList';
import './moves.css';

/** جدول النقلات في شاشات اللعب على الكمبيوتر. إذا طال يتمرر ويلحق آخر نقلة. */
export function MovesTable({ moves }: { moves: readonly string[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [moves]);
  return (
    <div className="moves-scroll" ref={box}>
      <table className="moves-table" dir="ltr" aria-label="النقلات">
        <tbody>
          {pairMoves(moves).map(({ n, white, black }) => (
            <tr key={n}>
              <td className="moves-table-number">{n}</td>
              <td>{white}</td>
              <td>{black}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

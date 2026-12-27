import { pairMoves } from '../../engine/moveList';
import './moves.css';

/** جدول النقلات في شاشات اللعب على الكمبيوتر. */
export function MovesTable({ moves }: { moves: readonly string[] }) {
  return (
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
  );
}

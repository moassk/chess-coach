import { useEffect, useRef } from 'react';
import { pairMoves } from '../../engine/moveList';
import type { Color } from '../../engine/game';
import { MoveColumns, type MoveNames } from './MoveColumns';
import './moves.css';

interface MovesTableProps extends MoveNames {
  moves: readonly string[];
}

/** أسماء العمودين: من يبدأ أولًا. */
export const moveNames = (playerColor: Color, opponent: string): MoveNames =>
  playerColor === 'w' ? { white: 'أنت', black: opponent } : { white: opponent, black: 'أنت' };

/** جدول النقلات في شاشات اللعب على الكمبيوتر. إذا طال يتمرر ويلحق آخر نقلة. */
export function MovesTable({ moves, white, black }: MovesTableProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [moves]);
  const cell = (san: string | null) => (
    <td className="moves-table-move">{san && <bdi dir="ltr">{san}</bdi>}</td>
  );
  return (
    <div className="moves-scroll" ref={box}>
      <table className="moves-table" aria-label="النقلات">
        <MoveColumns white={white} black={black} />
        <tbody>
          {pairMoves(moves).map((pair) => (
            <tr key={pair.n}>
              <td className="moves-table-number">{pair.n}</td>
              {cell(pair.white)}
              {cell(pair.black)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

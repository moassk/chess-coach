import { FILES, parseFen, type BoardSquare } from '../../engine/fen';
import { arrowPoints } from './arrow';
import { PIECES } from './pieces';
import './board.css';

export interface BoardArrow {
  from: string;
  to: string;
  kind: 'played' | 'best';
}

interface BoardProps {
  fen: string;
  /** مربعا آخر نقلة */
  last?: readonly [from: string, to: string];
  /** المربعات المهددة، حولها إطار أحمر */
  focus?: readonly string[];
  arrows?: readonly BoardArrow[];
  /** الأرقام والحروف حول الرقعة */
  coordinates?: boolean;
}

function Piece({ piece }: { piece: NonNullable<BoardSquare['piece']> }) {
  const { body, detail } = PIECES[piece.kind];
  return (
    <svg className={`piece piece--${piece.white ? 'white' : 'black'}`} viewBox="0 0 45 45">
      <path className="piece-body" d={body} />
      <path className="piece-detail" d={detail} />
    </svg>
  );
}

/** الرقعة الوحيدة في التطبيق. اتجاهها LTR دائمًا، وa1 أسفل اليسار. */
export function Board({ fen, last, focus = [], arrows = [], coordinates = true }: BoardProps) {
  return (
    <div className="board" dir="ltr" role="img" aria-label="رقعة الشطرنج" data-fen={fen}>
      {parseFen(fen).map((square) => {
        const classes = ['square', square.dark ? 'square--dark' : 'square--light'];
        if (last?.includes(square.name)) classes.push('square--last');
        if (focus.includes(square.name)) classes.push('square--focus');
        return (
          <div key={square.name} className={classes.join(' ')} data-square={square.name}>
            {coordinates && square.file === 0 && (
              <span className="square-rank">{square.name.charAt(1)}</span>
            )}
            {square.piece && <Piece piece={square.piece} />}
            {coordinates && square.row === 7 && (
              <span className="square-file">{FILES[square.file]}</span>
            )}
          </div>
        );
      })}
      {arrows.length > 0 && (
        <svg className="board-arrows" viewBox="0 0 8 8">
          {arrows.map(({ from, to, kind }) => (
            <polygon
              key={`${from}${to}${kind}`}
              className={`arrow arrow--${kind}`}
              points={arrowPoints(from, to)}
            />
          ))}
        </svg>
      )}
    </div>
  );
}

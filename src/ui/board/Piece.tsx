import type { CSSProperties } from 'react';
import type { PieceCode } from '../../engine/fen';
import { PIECES } from './pieces';

interface PieceProps {
  kind: PieceCode;
  white: boolean;
  /** إزاحة البداية بعدد المربعات. إذا موجودة تنزلق القطعة منها إلى مكانها */
  slideFrom?: { columns: number; rows: number } | undefined;
}

/** القطعة تملأ 90% من مربعها، والإزاحة بالنسبة لمقاسها هي. */
const SQUARES_TO_PERCENT = 100 / 0.9;

export function Piece({ kind, white, slideFrom }: PieceProps) {
  const { body, detail } = PIECES[kind];
  const style = slideFrom && {
    '--slide-x': `${slideFrom.columns * SQUARES_TO_PERCENT}%`,
    '--slide-y': `${slideFrom.rows * SQUARES_TO_PERCENT}%`,
  };
  return (
    <svg
      className={`piece piece--${white ? 'white' : 'black'} ${slideFrom ? 'piece--slide' : ''}`}
      viewBox="0 0 45 45"
      aria-hidden="true"
      style={style as CSSProperties | undefined}
    >
      <path className="piece-body" d={body} />
      <path className="piece-detail" d={detail} />
    </svg>
  );
}

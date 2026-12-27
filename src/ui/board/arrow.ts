import { squarePosition } from '../../engine/fen';

/** المقاسات كلها نسبة من ضلع المربع. */
const SHAFT_HALF = 0.09;
const HEAD_HALF = 0.26;
const HEAD_LENGTH = 0.4;
const TAIL_GAP = 0.32;

/** نقاط السهم على رقعة مقاسها 8×8. الرأس في وسط مربع النهاية. */
export function arrowPoints(from: string, to: string): string {
  const start = squarePosition(from);
  const end = squarePosition(to);
  const dx = end.file - start.file;
  const dy = end.row - start.row;
  const length = Math.hypot(dx, dy);
  if (length === 0) throw new Error(`سهم بدون مسافة: ${from}`);

  const ux = dx / length;
  const uy = dy / length;
  const at = (along: number, side: number): string => {
    const x = start.file + 0.5 + ux * along - uy * side;
    const y = start.row + 0.5 + uy * along + ux * side;
    return `${x.toFixed(3)},${y.toFixed(3)}`;
  };
  const neck = length - HEAD_LENGTH;
  return [
    at(TAIL_GAP, SHAFT_HALF),
    at(neck, SHAFT_HALF),
    at(neck, HEAD_HALF),
    at(length, 0),
    at(neck, -HEAD_HALF),
    at(neck, -SHAFT_HALF),
    at(TAIL_GAP, -SHAFT_HALF),
  ].join(' ');
}

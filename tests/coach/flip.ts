/** الموقف نفسه واللونان معكوسان، ونقلاته. به يُختبر كل بند باللونين. */
export function flip(fen: string): string {
  const [board = '', turn, castling = '', passant = '', ...rest] = fen.split(' ');
  const swap = (text: string) =>
    text.replace(/[a-z]/gi, (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()));
  const rows = board.split('/').reverse().map(swap).join('/');
  const square = passant.replace(/[36]/, (n) => (n === '3' ? '6' : '3'));
  return [rows, turn === 'w' ? 'b' : 'w', swap(castling), square, ...rest].join(' ');
}
export const flipMove = (uci: string): string => uci.replace(/\d/g, (n) => String(9 - Number(n)));

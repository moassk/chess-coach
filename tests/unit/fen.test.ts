import { describe, expect, it } from 'vitest';
import { parseFen, squarePosition } from '../../src/engine/fen';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const at = (fen: string, name: string) => parseFen(fen).find((square) => square.name === name);

describe('قراءة FEN', () => {
  it('64 مربعًا تبدأ من a8 وتنتهي عند h1', () => {
    const squares = parseFen(START);
    expect(squares).toHaveLength(64);
    expect(squares[0]?.name).toBe('a8');
    expect(squares[63]?.name).toBe('h1');
  });

  it('a1 وh8 داكنان، وh1 وa8 فاتحان', () => {
    expect(at(START, 'a1')?.dark).toBe(true);
    expect(at(START, 'h8')?.dark).toBe(true);
    expect(at(START, 'h1')?.dark).toBe(false);
    expect(at(START, 'a8')?.dark).toBe(false);
  });

  it('الوزير الأبيض على d1 والملك الأسود على e8', () => {
    expect(at(START, 'd1')?.piece).toEqual({ kind: 'q', white: true });
    expect(at(START, 'e8')?.piece).toEqual({ kind: 'k', white: false });
    expect(at(START, 'e4')?.piece).toBeNull();
  });

  it('يرفض FEN والمربعات الغلط', () => {
    expect(() => parseFen('8/8/8')).toThrow();
    expect(() => parseFen('9/8/8/8/8/8/8/8')).toThrow();
    expect(() => squarePosition('i9')).toThrow();
    expect(squarePosition('a1')).toEqual({ file: 0, row: 7 });
  });
});

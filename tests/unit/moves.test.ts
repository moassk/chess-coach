import { describe, expect, it } from 'vitest';
import { describeMove, uciSquares } from '../../src/coach/moves';
import { sampleGame } from '../../src/data/sampleGame';

describe('وصف النقلة بالعربي', () => {
  it.each([
    ['h4', 'البيدق إلى h4'],
    ['Nd5', 'الحصان إلى d5'],
    ['exd5', 'البيدق إلى d5'],
    ['Nbd2', 'الحصان إلى d2'],
    ['Rxf3+', 'القلعة إلى f3'],
    ['Re8#', 'القلعة إلى e8'],
    ['Bxe6', 'الفيل إلى e6'],
    ['Qxe3', 'الوزير إلى e3'],
    ['Kg2', 'الملك إلى g2'],
    ['e8=Q+', 'البيدق إلى e8'],
    ['O-O', 'تبييت قصير'],
    ['O-O-O+', 'تبييت طويل'],
  ])('%s', (san, text) => {
    expect(describeMove(san)).toBe(text);
  });

  it('المربع في الوصف هو مربع النقلة الفعلي في كل المباراة', () => {
    for (const move of sampleGame.moves) {
      for (const [san, uci] of [
        [move.san, move.uci],
        [move.bestSan, move.bestUci],
      ] as const) {
        if (san.startsWith('O-O')) continue;
        expect(describeMove(san)).toContain(uciSquares(uci)[1]);
      }
    }
  });
});

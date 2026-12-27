import { describe, expect, it } from 'vitest';
import source from '../../design/sample-game.json';
import { moveAccuracy, summarizeSide, weakestPhase } from '../../src/coach/summary';
import { sampleGame } from '../../src/data/sampleGame';

describe('أرقام نهاية المباراة', () => {
  it('تطابق expected للأبيض والأسود', () => {
    expect(summarizeSide(sampleGame.moves, 'w')).toEqual(source.expected.white);
    expect(summarizeSide(sampleGame.moves, 'b')).toEqual(source.expected.black);
  });

  it('أضعف مرحلة هي الوسط', () => {
    expect(weakestPhase(summarizeSide(sampleGame.moves, 'w'))).toBe('middle');
  });

  it('دقة النقلة بين 0 و100 وتنزل مع الخسارة', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 3);
    expect(moveAccuracy(0)).toBeLessThanOrEqual(100);
    expect(moveAccuracy(10)).toBeCloseTo(63.58, 1);
    expect(moveAccuracy(100)).toBe(0);
  });

  it('مباراة قصيرة ما عندها وسط ولا نهاية', () => {
    const short = sampleGame.moves.filter((move) => move.n <= 5);
    // بالحساب اليدوي: (100 + 100 + 92.64 + 100 + 97.78) / 5 = 98.08
    expect(summarizeSide(short, 'w').phases).toEqual({ opening: 98, middle: null, end: null });
  });
});

import { describe, expect, it } from 'vitest';
import { arrowPoints } from '../../src/ui/board/arrow';

describe('السهم على الرقعة', () => {
  it('رأسه في وسط مربع النهاية', () => {
    expect(arrowPoints('h2', 'h4').split(' ')[3]).toBe('7.500,4.500');
    expect(arrowPoints('e3', 'd5').split(' ')[3]).toBe('3.500,3.500');
  });

  it('يرفض سهمًا بدون مسافة', () => {
    expect(() => arrowPoints('e4', 'e4')).toThrow();
  });
});

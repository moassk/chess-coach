import { describe, expect, it } from 'vitest';
import { MoveClock } from '../../src/engine/moveClock';

/** ساعة يدوية. */
function manual() {
  let time = 1000;
  const clock = new MoveClock(() => time);
  return { clock, pass: (ms: number) => void (time += ms) };
}

describe('زمن كل نقلة', () => {
  it('من بداية الدور إلى النقلة، ووقت الخصم لا يُحسب', () => {
    const { clock, pass } = manual();
    clock.turn(0);
    pass(3200);
    clock.turn(null);
    expect(clock.spent(0)).toBe(3200);
    pass(900);
    clock.turn(2);
    pass(1500.4);
    clock.turn(null);
    expect(clock.spent(2)).toBe(1500);
    expect(clock.spent(0)).toBe(3200);
  });

  it('وقت إخفاء الصفحة لا يُحسب، ولو اختفت وظهرت مرات', () => {
    const { clock, pass } = manual();
    clock.turn(0);
    pass(1000);
    clock.hidden(true);
    pass(60_000);
    clock.hidden(true);
    pass(5000);
    clock.hidden(false);
    pass(500);
    clock.hidden(true);
    pass(700);
    clock.hidden(false);
    pass(250);
    clock.turn(null);
    expect(clock.spent(0)).toBe(1750);
  });

  it('بدأ الدور والصفحة مخفية: من ظهورها', () => {
    const { clock, pass } = manual();
    clock.hidden(true);
    clock.turn(4);
    pass(10_000);
    clock.hidden(false);
    pass(300);
    expect(clock.spent(4)).toBe(300);
  });

  it('نقلة رجعت: يكمل زمن الموقف نفسه', () => {
    const { clock, pass } = manual();
    clock.turn(6);
    pass(2000);
    clock.turn(null);
    pass(800);
    clock.turn(6);
    pass(1000);
    clock.turn(null);
    expect(clock.spent(6)).toBe(3000);
  });

  it('موقف ما كان الدور لي فيه: null', () => {
    const { clock } = manual();
    expect(clock.spent(3)).toBeNull();
  });
});

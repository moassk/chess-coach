import { describe, expect, it } from 'vitest';
import { gameAccuracy, isOpen, moveAccuracy, phaseAccuracy } from '../../src/coach/accuracy';
import { classifyGame } from '../../src/coach/classify';
import type { AnalyzedMove, Side } from '../../src/coach/moves';
import { PHASES } from '../../src/coach/summary';
import { winChance } from '../../src/coach/winChance';
import { DRAWN, linesOf, WON } from '../games';

it('دقة النقلة بين 0 و100 وتنزل مع الخسارة', () => {
  expect(moveAccuracy(0)).toBeCloseTo(100, 3);
  expect(moveAccuracy(0)).toBeLessThanOrEqual(100);
  expect(moveAccuracy(10)).toBeCloseTo(63.58, 1);
  expect(moveAccuracy(100)).toBe(0);
});

/** نقلات من تقييمات الأبيض، كاختبارات Lichess: قبل أول نقلة 15، ولا «أفضل نقلة». */
function movesFrom(cps: readonly number[], first: Side = 'w'): AnalyzedMove[] {
  const white = [15, ...cps].map((cp) => winChance({ cp }));
  return cps.map((_, i) => {
    const side: Side = (i % 2 === 0) === (first === 'w') ? 'w' : 'b';
    const chance = (at: number) => (side === 'w' ? (white[at] as number) : 100 - (white[at] as number));
    const [chanceBefore, chanceAfter] = [chance(i), chance(i + 1)];
    const loss = Math.max(0, chanceBefore - chanceAfter);
    return { n: Math.floor(i / 2) + 1, side, loss, chanceBefore, chanceAfter } as AnalyzedMove;
  });
}
const repeat = (count: number, cps: number[]) => Array.from({ length: count }, () => cps).flat();

/**
 * الأرقام من tools/lichess_accuracy.py، وهو مكتوب من كود Lichess مباشرة لا من كودنا.
 * والمدى الثاني من اختبارات Lichess نفسها (AccuracyPercentTest.scala)، ونطرح منه نقطة «عدم الدقة» التي لا نضيفها.
 */
describe('دقة المباراة بطريقة Lichess', () => {
  it.each<[string, AnalyzedMove[], white: number, black: number, theirs: [number, number, number]]>([
    ['الأبيض يخطئ في أول نقلة', movesFrom([-900, -900]), 9.6641, 100, [10, 100, 5]],
    ['الاثنان يخطئان', movesFrom([-900, 0]), 9.6641, 10.459, [10, 10, 5]],
    [
      '20 نقلة ممتازة ثم خطأ كبير',
      movesFrom([...repeat(20, [15]), -900]),
      45.1469,
      100,
      [50, 100, 5],
    ],
    ['5 نقلات متوسطة', movesFrom(repeat(5, [-50, 15])), 76.383, 76.383, [76, 76, 8]],
    ['50 نقلة متوسطة', movesFrom(repeat(50, [-50, 15])), 76.383, 76.383, [76, 76, 8]],
    ['50 نقلة ضعيفة', movesFrom(repeat(50, [-135, 15])), 54.0007, 54.0007, [54, 54, 8]],
    ['50 نقلة سيئة', movesFrom(repeat(50, [-435, 15])), 19.6946, 19.6946, [20, 20, 8]],
    ['الأسود يبدأ ويخطئ', movesFrom([900, 900], 'b'), 100, 11.3031, [100, 10, 5]],
  ])('%s', (_, moves, white, black, [theirWhite, theirBlack, range]) => {
    expect(gameAccuracy(moves, 'w')).toBeCloseTo(white, 2);
    expect(gameAccuracy(moves, 'b')).toBeCloseTo(black, 2);
    expect(Math.abs(white - theirWhite)).toBeLessThanOrEqual(range);
    expect(Math.abs(black - theirBlack)).toBeLessThanOrEqual(range);
  });

  it('مباراة 39 نقلة بتحليلها الحقيقي: المباراة والمراحل', () => {
    const moves = classifyGame(WON.moves, linesOf(WON));
    expect(gameAccuracy(moves, 'w')).toBeCloseTo(75.893, 2);
    expect(gameAccuracy(moves, 'b')).toBeCloseTo(67.7849, 2);
    const phases = Object.values(PHASES).map(({ from, to }) => {
      const part = moves.filter(({ n }) => n >= from && n <= to);
      return [phaseAccuracy(part, 'w'), phaseAccuracy(part, 'b')];
    });
    expect(phases[0]?.[0]).toBeCloseTo(84.4412, 2);
    expect(phases[0]?.[1]).toBeCloseTo(84.3767, 2);
    expect(phases[1]?.[0]).toBeCloseTo(64.8972, 2);
    expect(phases[1]?.[1]).toBeCloseTo(46.8207, 2);
    // الأبيض كاسب بأكثر من 97% في النهاية كلها، والأسود تحت 10%، فنسبتاها لا تعنيان شيئًا
    expect(phases[2]?.[0]).toBeNull();
    expect(phases[2]?.[1]).toBeNull();
  });

  it('مباراة 10 نقلات كلها أخطاء', () => {
    const moves = classifyGame(DRAWN.moves, linesOf(DRAWN));
    expect(gameAccuracy(moves, 'w')).toBeCloseTo(5.6523, 2);
    expect(gameAccuracy(moves, 'b')).toBeCloseTo(5.3272, 2);
    expect(phaseAccuracy(moves.slice(0, 18), 'w')).toBeCloseTo(5.4276, 2);
    expect(phaseAccuracy(moves.slice(0, 18), 'b')).toBeCloseTo(4.4596, 2);
  });

  it('بدون نقلات لهذا اللون لا نسبة', () => {
    expect(gameAccuracy([], 'w')).toBeNull();
    expect(gameAccuracy(movesFrom([15]), 'b')).toBeNull();
    expect(gameAccuracy(movesFrom([15]), 'w')).toBeCloseTo(100, 2);
  });
});

describe('المراحل', () => {
  it('أقل من 3 نقلات محسوبة: لا نسبة', () => {
    expect(phaseAccuracy(movesFrom([15, 15, 15, 15]), 'w')).toBeNull();
    expect(phaseAccuracy(movesFrom([15, 15, 15, 15, 15]), 'w')).toBeCloseTo(100, 2);
    expect(phaseAccuracy(movesFrom([15, 15, 15, 15, 15]), 'b')).toBeNull();
  });

  it('من يُكش مات وهو خسران لا يأخذ 100% في النهاية', () => {
    // الأسود خسران تمامًا، وكل نقلاته خسارتها صفر
    const lost = movesFrom(repeat(12, [2000]));
    expect(gameAccuracy(lost, 'b')).toBeCloseTo(100, 2);
    expect(phaseAccuracy(lost, 'b')).toBeNull();
  });

  it('حدّا 10% و97%: على الحد تُحسب، وخارجه لا', () => {
    const at = (chanceBefore: number, loss = 0) =>
      ({ side: 'w', loss, chanceBefore, chanceAfter: chanceBefore - loss }) as AnalyzedMove;
    expect(phaseAccuracy([at(10), at(97), at(50)], 'w')).not.toBeNull();
    expect(phaseAccuracy([at(9.99), at(97), at(50)], 'w')).toBeNull();
    expect(phaseAccuracy([at(10), at(97.01), at(50)], 'w')).toBeNull();
    // «مستوى الأداء» وتعليق المدرب بحدّهما القديم
    expect([2.99, 3, 9.99, 97, 97.01].map(isOpen)).toEqual([false, true, true, true, false]);
    // نقلة خارج الحد لا تغيّر النسبة، حتى لو كانت خطأ
    const kept = [at(50, 5), at(50, 5), at(50, 5)];
    const value = phaseAccuracy(kept, 'w') as number;
    expect(phaseAccuracy([...kept, at(97.5, 40)], 'w')).toBeCloseTo(value, 0);
  });
});

import { describe, expect, it } from 'vitest';
import source from '../../design/sample-game.json';
import { gameAccuracy, phaseAccuracy } from '../../src/coach/accuracy';
import { classifyGame } from '../../src/coach/classify';
import { countLabels, PHASES, summarizeSide, weakestPhase } from '../../src/coach/summary';
import { sampleGame, sampleReview } from '../../src/data/sampleGame';
import { linesOf, WON } from '../games';

const moves = classifyGame(WON.moves, linesOf(WON));

describe('أرقام نهاية المباراة', () => {
  it('عدد التصنيفات يطابق expected في مباراة المثال، والشاشة تعرض أرقام الملف', () => {
    const of = (side: 'w' | 'b') => countLabels(sampleGame.moves.filter((move) => move.side === side));
    expect(of('w')).toEqual(source.expected.white.counts);
    expect(of('b')).toEqual(source.expected.black.counts);
    // «مستوى الأداء» ليس في ملف المثال
    expect(sampleReview.summary).toEqual({
      w: { ...source.expected.white, performance: null },
      b: { ...source.expected.black, performance: null },
    });
  });

  it('الملخص يقرّب أرقام accuracy.ts، ويعدّ نقلات اللون وحده', () => {
    const summary = summarizeSide(moves, 'w');
    expect(summary.accuracy).toBe(Math.round(gameAccuracy(moves, 'w') as number));
    const middle = moves.filter(({ n }) => n >= PHASES.middle.from && n <= PHASES.middle.to);
    expect(summary.phases.middle).toBe(Math.round(phaseAccuracy(middle, 'w') as number));
    expect(Object.values(summary.counts).reduce((sum, count) => sum + count, 0)).toBe(39);
  });

  it('أضعف مرحلة هي الوسط، والمرحلة بلا نسبة لا تُختار', () => {
    const summary = summarizeSide(moves, 'w');
    expect(summary.phases.end).toBeNull();
    expect(weakestPhase(summary)).toBe('middle');
    const none = { opening: null, middle: null, end: null };
    expect(weakestPhase({ ...summary, phases: none })).toBeNull();
  });

  it('مباراة قصيرة ما عندها وسط ولا نهاية', () => {
    const short = moves.filter((move) => move.n <= 5);
    expect(summarizeSide(short, 'w').phases).toMatchObject({ middle: null, end: null });
    expect(summarizeSide(short, 'w').phases.opening).toBeGreaterThan(90);
  });
});

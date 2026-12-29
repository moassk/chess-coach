import { describe, expect, it } from 'vitest';
import { startingPoints } from '../../src/coach/rating';
import { playerRating, startingTest } from '../../src/data/playerRating';
import type { GameRecord } from '../../src/data/records';
import { manyGames } from '../games';
import { measured, placement } from '../placement';

const day = (number: number) => `2026-12-${String(number).padStart(2, '0')}T10:00:00.000Z`;
const rated = (number: number, change: Partial<GameRecord> = {}): GameRecord => ({
  ...(manyGames(1)[0] as GameRecord),
  id: `r${number}`,
  mode: 'rated',
  startedAt: day(number),
  ...change,
});
const pointsOf = (...input: Parameters<typeof playerRating>) => playerRating(...input).points;

describe('من أين تبدأ نقاطك', () => {
  const test = measured('t', day(3), 1000);

  it('بلا اختبار 700، وبعد الاختبار رقمه واختيارك معًا', () => {
    expect(pointsOf([], [])).toBe(700);
    expect(pointsOf([], [test])).toBe(startingPoints(900, test.result));
    expect(pointsOf([], [measured('t', day(3), 1700)])).toBe(1100);
  });

  it('اختبار ناقص: من الرقم الذي اخترته، ويبقى كذلك إذا لعبت مصنفة قبل أن تكمله', () => {
    const open = placement({ chosen: 1200, startedAt: day(2) });
    expect(pointsOf([], [open])).toBe(1200);
    const played = [rated(4, { strength: 1200, outcome: { winner: null, reason: 'stalemate' } })];
    expect(pointsOf(played, [open])).toBe(1200);
    const finished = { ...open, result: { finishedAt: day(5), level: 700, margin: 100 } };
    expect(pointsOf(played, [finished])).toBe(1200);
  });

  it('إعادة الاختبار لا تغيّر النقاط، قبل المصنفات أو بعدها', () => {
    const again = measured('u', day(6), 1500, 1500);
    expect(pointsOf([], [test, again])).toBe(pointsOf([], [test]));
    expect(pointsOf([], [again, test])).toBe(pointsOf([], [test]));
    const games = [rated(5)];
    expect(pointsOf(games, [test, again])).toBe(pointsOf(games, [test]));
    expect(startingTest(games, [again, test])?.id).toBe('t');
  });

  it('أول اختبار بعد مصنفات: يقارنك فقط، والناقص بعدها لا يغيّر البداية', () => {
    const games = [rated(1), rated(2)];
    expect(pointsOf(games, [test])).toBe(pointsOf(games, []));
    expect(startingTest(games, [test])).toBeNull();
    const open = placement({ chosen: 1500, startedAt: day(3) });
    expect(pointsOf(games, [open])).toBe(pointsOf(games, []));
  });

  it('بعد الاختبار المباراة تحرّك أقل من بدونه، لأننا نعرفك أكثر', () => {
    const level = measured('t', day(1), 700, 700);
    const lost = [rated(2, { strength: 700, outcome: { winner: 'b', reason: 'resignation' }, playerColor: 'w' })];
    const change = (placements: Parameters<typeof playerRating>[1]) => 700 - pointsOf(lost, placements);
    expect(change([level])).toBeGreaterThan(0);
    expect(change([level])).toBeLessThan(change([]));
  });
});

import { describe, expect, it } from 'vitest';
import { Game } from '../../src/engine/game';
import { LEVELS } from '../../src/engine/maia/levels';
import { measureSpeed, SPEED_GAME, summarizeTimes } from '../../src/engine/speed';

describe('صفحة القياس', () => {
  it('النصف و95% والأبطأ من القياسات نفسها، والعدد فوق الحدين', () => {
    const times = Array.from({ length: 20 }, (_, i) => (20 - i) * 60);
    expect(summarizeTimes(times)).toEqual({
      count: 20,
      half: 600,
      most: 1140,
      slowest: 1200,
      total: 12600,
      overHalfSecond: 12,
      overSecond: 4,
    });
    // 500 نفسها ليست فوقها
    expect(summarizeTimes([500, 1000])).toMatchObject({ overHalfSecond: 1, overSecond: 0 });
  });

  it('كل مواقف المباراة بالترتيب، ثم Maia قبل التحليل على الموقف نفسه والدور للأسود', async () => {
    expect(new Game(SPEED_GAME).position.outcome).toEqual({ winner: 'w', reason: 'checkmate' });
    const calls: string[] = [];
    const progress: number[] = [];
    const report = await measureSpeed(
      {
        analyze: async (moves) => {
          calls.push(new Game(moves).position.fen);
          return [];
        },
      },
      {
        evaluate: async ({ fen }) => {
          calls.push(`maia ${fen}`);
          return { moves: [], value: { loss: 0, draw: 1, win: 0 }, milliseconds: 0 };
        },
      },
      (done, total) => progress.push(done, total),
    );
    expect(report.analysis.count).toBe(SPEED_GAME.length + 1);
    expect(report.withReply.count).toBe(20);
    expect(new Set(calls.slice(0, report.analysis.count)).size).toBe(report.analysis.count);
    const pairs = calls.slice(report.analysis.count, report.analysis.count + 40);
    for (let i = 0; i < pairs.length; i += 2) {
      expect(pairs[i]).toBe(`maia ${pairs[i + 1]}`);
      expect(pairs[i]).toContain(' b ');
    }
    // قياس القوة: كل نقلة 13 مرة على الموقف نفسه، والدور للأبيض
    const levels = calls.slice(report.analysis.count + 40);
    expect(report.level.count).toBe(10);
    expect(levels).toHaveLength(10 * LEVELS.length);
    for (let i = 0; i < levels.length; i += LEVELS.length) {
      expect(new Set(levels.slice(i, i + LEVELS.length)).size).toBe(1);
      expect(levels[i]).toContain(' w ');
    }
    expect(progress.slice(-2)).toEqual([SPEED_GAME.length + 30, SPEED_GAME.length + 31]);
  });
});

import { describe, expect, it } from 'vitest';
import type { MistakesOfGame } from '../../src/coach/drills/collect';
import type { GameMistake } from '../../src/coach/drills/mistakes';
import { tallyMistakes, timesInGames, trendText, unprovenText } from '../../src/coach/drills/tally';
import { newDrillsText, readyText, sessionSummary } from '../../src/coach/drills/words';
import type { ReasonKind } from '../../src/coach/explain';

const game = (i: number, ...kinds: (ReasonKind | null)[]): MistakesOfGame => ({
  id: String(i),
  startedAt: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`,
  playerColor: i % 2 ? 'b' : 'w',
  mistakes: kinds.map((kind, ply): GameMistake => ({ ply, kind, label: 'mistake', loss: 12, chanceBefore: 50, chanceAfter: 38, key: `${i}-${ply}`, fit: 'ok' })),
});

describe('أكثر أخطائك', () => {
  it('أقل من 3 مباريات محللة: لا أسباب ولا أعداد', () => {
    expect(tallyMistakes([game(1, 'hung-piece'), game(2, null)])).toEqual({ games: 2, rows: null, unproven: 0 });
  });

  it('أعلى ثلاثة بعددها وعدد مبارياتها، وما بلا سبب وحده', () => {
    const games = [
      game(1, 'ignored-threat', 'ignored-threat', 'ignored-threat', null),
      game(2, 'ignored-threat', 'missed-pawn', 'hung-piece'),
      game(3, 'hung-piece', 'hung-piece', null, 'missed-mate', 'missed-mate'),
    ];
    const tally = tallyMistakes(games);
    expect(tally.rows?.map((row) => [row.kind, timesInGames(row)])).toEqual([
      ['ignored-threat', '4 مرات في مباراتين'],
      ['hung-piece', '3 مرات في مباراتين'],
      ['missed-mate', 'مرتين في مباراة وحدة'],
    ]);
    expect(tally.unproven).toBe(2);
    expect(tally.rows?.every(({ trend }) => trend === null)).toBe(true);
  });

  it('آخر 20 مباراة وحدها، والاتجاه من 20: آخر 10 مقابل العشر قبلها', () => {
    const old = Array.from({ length: 5 }, (_, i) => game(i, 'pinned', 'pinned', 'pinned'));
    const before = Array.from({ length: 10 }, (_, i) => game(5 + i, ...(i < 5 ? (['hung-piece'] as const) : [])));
    const now = Array.from({ length: 10 }, (_, i) => game(15 + i, ...(i < 2 ? (['hung-piece'] as const) : [])));
    const { games, rows } = tallyMistakes([...old, ...before, ...now]);
    expect(games).toBe(20);
    expect(rows).toEqual([{ kind: 'hung-piece', times: 7, games: 7, trend: { now: 2, before: 5 } }]);
    expect(tallyMistakes([...before, ...now].slice(1)).rows?.[0]?.trend).toBeNull();
  });

  it('النصوص بالعدد الصحيح', () => {
    expect(trendText({ now: 2, before: 5 })).toBe('أقل: آخر 10 مباريات 2، وقبلها 5');
    expect(trendText({ now: 5, before: 2 })).toMatch(/^أكثر: آخر 10 مباريات 5/);
    expect(trendText({ now: 3, before: 3 })).toMatch(/^مثل قبل/);
    expect(unprovenText(0)).toBeNull();
    expect(unprovenText(4)).toBe('ومعها 4 أخطاء ما ثبت لها سبب واحد.');
    expect([1, 2, 3, 12].map(readyText)).toEqual(['تمرين جاهز', 'تمرينين جاهزين', '3 تمارين جاهزة', '12 تمرين جاهز']);
    expect([0, 1, 2, 5, 11].map(newDrillsText)).toEqual([
      null,
      'صار عندك تمرين جديد من هذي المباراة',
      'صار عندك تمرينين جديدين من هذي المباراة',
      'صار عندك 5 تمارين جديدة من هذي المباراة',
      'صار عندك 11 تمرين جديد من هذي المباراة',
    ]);
    expect(sessionSummary(5, 5)).toBe('كلها صح من أول مرة: 5 تمارين. زين عليك.');
    expect(sessionSummary(3, 5)).toBe('صح من أول مرة: 3 من 5. واثنين يرجعون لك بكرة.');
    expect(sessionSummary(4, 5)).toBe('صح من أول مرة: 4 من 5. وواحد يرجع لك بكرة.');
    expect(sessionSummary(1, 5)).toBe('صح من أول مرة: 1 من 5. و4 يرجعون لك بكرة.');
    expect(sessionSummary(0, 2)).toBe('خلصت تمرينين، وترجع لك بكرة.');
  });
});

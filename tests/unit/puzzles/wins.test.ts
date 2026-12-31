import { describe, expect, it, vi } from 'vitest';
import type { GameMistake } from '../../../src/coach/drills/mistakes';
import { addDays } from '../../../src/coach/drills/schedule';
import { collectWins } from '../../../src/coach/wins/collect';
import { nextWinDay, readyWins, winRecord } from '../../../src/coach/wins/schedule';
import { introText } from '../../../src/coach/wins/words';
import type { PracticeRecord } from '../../../src/data/records';
import type { Outcome } from '../../../src/engine/game';
import { Game } from '../../../src/engine/game';
import type { PositionLines } from '../../../src/engine/stockfish/lines';
import { WinStore, type WinOptions } from '../../../src/ui/screens/puzzles/winStore';

const TODAY = '2026-12-31';
const NOW = new Date(2026, 11, 31, 12);
/** المواقف الثلاثة التي أعطاها المستخدم للاختبار. */
export const USER_FENS = [
  'r3k2r/1pQ4p/p1np1p2/2bN4/4P3/8/PPP2PPP/R3K2R w KQ - 1 16',
  '8/3R1kp1/8/8/4KPb1/r7/8/8 b - - 1 52',
  '2kr1b1r/ppp1p1pp/4P3/8/4n1b1/3PKn2/PP4PP/RNB4R b - - 1 14',
] as const;

const mistake = (ply: number, chanceBefore: number, chanceAfter: number): GameMistake => ({
  ply, chanceBefore, chanceAfter, label: 'blunder', kind: null, loss: chanceBefore - chanceAfter, key: `k${ply}`, fit: 'unclear',
});
const game = (id: string, outcome: Outcome | null, mistakes: GameMistake[], playerColor: 'w' | 'b' = 'w') => ({
  id, outcome, playerColor, startedAt: `2026-12-${id}T10:00:00.000Z`, mistakes,
});
const collect = (games: ReturnType<typeof game>[]) => collectWins(games, games).map(({ gameId, ply }) => [gameId, ply]);
const DRAW: Outcome = { winner: null, reason: 'stalemate' };
const LOST: Outcome = { winner: 'b', reason: 'checkmate' };

describe('المواقف', () => {
  it('85% أو أكثر ثم أقل من 70%، والحدود نفسها', () => {
    expect(collect([game('01', DRAW, [mistake(4, 85, 69.9)])])).toEqual([['01', 4]]);
    expect(collect([game('01', DRAW, [mistake(4, 84.9, 10), mistake(6, 95, 70)])])).toEqual([]);
  });
  it('لم أفز بها، باللونين، ومن كل مباراة الأكبر خسارة، والأحدث أولًا', () => {
    const games = [
      game('01', LOST, [mistake(4, 90, 60), mistake(8, 95, 20), mistake(12, 86, 40)]),
      game('02', LOST, [mistake(4, 90, 60)], 'b'),
      game('03', { winner: 'w', reason: 'resignation' }, [mistake(5, 90, 60)], 'b'),
      game('04', null, [mistake(5, 90, 60)]),
    ];
    expect(collect(games)).toEqual([['03', 5], ['01', 8]]);
  });
  it('مباراة لم تُحلل ليست منها', () => {
    expect(collectWins([game('01', DRAW, [])], [])).toEqual([]);
  });
});

describe('الموعد', () => {
  const record = (base: PracticeRecord | undefined, won: boolean, day = TODAY) => winRecord('g', base, { won, clean: won }, NOW, day);
  it('فزت: 7 ثم 21 ثم لا يرجع. غيره: بكرة ومن جديد', () => {
    const first = record(undefined, true);
    expect(first).toMatchObject({ key: 'win:g', kind: 'win', due: addDays(TODAY, 7), level: null });
    const second = record(first, true, addDays(TODAY, 7));
    expect(second.due).toBe(addDays(TODAY, 28));
    expect(record(second, true, addDays(TODAY, 28)).due).toBeNull();
    const lost = record(second, false);
    expect(lost.due).toBe(addDays(TODAY, 1));
    expect(record(lost, true, addDays(TODAY, 1)).due).toBe(addDays(TODAY, 8));
    // قبل موعده: يبقى موعده
    expect(record(first, true).due).toBe(first.due);
    expect(record(lost, true).due).toBe(lost.due);
  });
  it('ما حان وقته أولًا، ثم الجديد', () => {
    const wins = ['a', 'b', 'c'].map((gameId) => ({ gameId, ply: 1, loss: 30 }));
    const at = (gameId: string, due: string) => [`win:${gameId}`, { ...record(undefined, true), key: `win:${gameId}`, due }] as const;
    const records = new Map([at('b', addDays(TODAY, 2)), at('c', TODAY)]);
    expect(readyWins(wins, records, TODAY).map(({ gameId }) => gameId)).toEqual(['c', 'a']);
    expect(nextWinDay(wins, records)).toBe(TODAY);
  });
});

it('كم أنا متقدم وبماذا، من الموقف نفسه', () => {
  expect(introText(USER_FENS[0], 'w')).toBe('عندك وزير وبيدقين مقابل فيل. بدّل القطع، وانتبه لكل كش عليك.');
  expect(introText(USER_FENS[1], 'b')).toBe('عندك فيل زيادة. بدّل القطع، وانتبه من الجمود.');
  expect(introText(USER_FENS[2], 'b')).toBe('عندك فيل وحصان زيادة. بدّل القطع، وانتبه لكل كش عليك.');
  expect(introText('4k3/8/8/8/8/8/R7/4K3 w - - 0 1', 'w')).toBe('عندك قلعة زيادة. انتبه من الجمود.');
  expect(introText('4k2r/8/8/8/8/8/R7/4K3 w - - 0 1', 'w')).toBe('موقفك أقوى بكثير، مع إنك مو متقدم بالقطع. انتبه من الجمود.');
});

/** خصم ومحرك مكتوبان. score لصاحب الدور في كل موقف. */
function setup(options: Partial<WinOptions> & { replies?: string[]; scores?: Record<string, number>; deep?: number | null }) {
  const { replies = [], scores = {}, deep, ...given } = options;
  const results: unknown[] = [];
  const asked: string[] = [];
  const startFen = given.startFen ?? '';
  const store = new WinStore({
    moves: [],
    player: 'w',
    coachId: 'abu-saleh',
    strength: 900,
    playerPoints: 742,
    opponent: {
      prepare: async () => undefined,
      choose: async (request) => {
        asked.push(JSON.stringify([request.strength, request.playerPoints]));
        const reply = replies.shift();
        if (!reply) throw new Error('لا رد');
        return reply;
      },
    },
    probe: async (fen, limit): Promise<PositionLines | null> => {
      const { legal, turn } = new Game([], fen).position;
      const mine = scores[fen.split(' ')[0] ?? ''] ?? 900;
      const cp = limit && deep !== undefined && deep !== null ? deep : mine;
      return [{ score: { cp: turn === (given.player ?? 'w') ? cp : -cp }, pv: [legal[0]?.uci ?? ''] }];
    },
    onResult: (result) => results.push(result),
    ...given,
  });
  const board = (moves: string[]) => new Game([...(given.moves ?? []), ...moves], startFen || undefined).position.fen.split(' ')[0] ?? '';
  return { store, results, asked, board };
}
const until = (store: WinStore, ...phases: string[]) => vi.waitFor(() => expect(phases).toContain(store.view.phase), { timeout: 4000 });

describe('اللعب', () => {
  const START = '7k/5Q2/5K2/8/8/8/8/8 w - - 0 1';

  it('كش مات: فزت، بلا إعادة، والخصم لم يُسأل', async () => {
    const { store, results, asked } = setup({ startFen: START });
    store.start();
    store.play('f7g7');
    await until(store, 'won');
    expect(results).toEqual([{ won: true, clean: true }]);
    expect(asked).toEqual([]);
  });

  it('جمود: ضاع الفوز بسببه، و«أعد من هنا» ترجع قبلها، ثم فوز بإعادة', async () => {
    const { store, results } = setup({ startFen: START, scores: { '7k/6Q1/8/8/8/8/8/8': 0 } });
    store.start();
    const { fen } = store.view.position;
    store.play('f6g6');
    await until(store, 'lost');
    expect(store.view.loss?.text).toContain('جمود');
    expect(results).toEqual([{ won: false, clean: false }]);
    store.retry();
    expect(store.view).toMatchObject({ phase: 'mine', retriesLeft: 2, loss: null });
    expect(store.view.position.fen).toBe(fen);
    store.play('f7g7');
    await until(store, 'won');
    expect(results).toEqual([{ won: false, clean: false }, { won: true, clean: false }]);
  });

  it('ثلاث إعادات، والضياع الرابع يوري الخط ولا يعيد', async () => {
    const { store, results } = setup({ startFen: START });
    store.start();
    for (let left = 3; left > 0; left -= 1) {
      store.play('f6g6');
      await until(store, 'lost');
      expect(store.view.retriesLeft).toBe(left);
      store.retry();
    }
    store.play('f6g6');
    await until(store, 'answer');
    expect(store.view.loss?.best?.text).toMatch(/^(الأفضل|أقوى)/);
    expect(store.view.loss?.best?.steps.length).toBeGreaterThan(0);
    store.retry();
    expect(store.view.phase).toBe('answer');
    // السجل مرة واحدة: بكرة
    expect(results).toEqual([{ won: false, clean: false }]);
  });

  const ENDING = '8/8/4k3/8/8/8/4K3/R7 w - - 0 1';
  it('60% حد الضياع، والعمق الأكبر يؤكد قبل أن يقول', async () => {
    const low = (deep: number | null) => {
      const made = setup({ startFen: ENDING, replies: ['e6e5'], deep, scores: {} });
      const after = made.board(['a1a2']);
      return setup({ startFen: ENDING, replies: ['e6e5'], deep, scores: { [after]: 60 } });
    };
    const confirmed = low(60);
    confirmed.store.start();
    confirmed.store.play('a1a2');
    await until(confirmed.store, 'lost');
    expect(confirmed.store.view.loss).toMatchObject({ ply: 0, uci: 'a1a2' });
    // الأعمق يراه فوزًا: يكمل
    const denied = low(700);
    denied.store.start();
    denied.store.play('a1a2');
    await until(denied.store, 'mine');
    expect(denied.store.view.position.sans).toEqual(['Ra2', 'Ke5']);
    expect(denied.results).toEqual([]);
    expect(denied.asked).toEqual(['[900,742]']);
  });

  it('نزلت على نقلتين: اللوم على الأكبر، والإعادة قبلها', async () => {
    const made = setup({ startFen: ENDING });
    const [one, his, two] = ['a1a2', 'e6e5', 'a2a3'] as const;
    // 96% ثم 66%، ثم 65% ثم 58%
    const scores = { [made.board([one])]: 180, [made.board([one, his])]: 170, [made.board([one, his, two])]: 90 };
    const { store } = setup({ startFen: ENDING, replies: [his], scores });
    store.start();
    store.play(one);
    await until(store, 'mine');
    store.play(two);
    await until(store, 'lost');
    expect(store.view.loss).toMatchObject({ ply: 0, uci: one });
    store.retry();
    expect(store.view.position.fen).toBe(ENDING);
  });

  it('المحرك لا يجيب: يكمل بلا حكم. والخصم يفشل ثم يُعاد', async () => {
    const replies: string[] = [];
    const { store } = setup({ startFen: ENDING, replies, probe: async () => null });
    store.start();
    store.play('a1a2');
    await until(store, 'failed');
    replies.push('e6e5');
    store.again();
    await until(store, 'mine');
    expect(store.view.position.sans).toHaveLength(2);
  });

  it('الخروج في النص: لا نتيجة ولا تحديث بعده', async () => {
    const { store, results } = setup({ startFen: ENDING, replies: ['e6e5'] });
    const seen = vi.fn();
    store.start();
    store.play('a1a2');
    store.subscribe(seen);
    store.close();
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(seen).not.toHaveBeenCalled();
    expect(results).toEqual([]);
  });
});

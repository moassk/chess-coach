import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALARM_LIMIT, Alarms, type Alarm } from '../../../src/coach/alarms';
import { deepMateThreat, keepsMate, shortMate } from '../../../src/coach/mates';
import { SHOW_STEP_MS, type TrainingAlert, type TrainingLog } from '../../../src/coach/trainer';
import { Scene } from '../../../src/engine/scene';
import type { PositionLines } from '../../../src/engine/stockfish/lines';
import type { UciEngine } from '../../../src/engine/stockfish/uci';
import { flip, flipMove } from '../../coach/flip';
import { DEEP_THREATS, MATE_OR_STALEMATE, MISSED, STALEMATE_BLACK } from '../../coach/mateScripts';
import { asMaps, training, type Setup } from '../../coach/training';
import { loadStockfish } from '../../engine/stockfish';
import { USER_C } from '../../games';

const LAHZA = 'لحظة، عندك أقوى بكثير. شوف كل كش عندك.';
const both = <T extends { fen: string; uci: string }>(one: T): T[] => [
  one,
  { ...one, fen: flip(one.fen), uci: flipMove(one.uci) },
];

describe('مواقف المستخدم الأربعة، بالمحرك الحقيقي وباللونين', () => {
  let engine: UciEngine;
  beforeAll(async () => {
    engine = await loadStockfish();
  }, 60_000);
  const judge = async (fen: string, uci: string, alarms = new Alarms()) =>
    alarms.judge({ n: 20, before: new Scene(fen), uci, lines: (await engine.probe(fen)) ?? [] });

  it.each(
    [
      { fen: 'r2q2k1/p5pp/2p1b3/4Q3/2P1p3/8/PPP2PPP/R1B3K1 b - - 2 23', uci: 'e6c4', mate: 'd8d1' },
      { fen: '3B4/pp6/8/8/P3R3/3B4/K1Pb1Q2/7k w - - 3 38', uci: 'f2d2', mate: 'e4h4' },
      { fen: 'r1b1r3/ppp2k1p/5n2/2Q5/5K2/8/1bP1qPPP/8 b - - 2 25', uci: 'e2e4', mate: 'e2g4' },
    ].flatMap((one) => both(one).map((side, i) => ({ ...side, mate: i ? flipMove(one.mate) : one.mate }))),
  )('$fen: $uci يوقفه، و$mate لا', async ({ fen, uci, mate }) => {
    const alarm = await judge(fen, uci);
    expect(alarm).toMatchObject({ kind: 'missed-mate', found: { mate: 1, checks: true }, choose: false });
    expect(await judge(fen, mate)).toBeNull();
  });

  it.each(both({ fen: '8/8/8/8/2K5/1Q6/8/2k5 w - - 19 63', uci: 'c4c3' }))('جمود: $uci', async ({ fen, uci }) => {
    expect(await judge(fen, uci)).toMatchObject({ kind: 'stalemate' });
  });

  it('جمود وأنت خسران أو متعادل: مكسب لك، فلا يوقفك', async () => {
    // بيدق أسود على وشك الترقية، والملك الأبيض يحبس نفسه لا خصمه: الخسران هو الذي يجمّد
    const fen = '7k/5K2/8/6Q1/8/8/8/8 w - - 0 1';
    const lines: PositionLines = [{ score: { cp: -400 }, pv: ['g5h4'] }];
    const attempt = { n: 9, before: new Scene(fen), uci: 'g5g6', lines };
    expect(new Scene(fen).after('g5g6')?.isStalemate).toBe(true);
    expect(new Alarms().judge(attempt)).toBeNull();
    expect(new Alarms().judge({ ...attempt, lines: [{ score: { cp: 900 }, pv: ['g5h4'] }] })?.kind).toBe('stalemate');
  });

  it('كش مات في نقلتين: ما يبقيه بالعدد نفسه مقبول، وما يطوّله يوقفك', async () => {
    // القلعتان: Rb7 ثم Ra8#. وRa1 أيضًا تبقيه في نقلتين
    for (const flipped of [false, true]) {
      const side = (text: string) => (flipped ? (text.includes('/') ? flip(text) : flipMove(text)) : text);
      const fen = side('6k1/8/8/8/8/8/R7/1R4K1 w - - 0 1');
      const lines = (await engine.probe(fen)) ?? [];
      const before = new Scene(fen);
      expect(shortMate(before, lines)?.mate).toBe(2);
      expect(keepsMate(before, side('a2a7'), 2)).toBe(true);
      expect(keepsMate(before, side('b1b7'), 2)).toBe(true);
      expect(keepsMate(before, side('g1f2'), 2)).toBe(false);
      expect(await judge(fen, side('b1b7'))).toBeNull();
      expect(await judge(fen, side('g1f2'))).toMatchObject({ kind: 'missed-mate', found: { mate: 2 } });
    }
  });

  it('المحرك يقول كش مات والرقعة لا تثبته: لا يوقفك', () => {
    const before = new Scene('6k1/8/8/8/8/8/R7/1R4K1 w - - 0 1');
    expect(shortMate(before, [{ score: { mate: 2 }, pv: ['g1f2', 'g8f8'] }])).toBeNull();
    expect(shortMate(before, [{ score: { mate: 3 }, pv: ['a2a7'] }])).toBeNull();
  });

  it.each(DEEP_THREATS.flatMap(({ fen, starts }) => [
    { fen, starts: [...starts] as string[] },
    { fen: flip(fen), starts: starts.map(flipMove) },
  ]))('يهدد بكش مات في نقلتين: $fen', async ({ fen, starts }) => {
    const position = new Scene(fen);
    const pass = position.pass()?.fen ?? '';
    const threat = deepMateThreat(position, (await engine.probe(fen)) ?? [], await engine.probe(pass));
    expect(threat?.deep).toBe(true);
    expect(threat?.threats.map(({ uci }) => uci)).toEqual(starts);
  });

  it('لا تهديد إذا كان المات قادمًا مهما لعبت، أو عندك أنت كش مات، أو المحرك سكت', async () => {
    const { fen } = DEEP_THREATS[1];
    const position = new Scene(fen);
    const pass = await engine.probe(position.pass()?.fen ?? '');
    expect(deepMateThreat(position, [{ score: { mate: -4 }, pv: ['g3f3'] }], pass)).toBeNull();
    expect(deepMateThreat(position, [{ score: { mate: 2 }, pv: ['g3f3'] }], pass)).toBeNull();
    expect(deepMateThreat(position, [{ score: { cp: 0 }, pv: ['g3f3'] }], null)).toBeNull();
    expect(deepMateThreat(position, [{ score: { cp: 0 }, pv: ['g3f3'] }], [])).toBeNull();
  });
});

describe('حدها', () => {
  it('3 في المباراة للأنواع كلها معًا، ثم يسكت', () => {
    const alarms = new Alarms();
    expect(alarms.askMate(5)).toBe(true);
    expect(alarms.askMate(6)).toBe(true);
    const mated = new Scene('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
    const lines: PositionLines = [{ score: { mate: 1 }, pv: ['h5f7'] }];
    const attempt = { n: 7, before: mated, uci: 'b1c3', lines };
    const alarm = alarms.judge(attempt) as Alarm;
    // قرار لم يُعتمد لا يُحسب
    expect(alarms.alerts).toHaveLength(2);
    alarms.commit(alarm, attempt);
    expect(alarms.alerts).toHaveLength(ALARM_LIMIT);
    // المحاولة الثانية في الموقف نفسه من التنبيه نفسه، ولو انتهى الحد
    expect(alarms.judge({ ...attempt, uci: 'd2d3' })).toMatchObject({ choose: true });
    expect(alarms.askMate(9)).toBe(false);
    const later = new Scene('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 9');
    expect(alarms.judge({ ...attempt, n: 9, before: later })).toBeNull();
  });

  const MATED = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
  const STALEMATED = '8/8/8/8/2K5/1Q6/8/2k5 w - - 19 63';
  const sides = [
    { side: 'الأبيض', fen: STALEMATED, mated: MATED, turn: (uci: string) => uci },
    { side: 'الأسود', fen: flip(STALEMATED), mated: flip(MATED), turn: flipMove },
  ];
  it.each(sides)('بعد ثلاثة توقفات كش مات يبقى الجمود يوقف: $side', ({ fen, mated, turn }) => {
    const alarms = new Alarms();
    for (const n of [30, 33, 34]) {
      const before = new Scene(mated.replace(/\d+$/, String(n)));
      const attempt = { n, before, uci: turn('b1c3'), lines: [{ score: { mate: 1 }, pv: [turn('h5f7')] }] };
      const alarm = alarms.judge(attempt) as Alarm;
      expect(alarm.kind).toBe('missed-mate');
      alarms.commit(alarm, attempt);
    }
    // أكثر من جمود، كل واحد في موقفه
    for (const n of [63, 70, 75, 80]) {
      const before = new Scene(fen.replace(/\d+$/, String(n)));
      const attempt = { n, before, uci: turn('c4c3'), lines: [{ score: { cp: 900 }, pv: [turn('b3b8')] }] };
      const alarm = alarms.judge(attempt) as Alarm;
      expect(alarm?.kind).toBe('stalemate');
      alarms.commit(alarm, attempt);
      // كررتها: تُلعب
      expect(alarms.judge(attempt)).toBeNull();
    }
    expect(alarms.askMate(81)).toBe(false);
  });

  it('الجمود لا ينقص من الثلاثة، ولو رجعت للمباراة بعد إغلاق', () => {
    const saved: TrainingAlert[] = [40, 41, 42, 43].map((n) => ({ kind: 'stalemate', n }));
    const alarms = new Alarms(saved);
    for (const n of [44, 45, 46]) expect(alarms.askMate(n)).toBe(true);
    expect(alarms.askMate(47)).toBe(false);
    expect(alarms.alerts).toHaveLength(7);
  });

  it('كش المات يسبق الجمود في النقلة الواحدة', () => {
    // Qg6 جمود، وQg7 كش مات
    const before = new Scene('7k/5K2/8/6Q1/8/8/8/8 w - - 0 1');
    const lines: PositionLines = [{ score: { mate: 1 }, pv: ['g5g7'] }];
    expect(before.after('g5g6')?.isStalemate).toBe(true);
    expect(new Alarms().judge({ n: 1, before, uci: 'g5g6', lines })?.kind).toBe('missed-mate');
  });
});

describe('في مباراة التدريب', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  describe.each(MISSED)('كش مات فاتك، بـ$playerColor', (one) => {
    const { moves, playerColor, mate, tries, script } = one;
    const setup = (extra: Partial<Setup> = {}) =>
      training({ moves, playerColor, replies: [...script.replies], script: asMaps(script), ...extra });

    it('يرجّع الأولى قبل رده، ولا ينقص من توقفات الإعدادات', async () => {
      const { trainer, match, play, punished } = setup({ limit: 1 });
      await play(tries[0]);
      expect(match.view).toMatchObject({ stopped: true });
      expect(match.view.moves).toEqual([...moves, tries[0]]);
      expect(trainer.view).toMatchObject({ speech: { text: LAHZA }, showing: true, demo: null, focus: [] });
      await punished();
      expect(match.view.moves).toEqual(moves);
      expect(trainer.view).toMatchObject({ speech: { text: LAHZA }, showing: false, choosing: false });
      expect(trainer.log).toMatchObject({ stops: [], alerts: [{ kind: 'missed-mate', n: Math.floor(moves.length / 2) + 1 }] });
      // «ليش؟» لا يذكر النقلة
      await trainer.why();
      expect(trainer.view.speech.text).not.toMatch(/[a-h][1-8]/);
      // كش المات نفسه يُلعب
      await play(mate);
      expect(match.view.outcome).toEqual({ winner: playerColor, reason: 'checkmate' });
    });

    it('الثانية: «ورّني» يعرضه ويرجّعك لموقفك، وتلعبه أنت', async () => {
      const { trainer, match, play, pass, punished } = setup();
      await play(tries[0]);
      await punished();
      await play(tries[1]);
      expect(match.view.stopped).toBe(true);
      expect(trainer.view).toMatchObject({ choosing: true, showing: false });
      expect(trainer.view.speech.text).toBe('ما زال عندك كش مات في نقلة وحدة. أورّيك، أو تكمّل بنقلتك؟');
      const showing = trainer.showMate();
      expect(trainer.view).toMatchObject({ choosing: false, showing: true });
      expect(trainer.view.demo?.steps[0]).toEqual({ from: mate.slice(0, 2), to: mate.slice(2) });
      await pass(SHOW_STEP_MS + 10);
      await showing;
      expect(match.view).toMatchObject({ stopped: false });
      expect(match.view.moves).toEqual(moves);
      expect(trainer.view).toMatchObject({ demo: null, showing: false, focus: [mate.slice(0, 2), mate.slice(2)] });
      expect(trainer.view.speech.text).toMatch(/^الوزير إلى (f7|h4)، كش مات\. العبها أنت\.$/);
      expect(trainer.log.alerts).toHaveLength(1);
      await play(mate);
      expect(match.view.outcome?.reason).toBe('checkmate');
    });

    it('الثانية: «كمّل بنقلتي» يظهر رده بلا توقف ثانٍ', async () => {
      const { trainer, match, play, pass, punished } = setup();
      await play(tries[0]);
      await punished();
      // النقلة نفسها أيضًا محاولة ثانية
      await play(tries[0]);
      expect(trainer.view.choosing).toBe(true);
      trainer.keepMove();
      await pass(20);
      expect(match.view).toMatchObject({ stopped: false, thinking: false });
      expect(match.view.moves).toEqual([...moves, tries[0], script.replies[0]]);
      expect(trainer.view.choosing).toBe(false);
    });

    it('أُغلق التطبيق بعد الأولى: المحاولة التالية تخيّرك، ولا تُحسب مرة ثانية', async () => {
      const n = Math.floor(moves.length / 2) + 1;
      const log: TrainingLog = { stops: [], questions: [], alerts: [{ kind: 'missed-mate', n }] };
      const { trainer, play } = setup({ log });
      await play(tries[1]);
      expect(trainer.view.choosing).toBe(true);
      expect(trainer.log.alerts).toHaveLength(1);
    });
  });

  const STALEMATES: (Pick<Setup, 'moves' | 'playerColor' | 'script'> & { uci: string })[] = [
    {
      playerColor: 'w',
      moves: USER_C.moves.slice(0, 86),
      uci: 'f2g3',
      script: {
        positions: new Map([[USER_C.moves.slice(0, 86).join(' '), [{ score: { cp: 900 }, pv: ['b6b7'] }]]]),
        probes: new Map(),
      },
    },
    { ...STALEMATE_BLACK, script: asMaps(STALEMATE_BLACK.script) },
  ];
  it.each(STALEMATES)('جمود وأنت فايز بـ$playerColor: يرجع بلا عدّ من التوقفات، وإذا كررته انتهت', async ({ moves, uci, playerColor, script }) => {
    const { trainer, match, play, punished } = training({ moves, playerColor, replies: [], script, limit: 1 });
    await play(uci);
    expect(match.view).toMatchObject({ stopped: true, outcome: null });
    expect(trainer.view.speech.text).toBe('انتبه، ملكي ما بقى له نقلة، وهذا تعادل.');
    await punished();
    expect(match.view.moves).toEqual(moves);
    expect(trainer.log).toMatchObject({ stops: [], alerts: [{ kind: 'stalemate' }] });
    await play(uci);
    expect(match.view.outcome).toEqual({ winner: null, reason: 'stalemate' });
  });

  it.each(STALEMATES)('ثلاثة تنبيهات كش مات قبله، بـ$playerColor: الجمود يوقف، وإذا كررته انتهت', async ({ moves, uci, playerColor, script }) => {
    const alerts = [3, 5, 7].map((n): TrainingAlert => ({ kind: 'missed-mate', n }));
    const log: TrainingLog = { stops: [], questions: [], alerts };
    const { trainer, match, play, punished } = training({ moves, playerColor, replies: [], script, limit: 1, log });
    await play(uci);
    expect(match.view).toMatchObject({ stopped: true, outcome: null });
    expect(trainer.view.speech.text).toBe('انتبه، ملكي ما بقى له نقلة، وهذا تعادل.');
    await punished();
    expect(match.view.moves).toEqual(moves);
    expect(trainer.log).toMatchObject({ stops: [], alerts: [...alerts, { kind: 'stalemate' }] });
    await play(uci);
    expect(match.view.outcome).toEqual({ winner: null, reason: 'stalemate' });
  });

  describe.each(MATE_OR_STALEMATE)('فاتك كش مات ثم نقلة جمود، بـ$playerColor', ({ moves, playerColor, mate, stale, other, script }) => {
    const WARNING = 'انتبه، ملكي ما بقى له نقلة، وهذا تعادل.';
    const alerts = [{ kind: 'missed-mate', n: Math.floor(moves.length / 2) + 1 }];
    const setup = () => training({ moves, playerColor, replies: [...script.replies], script: asMaps(script) });

    it.each([other, stale])('بعد %s: يقول إنها جمود ويخيّرك، بتنبيه واحد، و«كمّل بنقلتي» تنهي المباراة', async (first) => {
      const { match, trainer, play, punished, pass } = setup();
      await play(first);
      expect(trainer.view.speech.text).toBe(LAHZA);
      await punished();
      await play(stale);
      expect(trainer.view).toMatchObject({ choosing: true, speech: { text: WARNING, more: 'وعندك كش مات.' } });
      expect(match.view).toMatchObject({ stopped: true, outcome: null });
      expect(trainer.log).toMatchObject({ stops: [], alerts });
      trainer.keepMove();
      await pass(1500);
      expect(match.view.outcome).toEqual({ winner: null, reason: 'stalemate' });
      expect(trainer.log.alerts).toEqual(alerts);
    });

    it('«ورّني» يعرض كش المات ويرجّعك، وتلعبه', async () => {
      const { match, trainer, play, punished, pass } = setup();
      await play(other);
      await punished();
      await play(stale);
      const showing = trainer.showMate();
      await pass(SHOW_STEP_MS + 10);
      await showing;
      expect(match.view.moves).toEqual(moves);
      expect(trainer.log.alerts).toEqual(alerts);
      await play(mate);
      expect(match.view.outcome).toEqual({ winner: playerColor, reason: 'checkmate' });
    });
  });
});

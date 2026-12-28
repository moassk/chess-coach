import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANSWER_AFTER_MS,
  EMPTY_LOG,
  SHOW_MOVE_MS,
  SHOW_PUNISHMENT_MS,
  Trainer,
  type CoachEngine,
  type TrainingLog,
} from '../../src/coach/trainer';
import type { Chattiness } from '../../src/coach/comment';
import type { Color } from '../../src/engine/game';
import { Match, MINIMUM_REPLY_MS } from '../../src/engine/match';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { linesOf as savedLines, USER_A, USER_B, USER_C } from '../games';
import { THREAT_MOVES, THREAT_SCRIPT, type TrainingScript } from '../training';
import { loadStockfish } from '../engine/stockfish';

/** تحليلات محسوبة مسبقًا: كل موقف بنقلاته، والمواقف المباشرة بـ FEN. */
interface Script {
  positions: ReadonlyMap<string, PositionLines>;
  probes: ReadonlyMap<string, PositionLines>;
}
const asMaps = ({ positions, probes }: TrainingScript): Script => ({
  positions: new Map(Object.entries(positions)),
  probes: new Map(Object.entries(probes)),
});
interface Setup {
  /** المباراة إلى قبل النقلة المختبرة */
  moves: readonly string[];
  playerColor: Color;
  replies: string[];
  script: Script;
  limit?: number;
  style?: Chattiness;
  log?: TrainingLog;
}

function training({ moves, playerColor, replies, script, limit = 4, style = 'chatty', log }: Setup) {
  let current: readonly string[] = moves;
  const engine: CoachEngine = {
    position: async (ply) => script.positions.get(current.slice(0, ply).join(' ')) ?? null,
    probe: async (fen) => script.probes.get(fen) ?? null,
  };
  const trainer = new Trainer({
    playerColor,
    engine,
    limit: () => limit,
    style: () => style,
    ...(log ? { log } : {}),
  });
  const match = new Match({
    playerColor,
    strength: 700,
    playerPoints: 700,
    moves,
    referee: trainer.judge,
    opponent: {
      prepare: async () => undefined,
      choose: async () => {
        const reply = replies.shift();
        if (!reply) throw new Error('انتهت الردود');
        return reply;
      },
    },
  });
  match.subscribe(() => {
    current = match.view.moves;
    trainer.follow();
  });
  trainer.attach(match);
  match.start();
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  return {
    trainer,
    match,
    pass,
    /** يلعب وينتظر القرار والرد */
    play: async (uci: string) => {
      match.play(uci);
      await pass(MINIMUM_REPLY_MS + 10);
    },
    /** يلعب، ويقرأ السؤال قبل أن يجاوب */
    playAndRead: async (uci: string) => {
      match.play(uci);
      await pass(MINIMUM_REPLY_MS + 10 + ANSWER_AFTER_MS);
    },
    /** العقاب كله إلى أن ترجع النقلة */
    punished: () => pass(SHOW_MOVE_MS + SHOW_PUNISHMENT_MS + 10),
  };
}

/** كل ما تحتاجه مباراة محفوظة: مواقفها من تحليلها، ومواقف «لو مرّرت» من المحرك الحقيقي. */
function scriptOf(game: typeof USER_A, probes: ReadonlyMap<string, PositionLines>): Script {
  const lines = savedLines(game);
  const positions = lines.map((line, ply) => [game.moves.slice(0, ply).join(' '), line] as const);
  return { positions: new Map(positions), probes };
}

describe('مباريات المستخدم الثلاث', () => {
  let engine: UciEngine;
  beforeAll(async () => {
    engine = await loadStockfish();
  }, 30_000);
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** المباراة إلى قبل النقلة، ثم النقلة نفسها. ply رقمها من صفر. */
  const before = (game: typeof USER_A, ply: number, extra: Partial<Setup> = {}) =>
    training({
      moves: game.moves.slice(0, ply),
      playerColor: game.playerColor,
      // الرد يُطلب مع كل محاولة: مرة للنقلة التي رجعت، ومرة للمكررة
      replies: [1, 2].flatMap(() => game.moves.slice(ply + 1, ply + 2)),
      script: scriptOf(game, new Map()),
      ...extra,
    });

  it.each([
    ['أ، 16...Qd7', USER_A, 31, 'd8d7', 'فيلك على f6 مكشوف. وزيري على f3 ياخذه، وما عندك قطعة ترد.', 'f3f6'],
    ['أ، 8...g5', USER_A, 15, 'g7g5', 'حصانك على f6 كان مهدد من بيدقي على e5، وما عالجته.', 'e5f6'],
    ['ب، 11.Ne4', USER_B, 20, 'c3e4', 'حصانك على e4 مكشوف. بيدقي على d5 ياخذه، وما عندك قطعة ترد.', 'd5e4'],
    ['ب، 24.Qb3', USER_B, 46, 'a3b3', 'قلعتك على d1 كانت مهددة من فيلي على g4، وما عالجتها.', 'g4d1'],
  ] as const)('يوقف عند %s، ويعرض العقاب، ويرجّع النقلة', async (_, game, ply, uci, text, punishment) => {
    expect(game.moves[ply]).toBe(uci);
    const { trainer, match, play, pass, punished } = before(game, ply);
    await play(uci);
    expect(match.view.stopped).toBe(true);
    expect(trainer.view).toMatchObject({ speech: { text }, showing: true, demo: null });
    expect(trainer.view.focus).toEqual([punishment.slice(2)]);
    await pass(SHOW_MOVE_MS);
    expect(trainer.view.demo?.steps[0]).toEqual({
      from: punishment.slice(0, 2),
      to: punishment.slice(2),
    });
    await punished();
    expect(match.view).toMatchObject({ stopped: false, thinking: false });
    expect(match.view.moves).toEqual(game.moves.slice(0, ply));
    expect(trainer.view).toMatchObject({ showing: false, demo: null, speech: { text, more: 'جرّب غيرها.' } });
    expect(trainer.log.stops).toHaveLength(1);

    // النقلة نفسها مرة ثانية تُلعب بلا اعتراض
    await play(uci);
    expect(match.view.stopped).toBe(false);
    expect(match.view.moves).toHaveLength(ply + 2);
  });

  it('ج، 44.Kg3: الجمود يرجع ولا تنتهي المباراة، وإذا كررها تنتهي', async () => {
    const { trainer, match, play, punished } = before(USER_C, 86);
    await play('f2g3');
    expect(match.view).toMatchObject({ stopped: true, outcome: null });
    expect(trainer.view.speech.text).toBe('ما بقى لي ولا نقلة وأنا مو في كش. هذي جمود وتعادل.');
    await punished();
    expect(match.view.moves).toHaveLength(86);
    await play('f2g3');
    expect(match.view.outcome).toEqual({ winner: null, reason: 'stalemate' });
  });

  it('ج، قبل 30.Rc7: ينبّه بلا توقف، و«ليش؟» لا يذكر النقلة', async () => {
    const { trainer, match, play } = before(USER_C, 56);
    // 29.Nd6 b4، ثم الدور لك وعندك Rc8#
    await play('c4d6');
    expect(match.view.moves).toHaveLength(58);
    expect(trainer.view).toMatchObject({ asking: false, speech: { text: 'فيه شي كبير هنا، دوّر.' } });
    expect(trainer.log.stops).toEqual([]);
    await trainer.why();
    expect(trainer.view.speech.text).toBe('عندك كش مات في نقلة وحدة. جرّب كل كش بعينك.');
    expect(trainer.view.speech.text).not.toMatch(/[a-h][1-8]/);
  });

  it('المباريات الثلاث كاملة بالمحرك الحقيقي: التوقفات لا تتجاوز الحد، ومنها ما طلبه المستخدم', async () => {
    vi.useRealTimers();
    const { runTraining } = await import('../coach/run');
    const [a, b, c] = [
      await runTraining(engine, USER_A, 4),
      await runTraining(engine, USER_B, 4),
      await runTraining(engine, USER_C, 4),
    ];
    for (const { stops } of [a, b, c]) expect(stops.length).toBeLessThanOrEqual(4);
    const losses = ({ stops }: typeof a) => stops.filter(({ kind }) => kind === 'loss').map(({ n }) => n);
    expect(losses(a)).toContain(16);
    expect(losses(b)).toContain(11);
    expect(losses(c)).toContain(44);
    expect(c.alerts).toContain(30);
  }, 60_000);
});

describe('سؤال التهديد', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const script = asMaps(THREAT_SCRIPT);
  const setup = (extra: Partial<Setup> = {}) =>
    training({
      moves: THREAT_MOVES,
      playerColor: 'w',
      replies: [...THREAT_SCRIPT.replies],
      script,
      ...extra,
    });

  it('يسأل بلا اسم القطعة ولا تلوين، والجواب الصحيح يكمل اللعب', async () => {
    const { trainer, playAndRead: play } = setup();
    await play('d2d3');
    expect(trainer.view).toMatchObject({
      asking: true,
      focus: [],
      speech: { text: 'لعبت البيدق لسبب. وش أهدد الحين؟', more: 'اضغط القطعة المهددة' },
    });
    trainer.answer('c4');
    expect(trainer.view).toMatchObject({ asking: false, focus: ['c4'] });
    expect(trainer.view.speech.text).toBe('صح عليك. بيدقي على b5 يهدد فيلك على c4.');
    expect(trainer.log).toEqual({
      stops: [{ kind: 'threat', n: 6, returned: [] }],
      questions: [{ n: 6, right: true, wrongTaps: 0 }],
    });
    // جواب ثانٍ بعد الإغلاق لا يُحسب
    trainer.answer('f3');
    expect(trainer.log.questions).toHaveLength(1);
  });

  it('ضغطة تصل مع السؤال ليست جوابًا: كنت تلعب نقلتك', async () => {
    const { trainer, play, pass } = setup();
    await play('d2d3');
    expect(trainer.view.asking).toBe(true);
    trainer.answer('f3');
    trainer.answer('g5');
    expect(trainer.view).toMatchObject({
      asking: true,
      speech: { text: 'لعبت البيدق لسبب. وش أهدد الحين؟' },
    });
    await pass(ANSWER_AFTER_MS);
    trainer.answer('c4');
    expect(trainer.log.questions).toEqual([{ n: 6, right: true, wrongTaps: 0 }]);
  });

  it('غلطة: تلميح. غلطتان: الشرح', async () => {
    const { trainer, playAndRead: play } = setup();
    await play('d2d3');
    trainer.answer('f3');
    expect(trainer.view).toMatchObject({ asking: true, focus: [] });
    expect(trainer.view.speech.text).toBe('مو هذي. شوف بيدقي على b5، وش يضرب؟');
    trainer.answer('e4');
    expect(trainer.view.asking).toBe(false);
    expect(trainer.view.speech.text).toMatch(/^بيدقي على b5 يهدد فيلك على c4\. إذا تركته/);
    expect(trainer.log.questions).toEqual([{ n: 6, right: false, wrongTaps: 1 }]);
  });

  it('«ليش؟» أثناء السؤال يشرح ويُحسب غلط، و«تراجع» يلغي السؤال', async () => {
    const asked = setup();
    await asked.playAndRead('d2d3');
    await asked.trainer.why();
    expect(asked.trainer.view).toMatchObject({ asking: false, focus: ['c4'] });
    expect(asked.trainer.log.questions).toEqual([{ n: 6, right: false, wrongTaps: 0 }]);

    const undone = setup();
    await undone.play('d2d3');
    undone.trainer.undo();
    expect(undone.match.view.moves).toEqual(THREAT_MOVES);
    expect(undone.trainer.view).toMatchObject({ asking: false, speech: { text: 'رجعنا نقلة. خذ وقتك.' } });
    await undone.pass(50);
    // الموقف القديم لا يُعلَّق عليه من جديد
    expect(undone.trainer.view.speech.text).toBe('رجعنا نقلة. خذ وقتك.');
  });

  it('«وش أسوي؟» والمباراة تتغير أثناء الحساب: لا يفتح أسئلة على موقف قديم', async () => {
    const { trainer, match, play } = setup();
    await play('d2d3');
    const opening = trainer.think();
    trainer.undo();
    await opening;
    expect(match.view.moves).toEqual(THREAT_MOVES);
    expect(trainer.view).toMatchObject({ think: null, speech: { text: 'رجعنا نقلة. خذ وقتك.' } });
  });

  it('«وش أسوي؟» ثم إقفالها: سؤال التهديد يرجع مفتوحًا', async () => {
    const { trainer, playAndRead: play } = setup();
    await play('d2d3');
    await trainer.think();
    expect(trainer.view.think?.current).toBe(1);
    await trainer.think();
    expect(trainer.view).toMatchObject({ think: null, asking: true });
    trainer.answer('c4');
    expect(trainer.log.questions).toEqual([{ n: 6, right: true, wrongTaps: 0 }]);
  });

  it('«وش أسوي؟» وعندك مات: تلميح المات، بلا أسئلة. وبلا محرك يقول ذلك', async () => {
    const mated = 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6';
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    const mate: PositionLines = [{ score: { mate: 1 }, pv: ['h5f7'] }];
    const base = { moves: mated.split(' '), playerColor: 'w' as const, replies: [] };
    const known = training({ ...base, script: { positions: new Map(), probes: new Map([[fen, mate]]) } });
    await known.trainer.think();
    expect(known.trainer.view).toMatchObject({ think: null, asking: false });
    expect(known.trainer.view.speech.text).toBe('عندك كش مات في نقلة وحدة. جرّب كل كش بعينك.');
    const blind = training({ ...base, script: { positions: new Map(), probes: new Map() } });
    await blind.trainer.think();
    expect(blind.trainer.view.speech.text).toBe('ما أقدر أحلّل الحين. كمّل لعبك.');
  });

  it('انتهى الحد: يلمّح بلا سؤال ولا اسم مربع', async () => {
    const { trainer, playAndRead: play } = setup({ limit: 1 });
    await play('d2d3');
    expect(trainer.view).toMatchObject({ asking: false, focus: [] });
    expect(trainer.view.speech.text).toBe('انتبه، نقلتي هذي فيها تهديد.');
  });

  it('«انتبه، نقلتي هذي فيها تهديد» لا تتكرر بصيغتها مرتين متتاليتين', async () => {
    const { trainer, playAndRead: play } = setup({
      limit: 1,
      // التهديد نفسه كل مرة: ترجع نقلتك وتلعبها من جديد
      replies: Array.from({ length: 6 }, () => 'b7b5'),
    });
    const said: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      await play('d2d3');
      said.push(trainer.view.speech.text);
      trainer.undo();
    }
    for (const [i, text] of said.entries()) expect(text).not.toBe(said[i + 1]);
    expect(new Set(said).size).toBe(3);
  });

  it('«ليش؟» بعد التعليق يشرح نقلته ويلوّن المربع', async () => {
    const { trainer, playAndRead: play } = setup({ limit: 1 });
    await play('d2d3');
    await trainer.why();
    expect(trainer.view.focus).toEqual(['c4']);
    expect(trainer.view.speech.text).toContain('يهدد فيلك على c4');
  });

  it('سجل محفوظ: التوقفات السابقة محسوبة، ولا يسأل عن نقلة قديمة', async () => {
    const log: TrainingLog = {
      stops: [2, 3, 5].map((n) => ({ kind: 'threat', n, returned: [] })),
      questions: [],
    };
    const { trainer, playAndRead: play } = setup({ log });
    expect(trainer.view.speech.text).toBe('رجعنا نكمل. طالع الرقعة قبل ما تلعب.');
    await play('d2d3');
    expect(trainer.view.asking).toBe(false);
    expect(trainer.log.stops).toHaveLength(3);
  });

  it('المحرك لا يجيب: اللعب يكمل والمدرب يقول ذلك', async () => {
    const { trainer, match, play } = setup({ script: { positions: new Map(), probes: new Map() } });
    await play('d2d3');
    expect(match.view.moves).toHaveLength(THREAT_MOVES.length + 2);
    expect(trainer.view.speech.text).toBe('ما أقدر أحلّل الحين. كمّل لعبك.');
    await trainer.why();
    expect(trainer.view.speech.text).toBe('ما أقدر أحلّل الحين. كمّل لعبك.');
  });
});

it('بداية المباراة: ترحيب حسب اللون، و«ليش؟» قبل أول نقلة', async () => {
  const engine: CoachEngine = { position: async () => null, probe: async () => null };
  const options = { engine, limit: () => 4, style: (): Chattiness => 'chatty' };
  const white = new Trainer({ ...options, playerColor: 'w' });
  const black = new Trainer({ ...options, playerColor: 'b' });
  expect(white.view.speech.text).not.toBe(black.view.speech.text);
  expect(white.log).toEqual(EMPTY_LOG);
  await white.why();
  expect(white.view.speech.text).toBe('العب أول نقلة، وبعدها أقول لك ليش لعبت.');
});

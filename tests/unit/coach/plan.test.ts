import { beforeAll, describe, expect, it, vi } from 'vitest';
import { isCalm, isOpeningOver, openingEnd } from '../../../src/coach/plan/calm';
import { findPlans } from '../../../src/coach/plan/find';
import { goalFrom, goalId, isWeakPawn, type Goal } from '../../../src/coach/plan/goal';
import { Planner } from '../../../src/coach/plan/planner';
import { followPlan, planState } from '../../../src/coach/plan/progress';
import { PLAN_WORDS, planText } from '../../../src/coach/plan/words';
import { winChance } from '../../../src/coach/winChance';
import { replay } from '../../../src/engine/replay';
import { Scene } from '../../../src/engine/scene';
import { WIDE_LIMIT, type PositionLines } from '../../../src/engine/stockfish/lines';
import type { UciEngine } from '../../../src/engine/stockfish/uci';
import { MINIMUM_REPLY_MS } from '../../../src/engine/match';
import { PLANS } from '../../coach/planScripts';
import { asMaps, training } from '../../coach/training';
import { flip } from '../../coach/flip';
import { loadStockfish } from '../../engine/stockfish';
import { USER_A, USER_B, USER_C } from '../../games';

let engine: UciEngine;
beforeAll(async () => {
  engine = await loadStockfish();
}, 60_000);
const wideOf = async (fen: string) => (await engine.probe(fen, WIDE_LIMIT)) ?? [];
const goalsOf = async (fen: string) => findPlans(new Scene(fen), await wideOf(fen)).map(({ goal }) => goal);

describe('الأنواع، بمواقف حقيقية وباللونين', () => {
  it.each([
    ['develop', 'rn1qk1nr/p2b1ppp/4p3/2p5/2B2B2/2P5/P1P2PPP/R2QK1NR w KQkq - 0 11'],
    ['castle', 'r1b2rk1/ppp2ppp/3p4/8/2N1B3/2P5/P4PPP/RNB1K2R w KQ - 0 15'],
    ['rook-file', '6R1/p4p1p/4k3/b4p2/4bB2/2P5/PP3P1P/2R1K3 w - - 3 29'],
    ['weak-pawn', '8/5kpp/2P5/8/p4KP1/r6P/6P1/8 b - - 0 38'],
    ['push', '2kr1r2/ppp2p1p/8/8/3pNn2/3P4/PPP2PPP/2R1R1K1 w - - 2 21'],
    ['push', '2kr3r/pppqbppp/2npbn2/4p3/4P3/P1NPBN1P/1PPQBPP1/R4RK1 b - - 2 10'],
    ['trade', 'r1bq1rk1/pp2npp1/2p2n1p/3p4/1Q1P3B/2N2N2/PPP2PPP/R3KB1R w KQ - 1 11'],
    ['king', '8/7p/1p4r1/3p1k2/6n1/B1PP2P1/P3QP1P/5RK1 w - - 1 29'],
    ['improve', 'r5k1/1p1qrpp1/pbn2np1/3p4/1P1P2P1/P1NQBN1P/5PK1/2R1R3 w - - 2 20'],
  ])('%s: %s', async (kind, fen) => {
    for (const side of [fen, flip(fen)]) {
      const found = await goalsOf(side);
      expect(found.map((goal) => goal.kind)).toContain(kind);
      const position = new Scene(side);
      for (const goal of found) {
        // محفوظة برقمها ترجع نفسها
        expect(goalFrom(goalId(goal), position)).toEqual(goal);
        // ولا تبدأ متحققة ولا باطلة
        expect(planState(goal, position, [], position)).toEqual({ state: 'open' });
        // كل قطعة تُذكر موجودة في مربعها
        for (const square of planText(goal).match(/على ([a-h][1-8])/g) ?? []) {
          if (goal.kind !== 'push') expect(position.at(square.slice(-2))).not.toBeNull();
        }
      }
    }
  }, 60_000);

  it('أول نقلة قريبة من الأفضل، ولا تخسر شيئًا: خط يخسّر بيدقًا لا يعطي خطة', async () => {
    const fen = '6R1/p4p1p/4k3/b4p2/4bB2/2P5/PP3P1P/2R1K3 w - - 3 29';
    const position = new Scene(fen);
    const wide = await wideOf(fen);
    const [best] = wide;
    for (const { uci } of findPlans(position, wide)) {
      const line = wide.find(({ pv }) => pv[0] === uci);
      expect(winChance(best?.score ?? { cp: 0 }) - winChance(line?.score ?? { cp: -999 })).toBeLessThan(2);
    }
    const far: PositionLines = [{ score: { cp: 200 }, pv: ['e1e2', 'e6d5'] }, { score: { cp: 100 }, pv: ['c1d1', 'e6e7'] }];
    expect(findPlans(position, far)).toEqual([]);
    const losing: PositionLines = [{ score: { cp: 200 }, pv: ['c1d1', 'a5c3', 'b2c3', 'e4h1', 'd1d2'] }];
    expect(findPlans(position, losing).map(({ goal }) => goal.kind)).not.toContain('develop');
    expect(findPlans(position, [{ score: { mate: 3 }, pv: ['c1d1'] }])).toEqual([]);
  });

  it('البيدق الضعيف: لا يحميه بيدق ولا يقدر، وليس في مكانه الأول وجنبه بيدق', () => {
    const scene = new Scene('4k3/pp3p2/3p4/8/2P5/8/PP2P3/4K3 w - - 0 1');
    const weak = (square: string) => isWeakPawn(scene, scene.at(square)!);
    expect(weak('d6')).toBe(true);
    expect(weak('b7')).toBe(false);
    expect(weak('f7')).toBe(true);
    expect(weak('c4')).toBe(false);
    expect(weak('e2')).toBe(true);
  });
});

describe('متى تبدأ', () => {
  const moves = (text: string) => text.split(' ');
  const ITALIAN = moves('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 e1g1 d7d6');
  it('بعد التبييت ورد الخصم، ولا أكل ولا تهديد', () => {
    expect(isOpeningOver(replay(ITALIAN), 'w')).toBe(true);
    // الأسود لم يبيّت، وهو في النقلة 5
    expect(isOpeningOver(replay([...ITALIAN, 'c2c3']), 'b')).toBe(false);
    expect(openingEnd([...ITALIAN, 'c2c3'], 'w')).toBe(10);
    // انتهت قبل أن تلعب بعده: لا موقف له
    expect(openingEnd(ITALIAN, 'w')).toBeNull();
    // دور الخصم
    expect(isOpeningOver(replay(ITALIAN.slice(0, 9)), 'w')).toBe(false);
  });
  it('النقلة 10 بلا تبييت', () => {
    const ends = [USER_A, USER_B, USER_C].map(({ moves: played, playerColor }) => {
      const end = openingEnd(played, playerColor);
      if (end !== null) expect(replay(played)[end]?.color).toBe(playerColor);
      return end;
    });
    // في أ لا موقف هادي بعد النقلة 10: كلها أكل وتهديد
    expect(ends).toEqual([null, 20, 28]);
  });
  it.each([
    ['كش', '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1', false],
    ['بيدق لك يروح', '4k3/8/8/3p4/4P3/8/8/4K3 b - - 0 1', false],
    ['بيدق له يروح', '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', false],
    ['هادي', '4k3/3p4/8/8/8/8/3P4/4K3 w - - 0 1', true],
  ])('%s', (_, fen, calm) => {
    expect(isCalm(new Scene(fen))).toBe(calm);
    expect(isCalm(new Scene(flip(fen)))).toBe(calm);
  });
});

describe('تحققت أو بطلت', () => {
  const state = (goal: Goal, fen: string, moves: string[]) => {
    const start = new Scene(fen);
    const now = moves.reduce((scene, uci) => scene.after(uci) as Scene, start);
    return planState(goal, start, moves, now);
  };
  const FEN = 'r3k2r/pp3ppp/2n5/3p4/8/2N5/PP3PPP/R3K2R w KQkq - 0 15';
  const scene = new Scene(FEN);
  const from = (id: string) => goalFrom(id, scene) as Goal;
  it.each([
    ['castle', ['e1g1', 'e8g8'], { state: 'done' }],
    ['castle', ['e1e2', 'e8g8'], { state: 'void', reason: 'no-right' }],
    ['rook-file:d', ['a1d1', 'e8g8'], { state: 'done' }],
    ['rook-file:d', ['h2h3', 'e8g8'], { state: 'open' }],
    ['improve:c3', ['c3b5', 'e8g8'], { state: 'done' }],
    ['improve:c3', ['h2h3', 'e8g8'], { state: 'open' }],
    ['weak-pawn:d5', ['c3d5', 'e8g8'], { state: 'done' }],
    ['weak-pawn:d5', ['a1d1', 'e8g8'], { state: 'done' }],
    ['weak-pawn:d5', ['h2h3', 'd5d4'], { state: 'void', reason: 'pawn-gone' }],
    ['push:b2b4:kicks:c6', ['b2b4', 'e8g8'], { state: 'done' }],
    ['push:b2b4:kicks:c6', ['h2h3', 'c6b4'], { state: 'void', reason: 'blocked' }],
    ['push:b2b4:kicks:c6', ['b2b3', 'e8g8'], { state: 'void', reason: 'pawn-gone' }],
  ])('%s بعد %j', (id, moves, expected) => {
    expect(state(from(id), FEN, moves)).toEqual(expected);
  });
  it('الهجوم على ملكه يبطل بلا وزير، وتبديل القطع يبطل إذا راح تقدمك', () => {
    const queens = '3qk3/8/8/8/8/3Q1N2/8/R3K3 w - - 0 1';
    const king = goalFrom('king', new Scene(queens)) as Goal;
    expect(state(king, queens, ['d3d8', 'e8d8'])).toEqual({ state: 'void', reason: 'no-queen' });
    const up = '3rk3/8/8/8/8/3N4/8/3RK3 w - - 0 1';
    const trade = goalFrom('trade', new Scene(up)) as Goal;
    expect(state(trade, up, ['d1d2', 'd8d3'])).toEqual({ state: 'void', reason: 'no-lead' });
    expect(state(trade, up, ['d3e5', 'd8d1', 'e1d1'])).toEqual({ state: 'done' });
  });
  it('المراجعة: متى مشيت عليها في مباراة كاملة', () => {
    const start = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 e1g1 d7d6'.split(' ');
    const goal = goalFrom('develop:b1', new Scene(replay(start).at(-1)?.fenAfter ?? '')) as Goal;
    expect(followPlan(goal, [...start, 'h2h3', 'h7h6', 'b1c3', 'a7a6'], 10)).toEqual({ state: { state: 'done' }, at: 12 });
    expect(followPlan(goal, [...start, 'h2h3', 'h7h6'], 10)).toBeNull();
  });
});

describe('أثناء المباراة', () => {
  const START = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 e1g1 d7d6'.split(' ');
  const fake = (lines: PositionLines) => {
    const asked: string[] = [];
    return { asked, probe: async (fen: string) => (asked.push(fen), lines) };
  };
  const DEVELOP: PositionLines = [{ score: { cp: 20 }, pv: ['b1c3', 'h7h6', 'h2h3'] }];
  const never = () => false;

  it('خطة وحدة بجملتين، ثم سكوت 5 نقلات، ثم تحققت ويقول', async () => {
    const { probe, asked } = fake(DEVELOP);
    const planner = new Planner('w', probe);
    expect(await planner.speak(START, never)).toBe('خطتك: طلّع حصانك على b1. ما زال في مكانه الأول وما يشارك.');
    expect(planner.line).toBe('خطتك: طلّع الحصان من b1');
    expect(planner.plans).toEqual([{ kind: 'develop:b1', from: 6, to: null }]);
    const quiet = [...START, 'h2h3', 'h7h6'];
    planner.follow(quiet);
    expect(await planner.speak(quiet, never)).toBeNull();
    expect(asked).toHaveLength(1);
    const done = [...quiet, 'b1c3', 'a7a6'];
    planner.follow(done);
    expect(planner.line).toBeNull();
    expect(await planner.speak(done, never)).toBe('زين، تحققت خطتك: طلّع الحصان من b1.');
    expect(planner.plans).toEqual([{ kind: 'develop:b1', from: 6, to: 8 }]);
    // تحققت: لا جديدة قبل 5 نقلات من التي قبلها
    expect(await planner.speak(done, never)).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it('بطلت: يقول لماذا، والجديدة في الدور الذي بعده بلا انتظار', async () => {
    const { probe, asked } = fake([{ score: { cp: 20 }, pv: ['a2a4', 'h7h6', 'h2h3'] }]);
    const planner = new Planner('w', probe, [{ kind: 'push:b2b4:kicks:c5', from: 6, to: null }]);
    planner.restore(START);
    expect(planner.line).toBe('خطتك: ادفع بيدق b2 إلى b4');
    const blocked = [...START, 'h2h3', 'c6b4'];
    planner.follow(blocked);
    expect(await planner.speak(blocked, never)).toBe('خطتك بطلت: ادفع بيدق b2 إلى b4. الطريق انسد.');
    expect(planner.plans).toEqual([{ kind: 'push:b2b4:kicks:c5', from: 6, to: 7 }]);
    const next = [...blocked, 'c2c3', 'b4c6'];
    planner.follow(next);
    await planner.speak(next, never);
    expect(asked).toHaveLength(1);
  });

  it('لا شيء يثبت: الجملة العامة مرة، و«متوازن» فقط إذا كان متوازنًا', async () => {
    const none = (cp: number) => fake([{ score: { cp }, pv: ['g1h1', 'h7h6', 'h1g1'] }]).probe;
    const even = new Planner('w', none(10));
    expect(await even.speak(START, never)).toBe('موقفك متوازن. حسّن أضعف قطعة عندك، وقبل كل نقلة شوف وش أهدد.');
    expect(even.plans).toEqual([]);
    expect(even.line).toBeNull();
    expect(await even.speak(START, never)).toBeNull();
    const lost = new Planner('w', none(-700));
    expect(await lost.speak(START, never)).toBe('حسّن أضعف قطعة عندك، وقبل كل نقلة شوف وش أهدد.');
  });

  it('المحرك ساكت، أو تغيّرت المباراة: لا كلام ولا سجل', async () => {
    const blind = new Planner('w', async () => null);
    expect(await blind.speak(START, never)).toBeNull();
    const late = new Planner('w', fake(DEVELOP).probe);
    expect(await late.speak(START, () => true)).toBeNull();
    expect(late.plans).toEqual([]);
  });

  it('«تراجع» إلى ما قبلها ينساها، وبعدها يفتحها إذا كانت انتهت', async () => {
    const planner = new Planner('w', fake(DEVELOP).probe);
    await planner.speak(START, never);
    const done = [...START, 'b1c3', 'a7a6'];
    planner.follow(done);
    planner.restore(START);
    expect(planner.plans).toEqual([{ kind: 'develop:b1', from: 6, to: null }]);
    expect(planner.line).toBe('خطتك: طلّع الحصان من b1');
    planner.restore(START.slice(0, 8));
    expect(planner.plans).toEqual([]);
    expect(planner.line).toBeNull();
  });
});

it('حساب الخطة تأخر: لا يبقى كلام عن نقلة قديمة', async () => {
  vi.useFakeTimers();
  const one = PLANS[0]!;
  const script = asMaps(one.script);
  const { trainer, match, pass } = training({ moves: one.moves, playerColor: 'w', replies: [...one.replies], script, probeDelay: 1000 });
  match.play(one.castles);
  // «لو مرّرت» 1000 ثم الخطة 1000. «دورك» بعد 300 من رده، وتبقى إلى الخطة
  await pass(MINIMUM_REPLY_MS + 310);
  expect(trainer.view.speech.text).toBe('دورك.');
  await pass(1000);
  expect(trainer.view.speech.text).toBe('دورك.');
  await pass(1000);
  expect(trainer.view.speech.text).toBe(one.text);
  vi.useRealTimers();
});

it('تحليل نقلته ثم الخطة: مهلة واحدة للاثنين، لا مهلتان', async () => {
  vi.useFakeTimers();
  const one = PLANS[0]!;
  const { trainer, match, pass } = training({ moves: one.moves, playerColor: 'w', replies: [...one.replies], script: asMaps(one.script), probeDelay: 200 });
  match.play(one.castles);
  // 200 لنقلته و200 للخطة: عند 310 لا كلام قديم
  await pass(MINIMUM_REPLY_MS + 310);
  expect(trainer.view.speech.text).toBe('دورك.');
  await pass(200);
  expect(trainer.view.speech.text).toBe(one.text);
  vi.useRealTimers();
});

it('السطر الصغير كما طلبه المستخدم', () => {
  expect(PLAN_WORDS.line({ kind: 'rook-file', file: 'd', open: true })).toBe('خطتك: قلعة على عمود d');
});

import { beforeAll, describe, expect, it } from 'vitest';
import {
  classifyGame,
  isCheckEscape,
  isPlainCapture,
  labelOf,
  type MoveFacts,
} from '../../src/coach/classify';
import type { MoveLabel } from '../../src/coach/moves';
import { moveAccuracy } from '../../src/coach/accuracy';
import { winChance } from '../../src/coach/winChance';
import type { ReplayedMove } from '../../src/engine/replay';
import { Scene } from '../../src/engine/scene';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { loadStockfish } from '../engine/stockfish';
import { linesOf, USER_A, USER_B } from '../games';

describe('معادلتا Lichess', () => {
  it('فرصة الفوز', () => {
    expect(winChance({ cp: 0 })).toBe(50);
    // من صفحة Lichess: 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
    expect(winChance({ cp: 100 })).toBeCloseTo(59.1, 1);
    expect(winChance({ cp: -100 })).toBeCloseTo(40.9, 1);
    expect(winChance({ cp: 5000 })).toBe(winChance({ cp: 1000 }));
    expect(winChance({ mate: 3 })).toBeCloseTo(97.55, 1);
    expect(winChance({ mate: -1 })).toBeCloseTo(2.45, 1);
  });

  it('دقة النقلة', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 1);
    expect(moveAccuracy(10)).toBeCloseTo(63.6, 1);
  });
});

describe('الحدود', () => {
  const FACTS: MoveFacts = {
    isBest: false,
    givesMate: false,
    loss: 0,
    theirLoss: 0,
    chanceBefore: 60,
    chanceAfter: 60,
    gap: 0,
    plainCapture: false,
    escapesCheck: false,
    missedMate: false,
    routine: false,
    losesPiece: false,
  };
  const best = { isBest: true, gap: 10 };
  it.each<[string, Partial<MoveFacts>, MoveLabel]>([
    ['0', { loss: 0 }, 'good'],
    ['تحت 5', { loss: 4.99 }, 'good'],
    ['5', { loss: 5 }, 'weak'],
    ['تحت 10', { loss: 9.99 }, 'weak'],
    ['10', { loss: 10 }, 'mistake'],
    ['تحت 20', { loss: 19.99 }, 'mistake'],
    ['20', { loss: 20 }, 'blunder'],

    ['رائع عند فرق 10', best, 'great'],
    ['فرق أقل من 10', { ...best, gap: 9.99 }, 'best'],
    ['بدون بديل، نقلة إجبارية', { ...best, gap: null }, 'best'],
    ['أكل واضح', { ...best, gap: 40, plainCapture: true }, 'best'],
    ['رد على كش', { ...best, gap: 40, escapesCheck: true }, 'best'],
    ['المباراة محسومة قبلها', { ...best, gap: 40, chanceBefore: 97 }, 'best'],

    ['فرصة ضائعة بدل خطأ', { theirLoss: 10, loss: 10, chanceAfter: 40 }, 'miss'],
    ['فرصة ضائعة بدل خطأ كبير', { theirLoss: 30, loss: 35, chanceAfter: 55 }, 'miss'],
    ['خصمك ما غلط قبلها', { theirLoss: 9.99, loss: 10, chanceAfter: 50 }, 'mistake'],
    ['خسارتك أقل من 10', { theirLoss: 30, loss: 9.99, chanceAfter: 50 }, 'weak'],
    ['ما بقي لك 40', { theirLoss: 30, loss: 25, chanceAfter: 39.99 }, 'blunder'],

    ['تبييت أو افتتاح بلا تضحية', { ...best, gap: 40, routine: true }, 'best'],
    ['فرصة ضائعة خسّرت قطعة: خطأ', { theirLoss: 10, loss: 15, chanceAfter: 45, losesPiece: true }, 'mistake'],
    ['فرصة ضائعة خسّرت قطعة: خطأ كبير', { theirLoss: 30, loss: 35, chanceAfter: 55, losesPiece: true }, 'blunder'],
    ['فاتك مات وخسرت قطعة', { missedMate: true, loss: 95, chanceAfter: 2, losesPiece: true }, 'blunder'],
    ['فاتك مات وراحت قطعة وأنت ما زلت فائز', { missedMate: true, loss: 3, losesPiece: true }, 'miss'],

    ['فاتك مات في نقلة، ولم تنقص فرصتك', { missedMate: true }, 'miss'],
    ['فاتك مات في نقلة، وخسرت الكثير', { missedMate: true, loss: 45, chanceAfter: 20 }, 'miss'],
    ['المات أفضل نقلة حتى لو المحرك اختار غيره', { givesMate: true }, 'best'],
    ['المات ليس رائعًا', { ...best, givesMate: true, gap: 50 }, 'best'],
  ])('%s', (_, change, label) => {
    expect(labelOf({ ...FACTS, ...change })).toBe(label);
  });
});

describe('الأكل الواضح لا يكون «رائع»', () => {
  const moveOf = (position: string, uci: string): ReplayedMove => {
    // «w - d6» فيه مربع الأخذ بالمرور
    const fenBefore = position.includes('-') ? `${position} 0 1` : `${position} - - 0 1`;
    const after = new Scene(fenBefore).after(uci);
    if (!after) throw new Error(`نقلة غير قانونية: ${uci}`);
    return { uci, san: '', color: new Scene(fenBefore).turn, fenBefore, fenAfter: after.fen };
  };
  it.each([
    ['قطعة بلا حماية', '6k1/5ppp/1n6/3Q4/8/8/5PPP/6K1 w', 'd5b5', false],
    ['حصان بلا حماية بوزير', '6k1/5ppp/1n6/1Q6/8/8/5PPP/6K1 w', 'b5b6', true],
    ['وزير محمي ببيدق: أغلى من الآكل', '6k1/p4ppp/1q6/8/3B4/8/5PPP/6K1 w', 'd4b6', true],
    ['حصان محمي بحصان: يساويه', '6k1/p4ppp/1n6/3N4/8/8/5PPP/6K1 w', 'd5b6', true],
    ['بيدق محمي ببيدق: يساويه', '6k1/5ppp/2p5/3p4/4P3/8/5PPP/6K1 w', 'e4d5', true],
    ['أخذ بالمرور والبيدق محمي', '6k1/2p2ppp/8/3pP3/8/8/5PPP/6K1 w - d6', 'e5d6', true],
    ['حصان محمي بوزير: أرخص من الآكل', '6k1/p4ppp/1n6/1Q6/8/8/5PPP/6K1 w', 'b5b6', false],
    ['قلعة محمية بوزير: أرخص من الآكل', 'r5k1/r4ppp/8/8/8/8/Q4PPP/6K1 w', 'a2a7', false],
  ])('%s', (_, position, uci, plain) => {
    expect(isPlainCapture(moveOf(position, uci), undefined)).toBe(plain);
  });

  it('ردّ أكل على المربع نفسه، حتى لو أرخص من الآكل', () => {
    const previous = moveOf('6k1/p4ppp/1n6/3N4/8/8/5PPP/3Q2K1 b', 'b6d5');
    const answer = moveOf('6k1/p4ppp/8/3n4/8/8/5PPP/3Q2K1 w', 'd1d5');
    expect(isPlainCapture(answer, previous)).toBe(true);
  });
});

describe('الرد على الكش لا يكون «رائع»', () => {
  const answer = (position: string, uci: string) => {
    const fenBefore = `${position} - - 0 1`;
    const after = new Scene(fenBefore).after(uci);
    if (!after) throw new Error(`نقلة غير قانونية: ${uci}`);
    return isCheckEscape({ uci, san: '', color: 'w', fenBefore, fenAfter: after.fen });
  };
  it.each([
    ['الملك يهرب', '4r1k1/5ppp/8/3N4/8/8/5PPP/4K3 w', 'e1d2', true],
    ['قطعة تغطي', '4r1k1/5ppp/8/3N4/8/8/5PPP/4K3 w', 'd5e3', true],
    ['الحصان يغطي ويكش: كش مقابل كش', '4r1k1/5ppp/8/3N4/8/8/5PPP/4K3 w', 'd5e7', false],
    ['ما كان فيه كش', '3r2k1/5ppp/8/3N4/8/8/5PPP/4K3 w', 'e1e2', false],
  ])('%s', (_, position, uci, escapes) => {
    expect(answer(position, uci)).toBe(escapes);
  });

  it('من مباراتي المستخدم: 3...Be7 و14...Kh8 أفضل نقلة، و17.Bg3 تبقى رائعة', () => {
    const labelOfMove = (game: typeof USER_A, name: string) =>
      classifyGame(game.moves, linesOf(game)).find(
        ({ n, san, side }) => side === game.playerColor && `${n}.${san}` === name,
      )?.label;
    expect(labelOfMove(USER_A, '3.Be7')).toBe('best');
    expect(labelOfMove(USER_A, '14.Kh8')).toBe('best');
    expect(labelOfMove(USER_B, '17.Bg3')).toBe('great');
  });
});

/**
 * مواقف جوابها معروف: فخاخ وأخطاء افتتاحية مشهورة، بعيدة عن حدود التصنيف.
 * أكدها Stockfish 19 الكامل بعمق 16، غير المحرك الخفيف الذي نختبره.
 */
const KNOWN: [name: string, before: string, move: string, label: MoveLabel][] = [
  ['مات الأحمق', 'f2f3 e7e5 g2g4', 'd8h4', 'best'],
  ['مات الراعي', 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6', 'h5f7', 'best'],
  ['ردّ أكل الحصان في الإسبانية', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6', 'd7c6', 'best'],
  ['أكل بيدق بلا حماية بكش', 'e2e4 e7e5 d1h5 g7g6', 'h5e5', 'best'],

  [
    'كش يفك هجوم ليفنفيش ويكسب',
    'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6 f2f4 f8g7 e4e5 d6e5 f4e5 f6g4',
    'f1b5',
    'great',
  ],
  [
    // فخ الفيل كان هنا، لكنه في النقلة 7 وتضحيته في التي قبلها، فصار «أفضل نقلة». الفيل يحمي h7 من مات الوزير
    'الفيل يرجع لحماية h7',
    'e2e4 e7e6 g1f3 b7b6 b1c3 c8b7 d2d4 f8b4 c1d2 b4c3 d2c3 b7e4 f1d3 e4b7 e1g1 g8e7 d1e2 e8g8 d3h7 g8h7 f3g5 h7g8 e2h5',
    'b7e4',
    'great',
  ],

  ['تطوير الحصان', 'e2e4 e7e5', 'b1c3', 'good'],
  ['دفاع نيمزوفيتش', 'e2e4', 'b8c6', 'good'],

  ['f3 تضعف الملك', '', 'f2f3', 'weak'],
  ['الحصان على الطرف', 'e2e4', 'b8a6', 'weak'],

  ['افتتاح جروب', '', 'g2g4', 'mistake'],
  ['دفاع داميانو', 'e2e4 e7e5 g1f3', 'f7f6', 'mistake'],

  ['ما أعطى مات الوزير', 'e2e4 e7e5 d1h5 e8e7', 'd2d3', 'miss'],
  ['ما أعطى مات الأحمق', 'f2f3 e7e5 g2g4', 'd7d6', 'miss'],
  ['ما أخذ الفيل المجاني', 'e2e4 e7e5 f1a6', 'g8f6', 'miss'],

  ['وزير مقابل بيدق', 'e2e4 e7e5 d1h5 b8c6', 'h5e5', 'blunder'],
  ['فيل بلا مقابل', 'e2e4 e7e5', 'f1a6', 'blunder'],
  ['فتح باب مات الأحمق', 'f2f3 e7e5', 'g2g4', 'blunder'],
  ['الملك أمام الوزير', 'e2e4 e7e5 d1h5', 'e8e7', 'blunder'],
  ['نسي مات الراعي', 'e2e4 e7e5 f1c4 b8c6 d1h5', 'g8f6', 'blunder'],
];

describe('20 موقفًا جوابها معروف، بالمحرك الحقيقي', () => {
  let engine: UciEngine;
  beforeAll(async () => {
    engine = await loadStockfish();
  }, 30_000);

  it('العدد، وموقفان لكل تصنيف على الأقل، من الجهتين', () => {
    expect(KNOWN).toHaveLength(20);
    const sides = new Map<MoveLabel, Set<number>>();
    for (const [, before, , label] of KNOWN) {
      const side = before.split(' ').filter(Boolean).length % 2;
      sides.set(label, (sides.get(label) ?? new Set()).add(side));
    }
    expect(sides.size).toBe(7);
    for (const both of sides.values()) expect(both.size).toBe(2);
  });

  it.each(KNOWN)('%s', async (_, before, move, label) => {
    const moves = [...before.split(' ').filter(Boolean), move];
    const lines: PositionLines[] = [];
    for (let ply = 0; ply <= moves.length; ply += 1) {
      lines.push((await engine.analyze(moves.slice(0, ply))) as PositionLines);
    }
    expect(classifyGame(moves, lines).at(-1)).toMatchObject({ uci: move, label });
  });
});

describe('المباراة كاملة', () => {
  const LINE: PositionLines = [{ score: { cp: 20 }, pv: ['e2e4'] }];
  it('التحليل لازم يكون لنفس المباراة', () => {
    expect(() => classifyGame(['e2e4'], [LINE])).toThrow(/لا يخص/);
  });

  it('مات ليس اختيار المحرك: خسارته صفر، وأفضل نقلة', () => {
    // المحرك يقترح ماتًا آخر، والأبيض عنده غيره
    const moves = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1f3', 'f8c5', 'f3f7'];
    const lines: PositionLines[] = moves.map((uci) => [{ score: { cp: 0 }, pv: [uci] }]);
    lines[6] = [{ score: { mate: 1 }, pv: ['c4f7'] }];
    lines.push([]);
    expect(classifyGame(moves, lines).at(-1)).toMatchObject({ label: 'best', loss: 0 });
  });

  it('التعادل بالتكرار 50% حتى لو المحرك يشوف الموقف كاسبًا', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const moves = [...shuffle, ...shuffle];
    const lines: PositionLines[] = moves.map((uci) => [{ score: { cp: 0 }, pv: [uci] }]);
    // قبل آخر نقلة: الأسود كاسب جدًا وعنده غير التكرار
    lines[7] = [{ score: { cp: 900 }, pv: ['e7e5'] }];
    lines.push([{ score: { cp: 900 }, pv: ['e2e4'] }]);
    const last = classifyGame(moves, lines).at(-1);
    expect(last?.loss).toBeCloseTo(winChance({ cp: 900 }) - 50, 5);
    expect(last?.label).toBe('blunder');
  });
});

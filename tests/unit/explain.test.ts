import { describe, expect, it } from 'vitest';
import { explainMistake } from '../../src/coach/explain';
import { Scene } from '../../src/engine/scene';
import type { EngineLine, Score } from '../../src/engine/stockfish/lines';

type Line = [score: Score, pv: string];
const lineOf = ([score, pv]: Line): EngineLine => ({ score, pv: pv.split(' ') });

/** يرمي خطأ إذا فيه نقلة غير قانونية، فلا ينجح اختبار «لا يظهر» بسبب موقف خربان. */
function play(fen: string, moves: string): Scene {
  let scene = new Scene(fen);
  for (const uci of moves.split(' ')) {
    const next = scene.after(uci);
    if (!next) throw new Error(`نقلة غير قانونية في الاختبار: ${uci} في ${scene.fen}`);
    scene = next;
  }
  return scene;
}

/** موقف قبل النقلة، والنقلة الملعوبة، وخط الأفضل، وخط رد الخصم. */
function explain(position: string, uci: string, best: Line, reply: Line | null) {
  const fenBefore = `${position} - - 0 1`;
  play(fenBefore, best[1]);
  const after = play(fenBefore, uci);
  if (reply) play(after.fen, reply[1]);
  return explainMistake({
    fenBefore,
    uci,
    before: [lineOf(best)],
    after: reply ? [lineOf(reply)] : [],
  });
}
const cp = (value: number): Score => ({ cp: value });

describe('تركت قطعة بلا حماية', () => {
  const KNIGHT = '6k1/5ppp/5b2/8/3N4/8/5PPP/6K1 w';
  const SAVES: Line = [cp(0), 'd4f3 f6b2 g2g3'];
  const LOSES: Line = [cp(300), 'f6d4 g1f1 d4b2'];

  it('للأبيض', () => {
    expect(explain(KNIGHT, 'h2h3', SAVES, LOSES)).toEqual({
      kind: 'hung-piece',
      text: 'حصانك على d4 مكشوف. فيله على f6 يقدر ياخذه، وما عندك قطعة ترد.',
      focus: ['d4'],
    });
  });

  it('للأسود، والقلعة مؤنثة', () => {
    const fen = '6k1/5ppp/8/8/1r6/3N4/5PPP/6K1 b';
    const best: Line = [cp(200), 'b4b3 g1f1 h7h6'];
    expect(explain(fen, 'g8f8', best, [cp(300), 'd3b4 f8e7 g1f1'])).toEqual({
      kind: 'hung-piece',
      text: 'قلعتك على b4 مكشوفة. حصانه على d3 يقدر ياخذها، وما عندك قطعة ترد.',
      focus: ['b4'],
    });
  });

  it('نقلتها أنت إلى مربع مكشوف، وأخذت بيدقًا: ما زالت خسارة', () => {
    const fen = '6k1/5ppp/5b2/8/3p4/5N2/5PPP/6K1 w';
    const best: Line = [cp(0), 'g1f1 g8f8 f1e2'];
    const found = explain(fen, 'f3d4', best, [cp(200), 'f6d4 g1f1 d4b2']);
    expect(found).toMatchObject({ kind: 'hung-piece', focus: ['d4'] });
  });

  it.each<[string, string, string, Line, Line | null]>([
    [
      'محمية، والتبادل متكافئ',
      '6k1/5ppp/5b2/8/3N4/4P3/5PPP/6K1 w',
      'h2h3',
      SAVES,
      [cp(0), 'f6d4 e3d4 g8f8'],
    ],
    [
      'يهاجمها بيدق وهي محمية: خسارة، لكنها ليست بلا حماية',
      '6k1/5ppp/8/2p5/3N4/4P3/5PPP/6K1 w',
      'h2h3',
      [cp(0), 'd4f3 g8f8 g1f1'],
      [cp(200), 'c5d4 e3d4 g8f8'],
    ],
    [
      'ترجع أكثر منها في نفس الخط',
      '2r3k1/5pp1/5b1p/8/3N4/8/5PPP/2R3K1 w',
      'g1f1',
      [cp(100), 'd4e2 c8e8 h2h3'],
      [cp(-100), 'f6d4 c1c8 g8h7 c8c7'],
    ],
    ['ضايعة حتى مع أفضل نقلة', KNIGHT, 'h2h3', [cp(-300), 'g1f1 f6d4 f1e2'], LOSES],
    [
      'أخذت مثلها قبلها: تبادل',
      '6k1/5ppp/4p3/3n4/8/2N5/5PPP/6K1 w',
      'c3d5',
      [cp(50), 'c3e4 g8f8 g1f1'],
      [cp(0), 'e6d5 g1f1 g8f8'],
    ],
    [
      'بيدق فقط',
      '6k1/5ppp/5b2/8/3P4/8/5PPP/6K1 w',
      'h2h3',
      [cp(100), 'g1f1 g8f8 f1e2'],
      [cp(50), 'f6d4 g1f1 d4b2'],
    ],
    [
      'فاتك مكسب أكبر منها (تضحية تكسب الوزير)، فهو السبب لا الفيل',
      '3q1Bk1/5pp1/7p/8/8/3B4/3Q1PPP/6K1 w',
      'h2h3',
      [cp(900), 'd3h7 g8h7 d2d8 h7g6 d8d3'],
      [cp(200), 'g8f8 g1f1 f8e8'],
    ],
    ['خط المحرك مقطوع في نص التبادل', KNIGHT, 'h2h3', SAVES, [cp(300), 'f6d4']],
    ['انتهت المباراة بعدها', KNIGHT, 'h2h3', SAVES, null],
  ])('لا يظهر: %s', (_, fen, uci, best, reply) => {
    expect(explain(fen, uci, best, reply)).toBeNull();
  });
});

describe('فاتك أكل مجاني', () => {
  const QUEEN = '6k1/5ppp/1q6/3N4/8/8/5PPP/6K1 w';
  const TAKES: Line = [cp(800), 'd5b6 g8f8 g1f1'];
  const QUIET: Line = [cp(0), 'b6d8 g1f1 g8f8'];

  it('للأبيض وللأسود', () => {
    expect(explain(QUEEN, 'h2h3', TAKES, QUIET)).toEqual({
      kind: 'missed-capture',
      text: 'وزيره على b6 كان بلا حماية، وتقدر تاخذه بحصانك على d5.',
      focus: ['b6'],
    });
    const rook = '6k1/5ppp/8/4b3/8/8/1R3PPP/6K1 b';
    const best: Line = [cp(500), 'e5b2 g1f1 g8f8'];
    expect(explain(rook, 'h7h6', best, [cp(100), 'b2b8 g8h7 b8b7'])).toEqual({
      kind: 'missed-capture',
      text: 'قلعته على b2 كانت بلا حماية، وتقدر تاخذها بفيلك على e5.',
      focus: ['b2'],
    });
  });

  it.each<[string, string, string, Line, Line]>([
    [
      'محمية ببيدق، حتى لو الأكل كاسب',
      '6k1/p4ppp/1q6/3N4/8/8/5PPP/6K1 w',
      'h2h3',
      [cp(500), 'd5b6 a7b6 g1f1 g8f8'],
      QUIET,
    ],
    [
      'محمية بقطعة مربوطة: ما نقول «بلا حماية» وفيه قطعة جنبها',
      '4k3/4b3/3n4/8/8/B7/5PPP/4R1K1 w',
      'h2h3',
      [cp(500), 'a3d6 e8f7 g1f1'],
      [cp(300), 'e8f7 g1f1 f7f6'],
    ],
    ['خط المحرك مقطوع', QUEEN, 'h2h3', [cp(800), 'd5b6'], QUIET],
    [
      'أخذتها بقطعة ثانية',
      '6k1/5ppp/1q6/3N4/3B4/8/5PPP/6K1 w',
      'd4b6',
      TAKES,
      [cp(-800), 'g8f8 g1f1 f8e8'],
    ],
    [
      'بعدها ياخذ منك مثلها',
      '3r2k1/5ppp/1q6/3N4/8/8/5PPP/3Q2K1 w',
      'd5c3',
      [cp(100), 'd5b6 d8d1'],
      [cp(0), 'd8d1 c3d1 b6b2'],
    ],
    [
      'نقلتك خسّرتك وزيرًا محميًا، وهو أكبر من الحصان الذي فاتك',
      '6k1/5ppp/1n6/2pN4/8/4P3/3Q1PPP/6K1 w',
      'd2d4',
      [cp(900), 'd5b6 g8f8 g1f1'],
      [cp(900), 'c5d4 e3d4 b6d5 g1f1 d5f6'],
    ],
    [
      'بيدق مجاني فقط',
      '6k1/5ppp/1p6/3N4/8/8/5PPP/6K1 w',
      'h2h3',
      [cp(400), 'd5b6 g8f8 g1f1'],
      [cp(-300), 'b6b5 g1f1 g8f8'],
    ],
  ])('لا يظهر: %s', (_, fen, uci, best, reply) => {
    expect(explain(fen, uci, best, reply)).toBeNull();
  });
});

describe('فاتك كش مات', () => {
  const BACK_RANK = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w';
  const LADDER = '1r4k1/8/8/8/8/r7/8/6K1 b';

  it('في نقلة، وفي نقلتين', () => {
    const quiet: Line = [cp(-500), 'h7h6 g1h2 g8h7'];
    expect(explain(BACK_RANK, 'h2h3', [{ mate: 1 }, 'a1a8'], quiet)).toEqual({
      kind: 'missed-mate',
      text: 'كان عندك كش مات في نقلة وحدة: القلعة إلى a8.',
      focus: ['g8'],
    });
    const best: Line = [{ mate: 2 }, 'b8b2 g1f1 a3a1'];
    expect(explain(LADDER, 'g8g7', best, [cp(-900), 'g1f2 g7f6 f2e2'])).toEqual({
      kind: 'missed-mate',
      text: 'كان عندك كش مات في نقلتين، وأولها القلعة إلى b2.',
      focus: ['g1'],
    });
  });

  it.each<[string, string, string, Line, Line]>([
    [
      'ما زال عندك كش مات بعد نقلتك',
      LADDER,
      'g8g7',
      [{ mate: 2 }, 'b8b2 g1f1 a3a1'],
      [{ mate: -2 }, 'g1f2 b8b2 f2e1'],
    ],
    [
      'خط المحرك لا يصل للمات، فلا نثبته',
      LADDER,
      'g8g7',
      [{ mate: 2 }, 'b8b2 g1f1'],
      [cp(-900), 'g1f2 g7f6 f2e2'],
    ],
    [
      'تقييم عالٍ بدون مات',
      BACK_RANK,
      'h2h3',
      [cp(900), 'a1a7 g8f8 g1f1'],
      [cp(-500), 'h7h6 g1h2 g8h7'],
    ],
  ])('لا يظهر: %s', (_, fen, uci, best, reply) => {
    expect(explain(fen, uci, best, reply)).toBeNull();
  });
});

describe('سمحت بكش مات', () => {
  const GUARD = '6k1/5ppp/8/4B3/8/8/r4PPP/6K1 w';
  const HOLDS: Line = [cp(-200), 'e5c3 g8f8 h2h3'];

  it('للأبيض، والمربع هو ملكك', () => {
    expect(explain(GUARD, 'e5c7', HOLDS, [{ mate: 1 }, 'a2a1'])).toEqual({
      kind: 'allowed-mate',
      text: 'سمحت لخصمك بكش مات في نقلة وحدة: القلعة إلى a1.',
      focus: ['g1'],
    });
  });

  it('للأسود، في نقلتين', () => {
    const fen = '6k1/8/R7/8/8/8/1R6/6K1 b';
    // الملك يرجع للصف الأخير، والقلعتان تسلّمانه
    const best: Line = [cp(-800), 'g8g7 g1f1 g7h7'];
    expect(explain(fen, 'g8f8', best, [{ mate: 2 }, 'b2b7 f8g8 a6a8'])).toEqual({
      kind: 'allowed-mate',
      text: 'سمحت لخصمك بكش مات في نقلتين، وأولها القلعة إلى b7.',
      focus: ['f8'],
    });
  });

  it.each<[string, Line, Line]>([
    ['كان قادمًا مهما لعبت', [{ mate: -1 }, 'e5c3 a2a1 c3a1'], [{ mate: 1 }, 'a2a1']],
    ['خط المحرك لا ينتهي بمات على الرقعة', HOLDS, [{ mate: 4 }, 'a2a8 h2h3 g8f8']],
  ])('لا يظهر: %s', (_, best, reply) => {
    expect(explain(GUARD, 'e5c7', best, reply)).toBeNull();
  });
});

describe('فاتتك شوكة', () => {
  const ROYAL = 'r3k3/pp3ppp/8/3N4/8/8/5PPP/6K1 w';
  const FORKS: Line = [cp(500), 'd5c7 e8d7 c7a8 b7b6'];
  const QUIET: Line = [cp(0), 'e8d7 d5e3 d7c6'];

  it('حصان على ملك وقلعة، وحصان أسود على وزير وقلعة', () => {
    expect(explain(ROYAL, 'h2h3', FORKS, QUIET)).toEqual({
      kind: 'missed-fork',
      text: 'فاتتك شوكة: الحصان إلى c7 يهاجم ملكه على e8 وقلعته على a8.',
      focus: ['e8', 'a8'],
    });
    const fen = '6k1/5ppp/8/8/3n4/8/5PPP/R3Q1K1 b';
    const best: Line = [cp(400), 'd4c2 e1e7 c2a1 e7b7'];
    expect(explain(fen, 'h7h6', best, [cp(900), 'e1e8 g8h7 a1a7'])).toMatchObject({
      kind: 'missed-fork',
      text: 'فاتتك شوكة: الحصان إلى c2 يهاجم وزيره على e1 وقلعته على a1.',
    });
  });

  it.each<[string, string, string, Line, Line]>([
    [
      'المربع محروس، والحصان ينوكل',
      'r2qk3/pp3ppp/8/3N4/8/8/5PPP/6K1 w',
      'h2h3',
      [cp(-300), 'd5c7 d8c7 g1f1 c7c1'],
      [cp(600), 'd8d5 g1h2 d5d2'],
    ],
    ['قطعة وحدة فقط', '4k3/pp3ppp/8/3N4/8/8/5PPP/6K1 w', 'h2h3', FORKS, QUIET],
    ['المحرك ما يكسب منها شيئًا', ROYAL, 'h2h3', [cp(50), 'd5c7 e8d7 c7b5 a7a6'], QUIET],
    [
      'كانت تهاجم الاثنين قبل النقلة، فهي ليست جديدة',
      'r3k3/ppN2ppp/8/8/8/8/5PPP/6K1 w',
      'h2h3',
      [cp(500), 'c7a8 b7b6 g1f1'],
      [cp(0), 'e8d7 c7a8 b7b6'],
    ],
  ])('لا يظهر: %s', (_, fen, uci, best, reply) => {
    expect(explain(fen, uci, best, reply)?.kind).not.toBe('missed-fork');
  });
});

describe('فاتك هجوم على قطعة أغلى', () => {
  const QUEEN = '6k1/5ppp/1q6/8/8/4N3/5PPP/6K1 w';
  const CHASES: Line = [cp(100), 'e3d5 b6d8 g1f1'];
  const QUIET: Line = [cp(50), 'b6b2 g1h2 b2d4'];

  it('جملة الصورة المرجعية نفسها، والقلعة مؤنثة للأسود', () => {
    expect(explain(QUEEN, 'h2h3', CHASES, QUIET)).toEqual({
      kind: 'missed-attack',
      text: 'وزيره على b6. لو نقلت الحصان إلى d5، تهجم عليه ويضطر يهرب.',
      focus: ['b6'],
    });
    const fen = '6k1/5ppp/3b4/8/8/8/5PPP/4R1K1 b';
    const best: Line = [cp(-100), 'd6b4 e1b1 b4a5'];
    expect(explain(fen, 'h7h6', best, [cp(300), 'e1e8 g8h7 e8d8'])).toMatchObject({
      text: 'قلعته على e1. لو نقلت الفيل إلى b4، تهجم عليها وتضطر تهرب.',
    });
  });

  it('إذا ما هربت: «وتكسبه»', () => {
    const wins: Line = [cp(600), 'e3d5 h7h6 d5b6 g8f8'];
    expect(explain(QUEEN, 'h2h3', wins, QUIET)?.text).toBe(
      'وزيره على b6. لو نقلت الحصان إلى d5، تهجم عليه وتكسبه.',
    );
  });

  it.each<[string, string, string, Line, Line]>([
    ['خصمك يتجاهله بدون خسارة', QUEEN, 'h2h3', [cp(100), 'e3d5 g8f8 d5c3'], QUIET],
    [
      'المربع محروس',
      '6k1/5ppp/1q2p3/8/8/4N3/5PPP/6K1 w',
      'h2h3',
      [cp(-300), 'e3d5 b6d8 d5c3'],
      QUIET,
    ],
    [
      'فيلك يهاجمه من قبل',
      '6k1/5ppp/1q6/8/3B4/4N3/5PPP/6K1 w',
      'h2h3',
      [cp(700), 'e3d5 b6d8 g1f1'],
      [cp(100), 'b6b1 g1h2 b1b2'],
    ],
    [
      'قطعة بنفس القيمة',
      '6k1/5ppp/1n6/8/8/4N3/5PPP/6K1 w',
      'h2h3',
      [cp(50), 'e3d5 b6c8 g1f1'],
      [cp(0), 'b6c8 g1h2 g8f8'],
    ],
    [
      'نقلتك خسّرتك بيدقًا، فالسبب غيره',
      '6k1/5ppp/1q6/8/8/1P2N3/5PPP/6K1 w',
      'h2h3',
      CHASES,
      [cp(200), 'b6b3 g1h2 b3b2'],
    ],
    [
      'نقلتك هاجمته بحصان ثانٍ',
      '6k1/5ppp/1q6/8/8/2N1N3/5PPP/6K1 w',
      'c3a4',
      CHASES,
      [cp(50), 'b6b8 g1f1 g8f8'],
    ],
  ])('لا يظهر: %s', (_, fen, uci, best, reply) => {
    expect(explain(fen, uci, best, reply)).toBeNull();
  });
});

it('أفضل نقلة لا يُشرح لها خطأ، وخط غير قانوني لا يثبت شيئًا', () => {
  const fen = '6k1/5ppp/5b2/8/3N4/8/5PPP/6K1 w';
  const quiet: Line = [cp(0), 'g8f8 g1f1 f8e8'];
  expect(explain(fen, 'd4f3', [cp(0), 'd4f3 g8f8 g1f1'], quiet)).toBeNull();
  const broken = (best: Line, reply: Line) =>
    explainMistake({
      fenBefore: `${fen} - - 0 1`,
      uci: 'h2h3',
      before: [lineOf(best)],
      after: [lineOf(reply)],
    });
  expect(broken([cp(0), 'd4d8 g8f8'], quiet)).toBeNull();
  expect(broken([cp(0), 'd4f3 f6b2 g2g3'], [cp(300), 'f6d4 a1a8 d4b2'])).toBeNull();
});

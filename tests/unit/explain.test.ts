import { describe, expect, it } from 'vitest';
import { explainMistake } from '../../src/coach/explain';
import { factsOf } from '../../src/coach/facts';
import { reviewGame } from '../../src/coach/gameReview';
import { strongestReply } from '../../src/coach/material';
import { reportWords } from '../../src/coach/reportWords';
import { Scene } from '../../src/engine/scene';
import type { EngineLine, Score } from '../../src/engine/stockfish/lines';
import { linesOf as savedLines, USER_A, USER_B } from '../games';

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
  // «... w k» فيه حق التبييت
  const fenBefore = position.split(' ').length > 2 ? `${position} - 0 1` : `${position} - - 0 1`;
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

/** جملة أقوى رد وحدها، بلا بحث عن سبب. */
function strongest(position: string, uci: string, best: Line, reply: Line): string | null {
  const fenBefore = `${position}${position.split(' ').length > 2 ? '' : ' -'} - 0 1`;
  play(play(fenBefore, uci).fen, reply[1]);
  const facts = factsOf({ fenBefore, uci, before: [lineOf(best)], after: [lineOf(reply)] });
  const found = facts && strongestReply(facts);
  return found && reportWords(found);
}

/**
 * ما يظهر بدل القالب في كل موقف يشبهه ولا يصح أن يظهر فيه: سبب آخر صحيح، أو أقوى رد.
 * null: انتهت المباراة بالنقلة.
 */
const INSTEAD: Record<string, string | null> = {
  'محمية، والتبادل متكافئ': 
    'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك، وتقدر ترد.',
  'يهاجمها بيدق وهي محمية: خسارة، لكنها ليست بلا حماية': 
    'حصانك على d4 ياخذه بيدقه على c5. تقدر ترد، لكنك تخسر أكثر مما تاخذ.',
  'ترجع أكثر منها في نفس الخط': 
    'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك.',
  'ضايعة حتى مع أفضل نقلة': 
    'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك.',
  'أخذت مثلها قبلها: تبادل': 
    'أقوى رد لخصمك: البيدق إلى d5، وياخذ حصانك.',
  // البيدق سبب أيضًا، وليس قطعة
  'بيدق فقط': 'خسرت بيدقك على d4.',
  'فاتك مكسب أكبر منها (تضحية تكسب الوزير)، فهو السبب لا الفيل': 
    'فاتك مكسب: الفيل إلى h7، وبعدها تاخذ وزيره على d8، وتكسب أكثر مما تخسر.',
  'خط المحرك مقطوع في نص التبادل': 
    'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك.',
  'انتهت المباراة بعدها': null,
  'محمية ببيدق، حتى لو الأكل كاسب': 
    'فاتك مكسب: تاخذ وزيره على b6 بحصانك على d5، وتكسب أكثر مما تخسر.',
  'محمية بقطعة مربوطة: ما نقول «بلا حماية» وفيه قطعة جنبها': 
    'فاتك مكسب: تاخذ حصانه على d6 بفيلك على a3.',
  'خط المحرك مقطوع': 
    'أقوى رد لخصمك: الوزير إلى d8.',
  'أخذتها بقطعة ثانية': 
    'أقوى رد لخصمك: الملك إلى f8.',
  'بعدها ياخذ منك مثلها': 
    'أقوى رد لخصمك: القلعة إلى d1، كش وتاخذ وزيرك، وتقدر ترد.',
  'نقلتك خسّرتك وزيرًا محميًا، وهو أكبر من الحصان الذي فاتك': 
    'وزيرك على d4 ياخذه بيدقه على c5. تقدر ترد، لكنك تخسر أكثر مما تاخذ.',
  'بيدق مجاني فقط': 'فاتك بيدق مجاني على b6.',
  'ما زال عندك كش مات بعد نقلتك': 
    'أقوى رد لخصمك: الملك إلى f2.',
  'خط المحرك لا يصل للمات، فلا نثبته': 
    'أقوى رد لخصمك: الملك إلى f2.',
  'تقييم عالٍ بدون مات': 
    'أقوى رد لخصمك: البيدق إلى h6.',
  'كان قادمًا مهما لعبت': 
    'أقوى رد لخصمك: القلعة إلى a1، كش مات.',
  'خط المحرك لا ينتهي بمات على الرقعة': 
    'أقوى رد لخصمك: القلعة إلى a8.',
  'المربع محروس، والحصان ينوكل': 'لاحظ: بيدق من حماية ملكك تحرّك من h2.',
  'قطعة وحدة فقط': 
    'أقوى رد لخصمك: الملك إلى d7.',
  'المحرك ما يكسب منها شيئًا': 
    'أقوى رد لخصمك: الملك إلى d7.',
  'كانت تهاجم الاثنين قبل النقلة، فهي ليست جديدة': 
    'أقوى رد لخصمك: الملك إلى d7.',
  'خصمك يتجاهله بدون خسارة': 'لاحظ: بيدق من حماية ملكك تحرّك من h2.',
  'المربع محروس': 'لاحظ: بيدق من حماية ملكك تحرّك من h2.',
  'فيلك يهاجمه من قبل': 'لاحظ: بيدق من حماية ملكك تحرّك من h2.',
  'قطعة بنفس القيمة': 
    'أقوى رد لخصمك: الحصان إلى c8.',
  'نقلتك خسّرتك بيدقًا، فالسبب غيره': 'خسرت بيدقك على b3، وموقفك صار أضعف كمان.',
  'نقلتك هاجمته بحصان ثانٍ': 'أقوى رد لخصمك: الوزير إلى b8.',
};
const textOf = (found: ReturnType<typeof explain>) => found?.text ?? null;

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
  ])('لا يظهر: %s', (name, fen, uci, best, reply) => {
    expect(textOf(explain(fen, uci, best, reply))).toBe(INSTEAD[name]);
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
  ])('لا يظهر: %s', (name, fen, uci, best, reply) => {
    expect(textOf(explain(fen, uci, best, reply))).toBe(INSTEAD[name]);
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

  it('مات في نقلة: يُذكر حتى لو ما زال عندك مات أبعد', () => {
    const still: Line = [{ mate: -3 }, 'h7h6 a1a7 g8h7 a7a8'];
    expect(explain(BACK_RANK, 'h2h3', [{ mate: 1 }, 'a1a8'], still)?.text).toBe(
      'كان عندك كش مات في نقلة وحدة: القلعة إلى a8.',
    );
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
  ])('لا يظهر: %s', (name, fen, uci, best, reply) => {
    expect(textOf(explain(fen, uci, best, reply))).toBe(INSTEAD[name]);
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
  ])('لا يظهر: %s', (name, best, reply) => {
    expect(textOf(explain(GUARD, 'e5c7', best, reply))).toBe(INSTEAD[name]);
  });
});

describe('جمود وأنت متقدم', () => {
  const FEN = '7k/8/5K2/8/8/8/6Q1/8 w';
  const TEXT = 'خصمك ما بقى له ولا نقلة وهو مو في كش، فصارت جمود وتعادل.';

  it('يُذكر قبل أي سبب ثانٍ، حتى المات الذي فاتك، والمربع هو ملكه', () => {
    expect(explain(FEN, 'g2g6', [cp(900), 'g2h1 h8g8 h1b7'], null)).toEqual({
      kind: 'stalemated',
      text: TEXT,
      focus: ['h8'],
    });
    expect(explain(FEN, 'g2g6', [{ mate: 1 }, 'g2g7'], null)?.kind).toBe('stalemated');
    const black = '8/6q1/8/8/8/5k2/8/7K b';
    expect(explain(black, 'g7g3', [cp(900), 'g7h8 h1g1 h8b2'], null)?.text).toBe(TEXT);
  });

  it.each<[string, string, string, Line, Line | null]>([
    ['كنت خسران: التعادل أنقذك', FEN, 'g2g6', [cp(-300), 'g2h1 h8g8 h1b7'], null],
    ['الموقف متعادل أصلًا', FEN, 'g2g6', [cp(20), 'g2h1 h8g8 h1b7'], null],
    ['في كش: مات وليس جمودًا', '7k/8/6K1/8/8/8/1Q6/8 w', 'b2b8', [cp(900), 'b2c3 h8g8 c3c8'], null],
    ['بقيت له نقلة بيدق', '7k/p7/5K2/8/8/8/6Q1/8 w', 'g2g6', [cp(900), 'g2h1 h8g8 h1b7'], [cp(-900), 'a7a6 g6g7']],
  ])('لا يظهر: %s', (_, fen, uci, best, reply) => {
    expect(explain(fen, uci, best, reply)?.kind).not.toBe('stalemated');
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
  ])('لا يظهر: %s', (name, fen, uci, best, reply) => {
    expect(textOf(explain(fen, uci, best, reply))).toBe(INSTEAD[name]);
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
  ])('لا يظهر: %s', (name, fen, uci, best, reply) => {
    expect(textOf(explain(fen, uci, best, reply))).toBe(INSTEAD[name]);
  });
});

describe('تبادل خاسر', () => {
  it('مثال البلاغ: ترك الوزير للفيل، والرد موجود لكنه خاسر', () => {
    // خطوط Stockfish الحقيقية لهذا الموقف بعمق 12
    const fen = 'r2qkbnr/3ppppp/b7/1Q1P4/4P2P/p1P3P1/PP3P2/RNB1K1NR w';
    const best: Line = [cp(-57), 'b5b3 g8f6 b1a3 f6e4 b3c2 e4f6 c3c4 e7e6 a3b5 a6b5'];
    const reply: Line = [cp(637), 'a6b5 a3b5 d8b8 a2a4 e7e5 d5d6 f8d6 g1h3 f7f6 b5d6'];
    expect(explain(fen, 'b1a3', best, reply)).toEqual({
      kind: 'losing-trade',
      text: 'وزيرك على b5 ياخذه فيله على a6. تقدر ترد، لكنك تخسر أكثر مما تاخذ.',
      focus: ['b5'],
    });
  });

  it('للأسود، وقلعة بقلعة وبيدق لا تكفي', () => {
    const fen = '6k1/5ppp/2p5/3r4/4N3/2N5/5PPP/6K1 b';
    const best: Line = [cp(300), 'd5d4 g1f1 g8f8'];
    expect(explain(fen, 'h7h6', best, [cp(600), 'c3d5 c6d5 e4c3 d5d4'])).toMatchObject({
      kind: 'losing-trade',
      text: 'قلعتك على d5 ياخذها حصانه على c3. تقدر ترد، لكنك تخسر أكثر مما تاخذ.',
    });
  });

  const DEFENDED = '3r2k1/5ppp/5b2/8/3N4/4P3/5PPP/3R2K1 w';
  const SAVES: Line = [cp(0), 'd4f3 d8d1 f3e1 g8f8'];
  it('ردك ينوكل أيضًا: التبادل كله على المربع نفسه', () => {
    // فيل بفيل، ثم حصان بقلعة خلفها بيدق
    const fen = '1r4k1/3b1ppp/8/1B6/8/2N5/5PPP/6K1 w';
    const best: Line = [cp(0), 'b5d3 g8f8 g1f1'];
    const reply: Line = [cp(500), 'd7b5 c3b5 b8b5 g1f1 g8f8'];
    expect(explain(fen, 'h2h3', best, reply)).toMatchObject({
      kind: 'losing-trade',
      text: 'فيلك على b5 ياخذه فيله على d7. تقدر ترد، لكنك تخسر أكثر مما تاخذ.',
    });
  });

  it.each<[string, string, string, Line, Line, string]>([
    [
      'تبديل وزيرين متكافئ، والخسارة حصان في مكان ثانٍ',
      'rnbqkb1r/pp1pp1pp/4P3/2p5/2B2n2/5P2/PPP3PP/RNBQK2R b KQkq',
      'd7e6',
      [cp(0), 'f4g2 e1f2 g2h4 b1c3 d7e6 d1d8 e8d8 c1f4 d8e8 c3b5'],
      [cp(500), 'd1d8 e8d8 c1f4 d8e8 b1c3 a7a6 e1c1 b7b5 c4d3'],
      'حصانك على f4 كان مهدد من فيله على c1، وما عالجته.',
    ],
    [
      'تبادل متكافئ، والخسارة حصلت بعده في الخط',
      '6k1/5ppp/5b2/8/3N4/4P3/r4PPP/1R4K1 w',
      'h2h3',
      [cp(0), 'd4f3 f6e7 g1f1'],
      [cp(500), 'f6d4 e3d4 g7g6 d4d5 a2b2 g1f1 b2b1 f1e2 b1b2'],
      'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك، وتقدر ترد.',
    ],
    [
      'ما عندك رد: قالب «مكشوف» أدق',
      '6k1/5ppp/5b2/8/3Q4/8/5PPP/6K1 w',
      'h2h3',
      [cp(500), 'd4e3 f6b2 g2g3'],
      [cp(500), 'f6d4 g1f1 d4b2'],
      'وزيرك على d4 مكشوف. فيله على f6 يقدر ياخذه، وما عندك قطعة ترد.',
    ],
    [
      'خسارة بيدق واحد في التبادل',
      '6k1/5ppp/5b2/4p3/3N4/4P3/5PPP/6K1 w',
      'd4f5',
      [cp(0), 'd4f3 e5e4 f3d2 f6e5'],
      [cp(90), 'g7g6 f5h6 g8g7 h6g4'],
      'أقوى رد لخصمك: البيدق إلى g6.',
    ],
    [
      'تضحية ترجع في نفس الخط',
      'r5k1/5pp1/7p/2p5/3N4/4P3/5PPP/R5K1 w',
      'h2h3',
      [cp(-200), 'd4f3 a8a1 f3e1 g8h7'],
      [cp(-200), 'c5d4 e3d4 g8h7 a1a8 h7g6'],
      'أقوى رد لخصمك: البيدق إلى d4، وياخذ حصانك، وتقدر ترد.',
    ],
    [
      'خاسر حتى مع أفضل نقلة',
      DEFENDED,
      'h2h3',
      [cp(-300), 'g1f1 f6d4 e3d4 d8d4 d1d4 g8f8'],
      [cp(300), 'f6d4 e3d4 d8d4 d1d4 g8f8'],
      'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك، وتقدر ترد.',
    ],
    ['خط المحرك مقطوع في نص التبادل', DEFENDED, 'h2h3', SAVES, [cp(300), 'f6d4 e3d4'], 'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك، وتقدر ترد.'],
  ])('مواقف تشبهه: %s', (_, fen, uci, best, reply, text) => {
    expect(textOf(explain(fen, uci, best, reply))).toBe(text);
  });
});

describe('تركت التهديد', () => {
  /** البيدق على e5 يهدد الحصان f6 المحمي بالفيل، ونقلتك تعطيه بيدقًا قبلها. */
  const FEN = '6k1/p3bp1p/5n2/4P1p1/8/5N2/5PPP/6K1 b';
  const SAVES: Line = [cp(50), 'f6h5 g2g3 h5g7'];
  const TAKES: Line = [cp(400), 'f3g5 h7h6 e5f6 e7f6 g5e4 f6g7'];

  it('المحرك ياخذها بعد نقلة، وتثبت الخسارة بعد أن يهدأ الخط', () => {
    expect(explain(FEN, 'a7a6', SAVES, TAKES)).toEqual({
      kind: 'ignored-threat',
      text: 'حصانك على f6 كان مهدد من بيدقه على e5، وما عالجته.',
      focus: ['f6'],
    });
  });

  it('من مباراتي المستخدم: 8...g5 و24.Qb3', () => {
    const textAt = (game: typeof USER_A, name: string) =>
      reviewGame(game.moves, savedLines(game), game.playerColor).mine.find(
        ({ n, san }) => `${n}.${san}` === name,
      )?.explanation?.text;
    expect(textAt(USER_A, '8.g5')).toBe('حصانك على f6 كان مهدد من بيدقه على e5، وما عالجته.');
    // أقوى رد له 24...Qxf6، وثاني خط قريب منه ياخذ القلعة ويثبت الخسارة
    expect(textAt(USER_B, '24.Qb3')).toBe('قلعتك على d1 كانت مهددة من فيله على g4، وما عالجتها.');
  });

  /** فيله على g4 يهدد القلعة d1. أفضل رد غيره، وأخذها ثاني خط. */
  const secondLine = (second: Line) => {
    const fenBefore = '3r2k1/5ppp/8/8/6b1/3P4/P4PPP/3R2K1 w - - 0 1';
    const uci = 'a2a3';
    const best: Line = [cp(0), 'f2f3 g4f5 d3d4'];
    const strongest: Line = [cp(300), 'g7g6 a3a4 g8g7'];
    play(fenBefore, best[1]);
    const after = play(fenBefore, uci);
    for (const [, pv] of [strongest, second]) play(after.fen, pv);
    const [before, lines] = [[lineOf(best)], [lineOf(strongest), lineOf(second)]];
    return explainMistake({ fenBefore, uci, before, after: lines });
  };
  it('ثاني خط للمحرك: يُقبل فقط إذا كان قريبًا من الأفضل، ويبدأ بأخذ القطعة', () => {
    const taking = 'g4d1 g1f1 d1c2 f1e2';
    expect(secondLine([cp(290), taking])?.kind).toBe('ignored-threat');
    expect(secondLine([cp(100), taking])?.kind).toBe('reply');
    expect(secondLine([cp(290), 'h7h6 a3a4 g4d1 g1f1 d1c2 f1e2'])?.kind).toBe('reply');
  });

  it.each<[string, string, string, Line, Line, string]>([
    [
      'نقلتك هي التي كشفتها، وما كان فيه تهديد',
      '6k1/5pp1/4b2p/8/8/8/5PPP/4R1K1 b',
      'f7f5',
      [cp(0), 'g8f8 g1f1 f8e7'],
      [cp(300), 'e1e6 g8f7 e6e1 g7g5'],
      'فيلك على e6 مكشوف. قلعته على e1 تقدر تاخذه، وما عندك قطعة ترد.',
    ],
    [
      'أفضل نقلة تخسرها أيضًا',
      FEN,
      'a7a6',
      [cp(-400), 'e7d8 e5f6 d8f6 f3e1'],
      TAKES,
      'أقوى رد لخصمك: الحصان إلى g5، وياخذ بيدقك.',
    ],
    [
      'خط المحرك لا ياخذها، فالخسارة لم تثبت',
      FEN,
      'a7a6',
      SAVES,
      [cp(400), 'f3g5 h7h6 g5f3 f6e4'],
      'خسرت بيدقك على g5، وموقفك صار أضعف كمان.',
    ],
    [
      'ياخذها وترجع مثلها بعدها',
      '3r2k1/p3bp1p/5n2/4P1p1/8/5N2/5PPP/3R2K1 b',
      'a7a6',
      SAVES,
      [cp(100), 'd1d8 e7d8 e5f6 d8f6 f3g5 f6g5 g2g3 g5f6'],
      'أقوى رد لخصمك: القلعة إلى d8، كش وتاخذ قلعتك، وتقدر ترد.',
    ],
    [
      'حميتها بنقلتك',
      '6k1/5ppp/8/2b5/3N4/8/4PPPP/6K1 w',
      'e2e3',
      [cp(200), 'd4f3 g8f8 g1f1'],
      [cp(0), 'c5d4 e3d4 g8f8'],
      'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك، وتقدر ترد.',
    ],
    [
      'التهديد تبادل متكافئ',
      '6k1/5ppp/5b2/8/3N4/4P3/5PPP/6K1 w',
      'h2h3',
      [cp(200), 'd4f3 g8f8 g1f1'],
      [cp(0), 'f6d4 e3d4 g8f8'],
      'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك، وتقدر ترد.',
    ],
  ])('مواقف تشبهه: %s', (_, fen, uci, best, reply, text) => {
    expect(textOf(explain(fen, uci, best, reply))).toBe(text);
  });
});

describe('فاتك مكسب', () => {
  it('تُؤكل بعد كل رد، حتى لو تحركت: نذكر مكانها على رقعة اللاعب', () => {
    // الفيل يربط الوزير بالملك، وأكله للفيل ينقله إلى b4 فيؤكل هناك
    const fen = 'r1bqkbnr/pppp1ppp/2n5/8/4P3/2Q5/PPP2PPP/RNB1KBNR b KQkq';
    const best: Line = [cp(600), 'f8b4 c3b4 c6b4 b1a3 g8f6'];
    expect(explain(fen, 'g8f6', best, [cp(-100), 'c3f3 d7d5 e4d5'])).toEqual({
      kind: 'missed-gain',
      text: 'فاتك مكسب: الفيل إلى b4، وبعدها تاخذ وزيره على c3، وتكسب أكثر مما تخسر.',
      focus: ['c3'],
    });
    // كش يصيب الملك، والوزير خلفه
    const skewer = 'r1b5/pp5Q/2p1k3/8/2q1p3/8/1K3PPP/R6R w';
    const wins: Line = [cp(900), 'h7g8 e6e7 g8c4 c8f5 c4b4'];
    expect(explain(skewer, 'g2g4', wins, [cp(0), 'c4d4 b2b1 d4b6 b1c1'])?.text).toBe(
      'فاتك مكسب: الوزير إلى g8، وبعدها تكسب وزيره على c4.',
    );
  });

  it('المكسب ثابت والقطعة تختلف حسب الرد، أو كش: نقول ما يحصل مع أفضل رد', () => {
    const fen = 'r2qkb1r/1Q3ppp/p1npbn2/2p5/4PB2/2N5/PPP2PPP/2KR1BNR b kq';
    const best: Line = [cp(400), 'c6a5 f1b5 a6b5 b7b5 f6d7 c3d5 a8b8 b5a6'];
    expect(explain(fen, 'c6b4', best, [cp(100), 'f4d6 f8d6 d1d6 f6d7 e4e5'])).toMatchObject({
      text: 'فاتك مكسب: الحصان إلى a5، وأفضل رد له يخسّره فيله على f1.',
      focus: ['f1'],
    });
    const check = 'r1b5/pp2Q3/2p5/1k6/2q1p1P1/8/1K3P1P/R2R4 w';
    const wins: Line = [cp(900), 'e7e5 c4d5 d1d5 c6d5 e5e8 b5b6 e8d8 b6b5'];
    expect(explain(check, 'd1d8', wins, [cp(-100), 'c4e2 b2c3 e2f3 c3c2'])?.text).toBe(
      'فاتك مكسب: الوزير إلى e5، وأفضل رد له يخسّره وزيره على c4.',
    );
  });

  it('أكل محمي كاسب، للأسود: قطعتك التي تاخذ وما تخسره', () => {
    const fen = '6k1/5ppp/8/4b3/8/P7/1R3PPP/2B3K1 b';
    const best: Line = [cp(200), 'e5b2 c1b2 g8f8 g1f1'];
    expect(explain(fen, 'h7h6', best, [cp(100), 'b2b8 g8h7 b8b7'])).toEqual({
      kind: 'missed-gain',
      text: 'فاتك مكسب: تاخذ قلعته على b2 بفيلك على e5، وتكسب أكثر مما تخسر.',
      focus: ['b2'],
    });
  });

  it('أول نقلة أكل، والمكسب ثابت مهما رد: نذكر ما أخذته لا ما تبادلتماه بعدها', () => {
    const fen = 'r2qk2r/1Q1n1ppp/3b4/1Bp5/1n2P3/2N5/bPP2PPP/2KR2NR w kq';
    const best: Line = [cp(500), 'b5d7 e8e7 d7h3 e7f6 e4e5 d6e5 d1d8 e5f4'];
    expect(explain(fen, 'c3a2', best, [cp(300), 'a8a2 d1d6 d8g5 c1d1 e8g8'])).toMatchObject({
      text: 'فاتك مكسب: تاخذ حصانه على d7 بفيلك على b5، وتكسب أكثر مما تخسر.',
      focus: ['d7'],
    });
  });

  it('أول نقلة تاخذ بيدقًا ووراءه وزير مضمون: نذكر الوزير لا البيدق', () => {
    const fen = 'r1bq1Bk1/p1p2ppp/1p3n2/4p3/8/P2BpP2/1PP2PPP/R2Q2K1 w';
    const best: Line = [cp(700), 'd3h7 g8h7 d1d8 e3e2 a1e1'];
    const played: Line = [cp(100), 'g8f8 d1e1 h7h5 e1c3 d8e7 e3e4 c7c5'];
    expect(explain(fen, 'f2e3', best, played)).toMatchObject({
      text: 'فاتك مكسب: الفيل إلى h7، وبعدها تاخذ وزيره على d8، وتكسب أكثر مما تخسر.',
      focus: ['d8'],
    });
  });

  it('أول نقلة تاخذ بيدقًا، والوزير يقدر يهرب: نذكر البيدق المضمون فقط', () => {
    const fen = 'r2qr1k1/ppp2ppp/2np1n2/2b1P2b/2BP4/2N2P2/PPP1Q1PP/R1B1K2R b KQ';
    // خط المحرك ياخذ الوزير، لكن 11.Qd1 تنقذه
    const best: Line = [cp(700), 'c6d4 e5f6 e8e2 c3e2 d8f6 e1d1 d4c6 c2c3 c5b6'];
    const played: Line = [cp(300), 'd4c5 e5e4 e1g1 e4f3 e2d3 f3g2 g1g2 e8e5'];
    expect(explain(fen, 'd6e5', best, played)).toMatchObject({
      text: 'فاتك مكسب: تاخذ بيدقه على d4 بحصانك على c6، وتكسب أكثر مما تخسر.',
      focus: ['d4'],
    });
  });

  it('ترقية لا يقدر يمنعها', () => {
    const quiet: Line = [cp(-100), 'g7g6 h3h4 g6h5'];
    const best: Line = [cp(900), 'a7a8q g7g6 g1f1'];
    expect(explain('8/P5k1/8/8/8/8/5PPP/6K1 w', 'h2h3', best, quiet)?.text).toBe(
      'فاتك مكسب: يترقى بيدقك على a7.',
    );
    // القلعة تاخذ البيدق المترقي: لا مكسب ثابت
    const guarded: Line = [cp(0), 'a7a8q g7g6 g1f1'];
    expect(explain('3r4/P5k1/8/8/8/8/5PPP/6K1 w', 'h2h3', guarded, quiet)?.kind).toBe('reply');
  });

  const KNIGHT = '6k1/5ppp/1n6/8/8/3B4/5PPP/R5K1 w';
  it.each<[string, string, string, Line, Line, string]>([
    [
      'للخصم رد ينقذ القطعة وليس في خط المحرك: كش، ثم يهرب الحصان',
      'r6r/pp1k1ppp/1q1p4/3p4/8/2N2P1P/PP1P1P2/R1BQK2R b KQ',
      'a8e8',
      [cp(300), 'd5d4 e1f1 d4c3 d1a4 b6c6 a4c6 b7c6 b2c3 h8e8'],
      [cp(0), 'e1f1 b6d4 d2d3 d4h4 c3d5 h7h5 d5c3 f7f5 c1e3'],
      'أقوى رد لخصمك: الملك إلى f1.',
    ],
    [
      'القطعة تهرب، والمحرك تركها لأن الموقف خاسر له',
      KNIGHT,
      'h2h3',
      [cp(500), 'a1b1 b6c4 d3c4 g8f8 g1f1'],
      [cp(-100), 'b6d5 g1f1 g8f8'],
      'أقوى رد لخصمك: الحصان إلى d5.',
    ],
    [
      'تبييت، والحصان يُضحّى به بعد أربع نقلات',
      'r3k3/pp3p2/6p1/3p3p/5Nb1/N1P1q3/PP4P1/R4R1K b q',
      'g4e2',
      [cp(700), 'e8c8 a1e1 e3g3 a3b5 a7a6 b5d6 d8d6 e1e8'],
      [cp(100), 'f4e2 e3b6 e2d4 e8f8 a1b1 a8e8'],
      'أقوى رد لخصمك: الحصان إلى e2، وياخذ فيلك، وتقدر ترد.',
    ],
    [
      'ما زال المكسب نفسه موجودًا بعد نقلتك',
      KNIGHT,
      'h2h3',
      [cp(500), 'a1b1 b6c4 d3c4 g8f8 g1f1'],
      [cp(-500), 'b6c4 d3c4 g8f8 g1f1'],
      'أقوى رد لخصمك: الحصان إلى c4.',
    ],
    [
      'خط المحرك مقطوع بعد الأكل',
      KNIGHT,
      'h2h3',
      [cp(500), 'a1b1 b6c4 d3c4'],
      [cp(-100), 'b6d5 g1f1 g8f8'],
      'أقوى رد لخصمك: الحصان إلى d5.',
    ],
    [
      'بيدق واحد فقط',
      '6k1/5ppp/8/3p4/8/2N5/5PPP/6K1 w',
      'h2h3',
      [cp(300), 'c3d5 g8f8 d5c3 f8e7'],
      [cp(-100), 'd5d4 c3e2 g8f8'],
      'فاتك بيدق مجاني على d5.',
    ],
    [
      'قطعة بلا حماية: قالبها أدق',
      '6k1/5ppp/1n6/8/8/4B3/5PPP/6K1 w',
      'h2h3',
      [cp(500), 'e3b6 g8f8 g1f1'],
      [cp(-50), 'b6d5 e3d4 g8f8'],
      'حصانه على b6 كان بلا حماية، وتقدر تاخذه بفيلك على e3.',
    ],
    [
      'أفضل خط يأخذ ويعطي مثلها',
      'r2r2k1/5ppp/8/8/8/8/5PPP/3RR1K1 w',
      'h2h3',
      [cp(0), 'd1d8 a8d8 g1f1 g8f8'],
      [cp(0), 'd8d1 e1d1 g8f8'],
      'أقوى رد لخصمك: القلعة إلى d1، وتاخذ قلعتك، وتقدر ترد.',
    ],
    [
      'أنت أخذت القطعة نفسها بنقلتك، بطريقة أضعف',
      '6k1/p4ppp/1n6/8/8/4B3/5PPP/1R4K1 w',
      'e3b6',
      [cp(500), 'g1f1 g8f8 e3b6 f8e8 f1e2'],
      [cp(0), 'a7b6 b1b6 g8f8'],
      'أقوى رد لخصمك: البيدق إلى b6، وياخذ فيلك، وتقدر ترد.',
    ],
  ])('مواقف تشبهه: %s', (_, fen, uci, best, reply, text) => {
    expect(textOf(explain(fen, uci, best, reply))).toBe(text);
  });
});

describe('أقوى رد لخصمك', () => {
  const best: Line = [cp(0), 'g1f1 g8f8 f1e2'];
  it.each<[string, string, string, Line, Line, string]>([
    ['هادي', '6k1/5ppp/8/8/8/8/5PPP/6K1 w', 'h2h3', best, [cp(0), 'g8f8 g1f1'], 'الملك إلى f8.'],
    [
      'كش',
      // نقلة ملك لا تغيّر شيئًا يُلاحظ: الجملة عن الرد وحده
      '6k1/5ppp/8/1q6/8/8/5PPP/3R2K1 w',
      'g1h1',
      [cp(0), 'd1e1 g8f8 e1e2'],
      [cp(50), 'b5b1 d1b1'],
      'الوزير إلى b1.',
    ],
    [
      'تبييت',
      '4k2r/5ppp/8/8/8/8/5PPP/6K1 w k',
      'h2h3',
      [cp(0), 'g1f1 e8e7 f1e2'],
      [cp(0), 'e8g8 g1f1'],
      'تبييت قصير.',
    ],
    [
      'ترقية بكش',
      '6k1/5ppp/8/8/8/8/p4PPP/6K1 w',
      'h2h3',
      [cp(-500), 'g1f1 a2a1q f1e2'],
      [cp(900), 'a2a1q g1h2 g8f8'],
      'البيدق إلى a1، كش.',
    ],
  ])('%s', (_, fen, uci, bestLine, reply, text) => {
    expect(explain(fen, uci, bestLine, reply)).toEqual({
      kind: 'reply',
      text: `أقوى رد لخصمك: ${text}`,
      focus: [],
    });
  });

  it('أخذ بالمرور', () => {
    const fen = '6k1/5ppp/8/8/3p4/8/2P2PPP/6K1 w';
    const best: Line = [cp(0), 'g1f1 g8f8 f1e2'];
    const reply: Line = [cp(50), 'd4c3 g1f1 g8f8 f1e2'];
    expect(strongest(fen, 'c2c4', best, reply)).toBe('أقوى رد لخصمك: البيدق إلى c3، وياخذ بيدقك.');
    expect(textOf(explain(fen, 'c2c4', best, reply))).toBe('خسرت بيدقك على c4.');
  });

  it('مثال البلاغ: تبادل وزيرين عادي، وتقدر ترد', () => {
    // خطوط Stockfish الحقيقية بعمق 12 لـ9.Bc4
    const fen = 'r1bqkb1r/ppp2p2/5p1p/4p3/4P3/2N5/PPP2PPP/R2QKB1R w KQkq';
    const best: Line = [cp(58), 'd1f3 f8b4 a1d1 d8e7 a2a3 b4c3 f3c3 h8g8 f1b5 e8f8'];
    const reply: Line = [cp(15), 'd8d1 a1d1 c7c6 e1g1 f8c5 c4b3 a7a5 d1d3'];
    expect(explain(fen, 'f1c4', best, reply)).toEqual({
      kind: 'reply',
      text: 'أقوى رد لخصمك: الوزير إلى d1، كش وياخذ وزيرك، وتقدر ترد.',
      focus: [],
    });
  });

  it.each<[string, string, string, Line, Line, string]>([
    [
      // من مباراة بين Maia وMaia، وخطوط Stockfish الحقيقية
      'ما عندك قطعة تصل للمربع',
      'r2qk2r/ppp2p1p/5p2/3p2B1/8/2P2N2/P1b2PPP/n1K2B1R w kq',
      'g5f6',
      [cp(-643), 'g5e3 e8d7 f1b5 c7c6 c1b2 c6b5 h1a1 c2g6 a1e1 g6d3'],
      [cp(1352), 'd8f6 f1b5 e8d8 f3d4 a1b3 a2b3 h8g8 c1c2 f6f2 c2b1'],
      'الوزير إلى f6، وياخذ فيلك.',
    ],
    [
      'المدافع مربوط بالملك، فما يقدر ياخذ',
      '4r1k1/5ppp/2n5/8/3P4/4B3/5PPP/4K3 w',
      'h2h3',
      [cp(300), 'd4d5 c6e5 e1e2'],
      [cp(200), 'c6d4 e1d2 d4f5'],
      'الحصان إلى d4، وياخذ بيدقك.',
    ],
    [
      'ملكك جنب القطعة، لكنها محمية',
      '6k1/5ppp/5q2/2b5/8/7P/3Q1PP1/6K1 w',
      'd2a5',
      [cp(-300), 'd2d8 f6d8 g2g3'],
      [cp(500), 'c5f2 g1h1 f2g3'],
      'الفيل إلى f2، كش وياخذ بيدقك.',
    ],
    [
      // من مباراة بين Maia وMaia: وزيرك على d8 يصل للفيل على g5، وحصانه على f3 يحميه
      'وزيرك يقدر ياخذ فيلًا محميًا، فيخسّرك الوزير',
      'rnbqk1nr/pppp2pp/8/2b2p2/8/2NP1N2/PPP2PPP/R1BQKB1R b KQkq',
      'g7g5',
      [cp(-60), 'g8f6 d1e2 e8f8 c1g5'],
      [cp(320), 'c1g5 g8f6 d3d4 c5b6'],
      'الفيل إلى g5، وياخذ بيدقك.',
    ],
    [
      'القلعة تقدر ترد، لكنها تترك الصف الأول ويصير كش مات',
      '4r1k1/5ppp/2n5/8/3P4/8/P4PPP/3R2K1 w',
      'a2a3',
      [cp(0), 'g1f1 g8f8 a2a3'],
      [cp(100), 'c6d4 g1f1 d4c6'],
      'الحصان إلى d4، وياخذ بيدقك.',
    ],
  ])('لا نقول «وتقدر ترد»: %s', (_, fen, uci, bestLine, reply, text) => {
    // الصياغة نفسها، ولو كان للنقلة سبب مثل بيدق راح
    expect(strongest(fen, uci, bestLine, reply)).toBe(`أقوى رد لخصمك: ${text}`);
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
  // خط الرد مكسور بعد أول نقلة: الأكل نفسه حقيقي، لكنه لا يثبت خسارة
  expect(broken([cp(0), 'd4f3 f6b2 g2g3'], [cp(300), 'f6d4 a1a8 d4b2'])).toMatchObject({
    kind: 'reply',
    text: 'أقوى رد لخصمك: الفيل إلى d4، وياخذ حصانك.',
  });
});

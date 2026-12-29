import { describe, expect, it } from 'vitest';
import { explainMistake, findMistake, isReason } from '../../src/coach/explain';
import type { Note } from '../../src/coach/findings';
import { noteWords } from '../../src/coach/noteWords';
import type { TalkGame } from '../../src/coach/talk/game';
import { talkAbout } from '../../src/coach/talk/moveTalk';
import { reply } from '../../src/coach/talk/question';
import { Scene } from '../../src/engine/scene';
import { cp, linesOf, play } from '../coach/lines';

/** ملاحظة النقلة uci إذا كان best أفضل منها، والقطع نفسها في الخطين. line ما بعد نقلتك. */
function noteAt(fenBefore: string, uci: string, best: string, line?: string): Note | null {
  const after = new Scene(play(fenBefore, uci));
  play(fenBefore, best);
  const quiet = line ?? after.replies().find((one) => !after.captured(one) && one.length === 4);
  if (!quiet) throw new Error('لا رد هادي');
  play(after.fen, quiet);
  const found = findMistake({
    fenBefore,
    uci,
    before: linesOf([cp(80), best]),
    after: linesOf([cp(10), quiet]),
  });
  return found?.kind === 'reply' ? found.note : null;
}
const said = (...input: Parameters<typeof noteAt>) => {
  const note = noteAt(...input);
  return note && noteWords(note);
};
const kind = (...input: Parameters<typeof noteAt>) => noteAt(...input)?.kind ?? null;

const START = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const ITALIAN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5';

describe('ملكك فقد التبييت', () => {
  it('الملك مشى', () => {
    expect(said(ITALIAN, 'e1e2', 'e1g1')).toBe('لاحظ: ملكك ما عاد يقدر يبيّت.');
  });
  it('القلعة تحركت، وكانت هذي آخر جهة', () => {
    expect(kind(ITALIAN.replace('KQkq', 'Kkq'), 'h1g1', 'e1g1')).toBe('no-castling');
  });
  it.each([
    ['بقيت جهة ثانية', ITALIAN, 'h1g1', 'e1g1'],
    ['بيّت', ITALIAN, 'e1g1', 'c2c3'],
    ['كان فاقده من قبل', ITALIAN.replace('KQkq', '-'), 'e1e2', 'c2c3'],
    ['الأفضل يفقده أيضًا', ITALIAN, 'e1e2', 'e1f1'],
  ])('لا: %s', (_, fen, uci, best) => {
    expect(kind(fen, uci, best)).not.toBe('no-castling');
  });
});

describe('انفتح عمود على ملكك', () => {
  const CENTER = 'rnbqkb1r/ppp2ppp/5n2/3p4/4P3/3P1N2/PPP1BPPP/RNBQK2R w KQkq - 0 5';
  it('بيدق عموده أكل وراح', () => {
    expect(said(CENTER, 'e4d5', 'e1g1', 'f6d5 e1g1')).toBe('لاحظ: انفتح عمود e على ملكك.');
  });
  it('الملك مشى إلى عمود بلا بيدق له', () => {
    expect(said('3r2k1/5ppp/8/8/8/8/5PPP/R4K2 w - - 0 25', 'f1e1', 'a1a7')).toBe(
      'لاحظ: ملكك صار على عمود e المفتوح.',
    );
  });
  it.each([
    ['البيدق تقدم وبقي على العمود', CENTER.replace('4P3/3P1N2', '8/3PPN2'), 'e3e4', 'e1g1', undefined],
    ['بيدقه ما زال على العمود ويسده', CENTER.replace('3p4', '3pp3'), 'e4d5', 'e1g1', 'f6d5 e1g1'],
    ['ما عنده وزير ولا قلعة', '3b2k1/5ppp/8/8/8/8/5PPP/R4K2 w - - 0 25', 'f1e1', 'a1a7', undefined],
    ['انفتح عمود بعيد عن الملك', 'rnbqkb1r/ppp2ppp/5n2/3pp3/2P5/3P1N2/PP2BPPP/RNBQK2R w KQkq - 0 5', 'c4d5', 'e1g1', 'f6d5 e1g1'],
    ['الأفضل يفتحه أيضًا', CENTER, 'e4d5', 'e4d5', 'f6d5 e1g1'],
  ])('لا: %s', (_, fen, uci, best, line) => {
    expect(kind(fen, uci, best, line)).not.toBe('open-file');
  });
});

describe('بيدق من حماية الملك', () => {
  const CASTLED = '2r1q1k1/5ppp/8/8/8/8/P4PPP/2R1Q1K1 w - - 0 20';
  it('تحرك من قدام الملك', () => {
    expect(said(CASTLED, 'g2g4', 'c1d1')).toBe('لاحظ: بيدق من حماية ملكك تحرّك من g2.');
    expect(kind('2r1q1k1/5ppp/8/8/8/8/P4PPP/2R1Q1K1 b - - 0 20', 'h7h5', 'c8d8')).toBe('shield');
  });
  it.each([
    ['بيدق بعيد', CASTLED, 'a2a4', 'c1d1'],
    ['ما عنده وزير', '2r3k1/5ppp/8/8/8/8/P4PPP/2R1Q1K1 w - - 0 20', 'g2g4', 'c1d1'],
    ['الملك في الوسط ما بيّت', START, 'f2f4', 'g1f3'],
    ['الأفضل يحرك واحدًا منها أيضًا', CASTLED, 'g2g4', 'h2h3'],
  ])('لا: %s', (_, fen, uci, best) => {
    expect(kind(fen, uci, best)).not.toBe('shield');
  });
});

describe('القطعة نفسها مرتين في الافتتاح', () => {
  const FOUR = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4';
  it('حصان طلع وتحرك ثانية، وغيره ينتظر', () => {
    expect(said(FOUR, 'c3d5', 'f1c4')).toBe('لاحظ: حرّكت حصانك مرة ثانية، وعندك قطعتين في مكانها الأول.');
  });
  it('رجع مكانه: لا يُحسب مع التي تنتظر', () => {
    expect(said(FOUR, 'c3b1', 'f1c4')).toBe('لاحظ: حرّكت حصانك مرة ثانية، وعندك قطعتين في مكانها الأول.');
  });
  it.each([
    ['أول مرة يطلع', FOUR.replace('2N2N2/PPPP1PPP/R1BQKB1R', '5N2/PPPP1PPP/RNBQKB1R'), 'b1a3', 'f1c4'],
    ['بيدقه يهاجمه، فلازم يهرب', FOUR.replace('4P3/2N2N2', '3pP3/2N2N2'), 'c3d5', 'f1c4'],
    ['بعد الافتتاح', FOUR.replace(' 4 4', ' 4 14'), 'c3d5', 'f1c4'],
    ['ما بقي إلا قطعة وحدة تنتظر', FOUR.replace('2N2N2/PPPP1PPP/R1BQKB1R', '2N2N2/PPPPBPPP/R1BQK2R'), 'c3d5', 'e1g1'],
    ['الأفضل يحرك قطعة طلعت أيضًا', FOUR, 'c3d5', 'f3h4'],
  ])('لا: %s', (_, fen, uci, best) => {
    expect(kind(fen, uci, best)).not.toBe('same-piece');
  });
});

describe('الوزير طلع بدري', () => {
  it('وعنده نقلة تهاجمه بأرخص منه', () => {
    expect(said(START, 'd1h5', 'g1f3')).toBe(
      'لاحظ: وزيرك طلع بدري، وأقدر أهاجمه بأرخص منه: الحصان إلى f6.',
    );
  });
  it.each([
    ['ما يقدر أحد يهاجمه الحين', START, 'd1e2', 'g1f3'],
    ['بعد الافتتاح', START.replace(' 0 2', ' 0 12'), 'd1h5', 'g1f3'],
    ['قطعك طلعت', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5', 'd1e2', 'e1g1'],
    ['الأفضل يطلعه أيضًا', START, 'd1h5', 'd1g4'],
  ])('لا: %s', (_, fen, uci, best) => {
    expect(kind(fen, uci, best)).not.toBe('early-queen');
  });
});

describe('بيدق بلا بيدق جنبه', () => {
  const TRADE = '4k3/5ppp/8/3p4/2p5/1P6/P4PPP/4K3 w - - 0 30';
  it('نقلتك تركته وحيدًا، ولا نتكلم عن الذي يروح في التبادل', () => {
    // بيدق b أكل على c4 ويرجع ياخذه، فالباقي وحيدًا هو a2
    expect(said(TRADE, 'b3c4', 'g2g3', 'd5c4 g2g3')).toBe('لاحظ: بيدقك على a2 صار بلا بيدق جنبه يحميه.');
  });
  it.each([
    ['كان وحيدًا من قبل', '4k3/5ppp/8/8/8/8/P4PPP/4K3 w - - 0 30', 'a2a4', 'g2g3', undefined],
    ['جنبه بيدق على صف ثانٍ', '4k3/5ppp/8/8/8/8/PP3PPP/4K3 w - - 0 30', 'a2a4', 'g2g3', undefined],
    ['الأفضل يتركه كذلك', TRADE, 'b3c4', 'b3c4', 'd5c4 g2g3'],
  ])('لا: %s', (_, fen, uci, best, line) => {
    expect(kind(fen, uci, best, line)).not.toBe('lonely-pawn');
  });
});

describe('نقلة طبيعية: لا ملاحظة عليها أبدًا', () => {
  // بيدقان له قدامك: الفيل أو الحصان ياخذ e2 من مكانه الأول فينفتح عمود ملكك، والأفضل ياخذ g3
  const OPENS = 'rnbqkbnr/pppp1ppp/8/8/8/6p1/PPPPpPPP/RNBQKBNR w KQkq - 0 5';
  it('الشيء نفسه بقطعة طلعت من قبل: ملاحظة', () => {
    // الموقف نفسه والفيل على d3: أكله من e2 يفتح العمود
    expect(kind(OPENS.replace('8/6p1', '8/3B2p1').replace('RNBQKBNR w', 'RNBQK1NR w'), 'd3e2', 'h2g3 a7a6')).toBe('open-file');
  });

  it.each([
    ['5.Nf3 تسد وزيرك', 'r1bqkbnr/ppp1pppp/2n5/8/3P4/2N5/PPP2PPP/R1BQKBNR w KQkq - 3 5', 'g1f3', 'd4d5', undefined],
    ['بيدقك يسد فيلك', 'rnbqkbnr/pppp1ppp/4p3/8/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'd7d6', 'd7d5', undefined],
    ['فيل يطلع وياخذ من عمود ملكك', OPENS, 'f1e2', 'h2g3 a7a6', undefined],
    ['حصان يطلع وياخذ من عمود ملكك', OPENS, 'g1e2', 'h2g3 a7a6', undefined],
    ['تبييت قصير', ITALIAN, 'e1g1', 'c2c3', undefined],
    ['تبييت طويل والعمود مفتوح', 'r3k2r/ppp2ppp/8/8/8/8/PP3PPP/R3K2R w KQkq - 0 15', 'e1c1', 'h1f1', undefined],
  ])('%s', (_, fen, uci, best, line) => {
    expect(noteAt(fen, uci, best, line)).toBeNull();
  });
});

describe('الملاحظة ليست سببًا', () => {
  const input = {
    fenBefore: ITALIAN,
    uci: 'e1e2',
    before: linesOf([cp(80), 'e1g1 d7d6']),
    after: linesOf([cp(10), 'd7d6 h2h3']),
  };

  it('لا تدخل في الأسباب ولا في «درسك»', () => {
    expect(isReason(explainMistake(input))).toBe(false);
  });

  it('القطع تغيّرت، أو فيه كش مات في الحساب: لا ملاحظة', () => {
    const won = { ...input, before: linesOf([cp(300), 'f3e5 d7d6 e5c6 b7c6 h2h3']) };
    const found = findMistake(won);
    expect(found?.kind === 'reply' ? found.note : 'سبب').not.toMatchObject({ kind: 'no-castling' });
    const mated = findMistake({ ...input, after: [{ score: { mate: 4 }, pv: ['d7d6', 'h2h3'] }] });
    expect(mated).toMatchObject({ kind: 'reply', note: null });
  });

  const talkOf = (uci: string, after: string) => {
    const move = {
      n: 5, side: 'w', san: 'Ke2', bestSan: 'O-O', bestUci: 'e1g1', label: 'mistake',
      fenBefore: ITALIAN, fenAfter: play(ITALIAN, uci), uci, chanceBefore: 60, chanceAfter: 48, loss: 12,
    };
    return {
      review: { moves: [move], mine: [] },
      lines: [input.before, linesOf([cp(10), after])],
      passes: {}, player: 'w', coachId: 'abu-saleh',
    } as unknown as TalkGame;
  };

  it('في المناقشة: مكان الجملة الأولى، وفي الرد على جوابك', () => {
    const texts = talkAbout(talkOf('e1e2', 'd7d6 h2h3'), 0, 0).map(({ text }) => text);
    expect(texts).toEqual([
      'لاحظ: ملكك ما عاد يقدر يبيّت.',
      'الأفضل كان تبييت قصير: ملكك يصير آمن ورا البيادق.',
    ]);
    // أقوى رد أول، ثم رده على الجواب، ثم الملاحظة
    expect(reply(talkOf('e1e2', 'd7d6 h2h3'), 0, 'unsure', 0).map(({ text }) => text).slice(0, 3)).toEqual([
      'أقوى رد عندي: البيدق إلى d6.',
      'عادي، نشوفها سوا.',
      'لاحظ: ملكك ما عاد يقدر يبيّت.',
    ]);
  });

  it('بلا ملاحظة تبقى الجملة الحالية', () => {
    expect(talkAbout(talkOf('b1a3', 'd7d6 h2h3'), 0, 0)[0]?.text).toBe(
      'ما لقيت سبب واحد أكيد. أقوى رد عندي: البيدق إلى d6.',
    );
  });
});

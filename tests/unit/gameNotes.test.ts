import { describe, expect, it } from 'vitest';
import { kingWindow } from '../../src/coach/backRank';
import { castleNote, hurryNote } from '../../src/coach/gameNotes';
import { findLesson, reviewGame, type ReviewedMove } from '../../src/coach/gameReview';
import type { MoveLabel } from '../../src/coach/moves';
import { closingTalk } from '../../src/coach/talk/gameTalk';
import { classifyGame } from '../../src/coach/classify';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { talkGameWithout } from '../coach/talkGame';
import { linesOf, LONG_BLACK, LONG_WHITE, USER_A, USER_B, USER_C } from '../games';

const labeled = (...labels: MoveLabel[]) => labels.map((label) => ({ label }) as ReviewedMove);

describe('الاستعجال', () => {
  const mine = labeled('blunder', 'good', 'blunder', 'mistake', 'blunder');
  it('بالعدد الصحيح، ومن خطأين كبيرين', () => {
    expect(hurryNote(mine, [2999, 100, 500, 100, 9000])).toBe(
      'لعبت خطأين كبار في أقل من 3 ثواني. خذ نفس وشوف تهديده قبل ما تلعب.',
    );
    expect(hurryNote(mine, [1, 1, 1, 1, 1])).toMatch(/^لعبت 3 أخطاء كبار في أقل من 3 ثواني/);
    expect(hurryNote(labeled(...Array<MoveLabel>(12).fill('blunder')), Array(12).fill(10))).toMatch(/^لعبت 12 خطأ كبير/);
  });
  it('لا تظهر لخطأ واحد، ولا على 3 ثوانٍ بالضبط، ولا لأزمنة ناقصة أو null', () => {
    expect(hurryNote(mine, [2000, 100, 3000, 100, 9000])).toBeNull();
    expect(hurryNote(mine, [2000, 100, null, 100, 9000])).toBeNull();
    expect(hurryNote(mine, [1, 1, 1, 1])).toBeNull();
    expect(hurryNote(mine, undefined)).toBeNull();
    expect(hurryNote([], [])).toBeNull();
  });
  it('لا تقول إن الاستعجال هو السبب', () => {
    expect(hurryNote(mine, [1, 1, 1, 1, 1])).not.toMatch(/سبب|بسبب|لأنك|عشان/);
  });

  it.each([
    ['بالأبيض', USER_B],
    ['بالأسود', USER_A],
  ])('في الختام %s، مرة واحدة، وبلا أزمنة لا شيء', (_, game) => {
    const talk = talkGameWithout(game, linesOf(game));
    const blunders = talk.review.mine.filter(({ label }) => label === 'blunder').length;
    expect(blunders).toBeGreaterThanOrEqual(2);
    const all = closingTalk(talk, [], talk.review.mine.map(() => 1000)).map(({ text }) => text);
    expect(all.filter((text) => text.includes('خذ نفس'))).toHaveLength(1);
    expect(all.at(-1)).toMatch(/^عادتك الجاية/);
    expect(closingTalk(talk, []).map(({ text }) => text).join()).not.toContain('خذ نفس');
  });
});

describe('تأخرت في التبييت', () => {
  const notes = (game: typeof USER_A, side: 'w' | 'b') => castleNote(classifyGame(game.moves, linesOf(game)), side);
  it('لُعبت 12 نقلة بلا تبييت وكان ممكنًا قبلها: من أول موقف', () => {
    expect(notes(USER_B, 'w')).toBe('لاحظ: تأخرت في التبييت. لعبت 12 نقلة وما بيّتّ، وكنت تقدر من النقلة 9.');
    expect(notes(USER_C, 'w')).toMatch(/من النقلة 10\.$/);
    expect(notes(LONG_WHITE, 'b')).toMatch(/من النقلة 9\.$/);
  });
  it('بيّت في وقته، أو ما كان ممكنًا، أو انتهت قبلها: لا شيء', () => {
    // 12...O-O
    expect(notes(USER_A, 'b')).toBeNull();
    // تحرك ملكه في السابعة وما كان يقدر قبلها
    expect(notes(USER_A, 'w')).toBeNull();
    const short = classifyGame(USER_B.moves.slice(0, 22), linesOf(USER_B).slice(0, 23));
    expect(castleNote(short, 'w')).toBeNull();
  });
  it('ملاحظة لا سبب: مرة في الختام، وليست الدرس', () => {
    const talk = talkGameWithout(USER_B, linesOf(USER_B));
    const texts = closingTalk(talk, []).map(({ text }) => text);
    expect(texts.filter((text) => text.includes('التبييت'))).toHaveLength(1);
    expect(texts[0]).toMatch(/^درسك: /);
    expect(texts[0]).not.toContain('التبييت');
  });
});

describe('مات الصف الأخير', () => {
  const flip = (fen: string) => {
    const [board = '', turn] = fen.split(' ');
    const swap = (c: string) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase());
    return `${board.split('/').reverse().join('/').replace(/[a-z]/gi, swap)} ${turn === 'w' ? 'b' : 'w'} - - 0 30`;
  };
  const move = (uci: string) => uci.replace(/\d/g, (n) => String(9 - Number(n)));
  const both = (fen: string, uci: string, pv: string[]) => {
    const [white, black] = [kingWindow(fen, uci, pv), kingWindow(flip(fen), move(uci), pv.map(move))];
    expect(black && { from: move(black.from), to: move(black.to) }).toEqual(white);
    return white;
  };
  it.each<[string, string, string, string[], { from: string; to: string } | null]>([
    ['بيدق الطرف أول', '6k1/5ppp/8/8/8/1N6/r4PPP/6K1 w - - 0 30', 'b3c5', ['a2a1'], { from: 'h2', to: 'h3' }],
    ['فيله على h2 يراقبها: g3', '1b4k1/5ppp/8/8/8/1N6/r4PPP/6K1 w - - 0 30', 'b3c5', ['a2a1'], { from: 'g2', to: 'g3' }],
    ['كل مخرج مراقب', 'bb4k1/b4ppp/8/8/8/1N6/r4PPP/6K1 w - - 0 30', 'b3c5', ['a2a1'], null],
    ['المات من عمود لا من الصف', '6k1/5ppp/8/8/8/8/5PPr/1R3K1q w - - 0 30', 'b1b7', [], null],
    ['ليس ماتًا', '6k1/5ppp/8/8/8/1N6/r4PP1/6K1 w - - 0 30', 'b3c5', ['a2a1'], null],
  ])('%s، باللونين', (_, fen, uci, pv, expected) => {
    expect(both(fen, uci, pv)).toEqual(expected);
  });

  it('النافذة تصير الدرس، بمربعات جهتي', () => {
    // الأبيض مات بـ27...Qe1#
    const { window, lesson, mine } = reviewGame(LONG_WHITE.moves, linesOf(LONG_WHITE), 'w');
    expect(window).toEqual({ from: 'h2', to: 'h3' });
    expect(lesson).toBe(
      'افتح نافذة لملكك. بيدقك من h2 إلى h3 كان يعطيه مخرج. إذا ملكك ورا بيادقه، خل له مربع يطلع له.',
    );
    expect(findLesson(mine, null)?.kind).not.toBe('back-rank');
    // من مات بها خصمه لا يأخذ الدرس
    expect(reviewGame(LONG_WHITE.moves, linesOf(LONG_WHITE), 'b').window).toBeNull();
    expect(reviewGame(LONG_BLACK.moves, linesOf(LONG_BLACK), 'b').window).toBeNull();
  });

  it('بالأسود: الدرس ببيدق أسود', () => {
    // مباراة آلية انتهت بـ19.Rd8#
    const moves = (
      'd2d4 d7d5 e2e3 b8c6 b1c3 g8f6 g1f3 e7e5 d4e5 f6e4 f1d3 c8f5 d3e4 d5e4 f3d4 f8b4 d4c6 b7c6 c1d2 ' +
      'e8g8 e1g1 b4c3 d2c3 a8b8 d1d8 b8d8 a1d1 d8d1 f1d1 c6c5 b2b4 c5b4 c3b4 f8b8 b4a5 b8b2 d1d8'
    ).split(' ');
    const lines: PositionLines[] = [...moves.map((uci): PositionLines => [{ score: { cp: 0 }, pv: [uci] }]), []];
    const { window, lesson } = reviewGame(moves, lines, 'b');
    expect(window).toEqual({ from: 'h7', to: 'h6' });
    expect(lesson).toContain('بيدقك من h7 إلى h6');
    expect(reviewGame(moves, lines, 'w').window).toBeNull();
  });

  it('الجمود وأنت متقدم يبقى الدرس', () => {
    const stalemate = { ...labeled('blunder')[0], loss: 40, explanation: { kind: 'stalemated', text: '', focus: [] } };
    expect(findLesson([stalemate as unknown as ReviewedMove], { from: 'h2', to: 'h3' })?.kind).toBe('stalemated');
  });
});

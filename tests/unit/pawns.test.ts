import { describe, expect, it } from 'vitest';
import { abuSalehSays } from '../../src/coach/abuSaleh';
import { commentOnRound } from '../../src/coach/comment';
import { findMistake } from '../../src/coach/explain';
import type { Finding, MistakeReason } from '../../src/coach/findings';
import { findLesson, type ReviewedMove } from '../../src/coach/gameReview';
import { reportWords } from '../../src/coach/reportWords';
import { stopForLoss } from '../../src/coach/stops';
import { ownMistake } from '../../src/coach/talk/words';
import { readYourMove } from '../../src/coach/yourMove';
import { cp, linesOf, play } from '../coach/lines';

/**
 * played: نقلتك ثم خط المحرك بعدها. best: خط الأفضل. كلها تُلعب على الرقعة، فلا خط خربان.
 * drop: كم نزل تقييمك، بمئة جزء من البيدق.
 */
function find(fenBefore: string, best: string, played: string, drop = 120): Finding | null {
  play(fenBefore, best);
  play(fenBefore, played);
  const [uci = '', ...line] = played.split(' ');
  return findMistake({
    fenBefore,
    uci,
    before: linesOf([cp(60), best]),
    after: linesOf([cp(drop - 60), line.join(' ')]),
  });
}
const said = (found: Finding | null) => found && abuSalehSays(found as MistakeReason);

// القلعة على b1 تحمي بيدق b2 من قلعة b8
const GUARD = '1r4k1/5pp1/7p/8/8/7P/1P3PP1/1R4K1 w - - 0 20';
// بيدق على d5 بلا حماية، وقلعتك على عموده
const FREE = '6k1/5pp1/7p/3p4/8/7P/3R1PP1/6K1 w - - 0 20';

describe('خسرت بيدقك', () => {
  it('خط المحرك ياخذه ولا شيء مقابله', () => {
    const found = find(GUARD, 'b2b3 g7g6', 'b1d1 b8b2 g2g3');
    expect(found).toMatchObject({ kind: 'lost-pawn', pawns: [{ square: 'b2' }], focus: ['b2'] });
    expect(said(found)).toBe('خسرت بيدقك على b2.');
  });

  it('البيدق الذي لعبته هو الذي راح', () => {
    const alone = '1r4k1/5pp1/7p/8/8/7P/1P1R1PP1/6K1 w - - 0 20';
    expect(said(find(alone, 'd2d5 g7g6', 'b2b4 b8b4 g2g3'))).toBe('خسرت بيدقك على b4.');
  });

  it('بيدقين: يسميهما', () => {
    const two = '2q3k1/5pp1/7p/8/8/2P4P/2P2PP1/1Q4K1 w - - 0 20';
    expect(said(find(two, 'b1b3 g7g6', 'b1b7 c8c3 b7b8 g8h7 b8f8 c3c2 g2g3'))).toBe(
      'خسرت بيدقك على c3 وبيدقك على c2.',
    );
  });

  it('البيدق أكل ثم أُكل على مربع ثانٍ: «في التبادل»، بلا مربع', () => {
    // فيلك على e3 ياخذه حصانه، وبيدق f2 يرد ثم ياخذه على e3
    const trade = '4r1k1/5pp1/7p/8/6n1/4B3/5PPP/6K1 w - - 0 20';
    const found = find(trade, 'e3d2 g7g6', 'h2h3 g4e3 f2e3 e8e3 g1f2');
    expect(found).toMatchObject({ kind: 'lost-pawn', trade: true, focus: [] });
    expect(said(found)).toBe('خسرت بيدق في التبادل.');
  });

  it.each([
    ['الأفضل يخسر البيدق نفسه', GUARD, 'b1c1 b8b2 g2g3', 'b1d1 b8b2 g2g3'],
    [
      'أخذت بيدقًا مقابله',
      '1r4k1/p4pp1/7p/8/8/7P/1P3PP1/1R4K1 w - - 0 20',
      'b2b3 g7g6',
      'b1a1 b8b2 a1a7 b2b1 g1h2',
    ],
    ['الخط ينقطع في نص الأكل', GUARD, 'b2b3 g7g6', 'b1d1 b8b2'],
    ['تقدّم من مربعه ثم راح: لا نسمي مربعًا ما راح عليه', '1r4k1/5pp1/7p/8/8/7P/1P1R1PP1/6K1 w - - 0 20', 'd2d5 g7g6', 'd2d1 g7g6 b2b4 b8b4 g2g3'],
    ['يروح بعيدًا في الخط', GUARD, 'b2b3 g7g6', 'b1d1 g8f8 d1d2 f8e8 d2e2 e8d8 e2d2 d8c8 d2e2 b8b2 g2g3'],
  ])('لا: %s', (_, fen, best, played) => {
    expect(find(fen, best, played)?.kind).toBe('reply');
  });

  it('قطعة راحت: سببها أكبر من البيدق', () => {
    const piece = '1r4k1/5pp1/7p/8/8/7P/1N3PP1/1R4K1 w - - 0 20';
    expect(find(piece, 'b2d3 g7g6', 'b1d1 b8b2 g2g3')?.kind).toBe('hung-piece');
  });
});

describe('فاتك بيدق', () => {
  it('أفضل نقلة تاخذه وما فيه رد: مجاني', () => {
    const found = find(FREE, 'd2d5 g7g6', 'g2g3 g7g6');
    expect(found).toMatchObject({ kind: 'missed-pawn', pawn: { square: 'd5' }, free: true });
    expect(said(found)).toBe('فاتك بيدق مجاني على d5.');
  });

  it('يحتاج نقلة قبله: بلا «مجاني»', () => {
    expect(said(find(FREE, 'd2d4 g7g6 d4d5 g8g7', 'g2g3 g7g6'))).toBe('فاتك بيدق على d5.');
  });

  it('بيدقه أكل ثم أُكل: «في التبادل»', () => {
    const trade = '6k1/5ppp/4b3/8/6N1/8/5PPP/4R1K1 w - - 0 20';
    const found = find(trade.replace('6N1', '3N4'), 'd4e6 f7e6 e1e6 g8f7', 'g2g3 e6d5');
    expect(found).toMatchObject({ kind: 'missed-pawn', trade: true, focus: [] });
    expect(said(found)).toBe('فاتك بيدق في التبادل.');
  });

  it.each([
    ['نقلتك أخذته هي أيضًا', '3q2k1/5pp1/7p/3p4/8/7P/3R1PP1/3Q2K1 w - - 0 20', 'd2d5 d8e7 g2g3', 'g2g3 g7g6 d2d5 d8d5 d1d5 g8g7'],
    ['الأخذ تبادل: خسرت مثله', '6k1/1p3pp1/7p/3r4/8/7P/1P1R1PP1/6K1 w - - 0 20', 'd2d5 g7g6', 'g2g3 g7g6'],
    ['ما يكسبه الأفضل أيضًا', FREE, 'g1h2 g7g6', 'g2g3 g7g6'],
  ])('لا: %s', (_, fen, best, played) => {
    expect(find(fen, best, played)?.kind).not.toBe('missed-pawn');
  });

  it('حصان بلا حماية فاتك: سببه أكبر من البيدق', () => {
    expect(find(FREE.replace('3p4', '3n4'), 'd2d5 g7g6', 'g2g3 g7g6')?.kind).toBe('missed-capture');
  });
});

describe('البيدق جزء من السبب: التقييم نزل بيدقين ونصف أو أكثر', () => {
  const lost = (drop: number) => find(GUARD, 'b2b3 g7g6', 'b1d1 b8b2 g2g3', drop);
  const missed = (drop: number) => find(FREE, 'd2d5 g7g6', 'g2g3 g7g6', drop);
  const both = (found: Finding | null) =>
    [0, 1].map((variant) => abuSalehSays(found as MistakeReason, variant));

  it('أقل من الحد: البيدق وحده', () => {
    expect(lost(249)).toMatchObject({ partial: false });
    expect(both(lost(249))).toEqual(['خسرت بيدقك على b2.', 'راح عليك بيدقك على b2.']);
    expect(both(missed(249))).toEqual(['فاتك بيدق مجاني على d5.', 'كنت تقدر تكسب بيدقي على d5 مجانًا.']);
  });

  it('عند الحد: «وموقفك صار أضعف كمان»', () => {
    expect(lost(250)).toMatchObject({ partial: true });
    expect(both(lost(250))).toEqual([
      'خسرت بيدقك على b2، وموقفك صار أضعف كمان.',
      'راح عليك بيدقك على b2، وموقفك صار أضعف كمان.',
    ]);
    expect(both(missed(250))).toEqual([
      'فاتك بيدق مجاني على d5، وموقفك صار أضعف كمان.',
      'كنت تقدر تكسب بيدقي على d5 مجانًا، وموقفك صار أضعف كمان.',
    ]);
    expect(reportWords(lost(250) as Finding)).toBe('خسرت بيدقك على b2، وموقفك صار أضعف كمان.');
  });

  it('وإذا غلط المدرب: موقفه هو', () => {
    expect(ownMistake(lost(300) as MistakeReason)).toBe('غلطت: خسرت بيدقي على b2، وموقفي صار أضعف كمان.');
    expect(ownMistake(missed(300) as MistakeReason)).toBe('فاتني بيدقك على d5، وموقفي صار أضعف كمان.');
  });

  it('في التدريب بعد رده: تُقال فقط إذا ما زال موقفك أضعف', () => {
    // فاتك d5 وبعدها حرّكه، فراح. رده خفّف عنك أو لا
    const comment = (now: number) =>
      commentOnRound(
        {
          yours: {
            fenBefore: FREE,
            uci: 'g2g3',
            before: linesOf([cp(260), 'd2d5 g7g6']),
            after: linesOf([cp(0), 'd5d4 g1g2']),
            previous: null,
          },
          his: { fenBefore: play(FREE, 'g2g3'), uci: 'd5d4' },
          now: linesOf([cp(now), 'g1g2 g7g6']),
          ifPass: null,
        },
        'chatty',
      );
    expect(comment(0)).toMatchObject({ kind: 'missed-pawn', partial: true });
    expect(comment(100)).toMatchObject({ kind: 'missed-pawn', partial: false });
  });
});

describe('في التدريب', () => {
  const input = {
    fenBefore: GUARD,
    uci: 'b1d1',
    before: linesOf([cp(150), 'b2b3 g7g6']),
    after: linesOf([cp(150), 'b8b2 g2g3']),
    previous: null,
  };

  it('لا يوقفك عنده', () => {
    const finding = readYourMove(input);
    expect(finding?.kind).toBe('lost-pawn');
    expect(stopForLoss([], { n: 20, uci: 'b1d1', finding }, 4)).toBeNull();
  });

  it('جملة واحدة: ينبّه على البيدق ما دام مكانه، وإذا أخذه يقول أخذته', () => {
    const fenBefore = play(GUARD, 'b1d1');
    const comment = (uci: string) =>
      commentOnRound(
        { yours: input, his: { fenBefore, uci }, now: linesOf([cp(-150), 'g2g3 g7g6']), ifPass: null },
        'chatty',
      );
    const left = comment('g7g6');
    expect(left && abuSalehSays(left)).toBe('انتبه لبيدقك على b2. أقدر آخذه.');
    // راحت قلعته من العمود: ما عاد يقدر ياخذه، فلا يسميه
    expect(comment('b8a8')?.kind).toBe('better-exists');
    const taken = comment('b8b2');
    expect(taken && abuSalehSays(taken)).toMatch(/^أخذت بيدقك على b2/);
  });
});

it('«درسك»: البيدق آخرًا حتى لو تكرر، وهو الدرس إذا لا سبب غيره', () => {
  const move = (kind: string) =>
    ({ label: 'mistake', loss: 12, explanation: { kind, text: '', focus: [] } }) as unknown as ReviewedMove;
  const pawns = [move('lost-pawn'), move('lost-pawn'), move('lost-pawn')];
  expect(findLesson([...pawns, move('hung-piece')])?.kind).toBe('hung-piece');
  expect(findLesson(pawns)?.lesson).toBe('خسرت بيدق 3 مرات.');
});

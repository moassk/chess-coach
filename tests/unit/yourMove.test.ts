import { describe, expect, it } from 'vitest';
import { classifyGame, judgeMove } from '../../src/coach/classify';
import { readYourMove } from '../../src/coach/yourMove';
import { cp, linesOf, play, type Line } from '../coach/lines';
import { DRAWN, linesOf as savedLines, LONG_BLACK, LONG_WHITE, LOST, TRADED, WON } from '../games';

const full = (fen: string) => (fen.split(' ').length > 3 ? fen : `${fen} - - 0 9`);

/** نقلتك، وأفضل خط قبلها، وخط رد الخصم. previous نقلته قبلك في الموقف الذي قبله. */
function yours(position: string, uci: string, best: Line, reply: Line | null, previous?: [string, string]) {
  const fenBefore = full(position);
  play(fenBefore, best[1]);
  const after = play(fenBefore, uci);
  if (reply) play(after, reply[1]);
  return {
    fenBefore,
    uci,
    before: linesOf(best),
    after: reply ? linesOf(reply) : [],
    previous: previous ? { fenBefore: full(previous[0]), uci: previous[1] } : null,
  };
}
const kindOf = (...input: Parameters<typeof yours>) => readYourMove(yours(...input))?.kind ?? null;

describe('أنقذت قطعتك', () => {
  // 7...h6 يهاجم الحصان على g5
  const FEN = 'rn2kb1r/ppp1q1p1/3ppn1p/4p1N1/4P3/3P4/PPP2PPP/RNBQ1RK1 w kq - 0 8';
  const BEST: Line = [cp(9), 'g5f3 g7g5 c2c3 b8d7'];

  it('هربت بها إلى مكان آمن', () => {
    expect(readYourMove(yours(FEN, 'g5f3', BEST, [cp(-9), 'g7g5 c2c3 b8d7']))).toMatchObject({
      kind: 'saved',
      piece: { kind: 'n', square: 'f3' },
      from: 'g5',
      defended: false,
    });
  });

  it('حميتها وهي مكانها', () => {
    const fen = '6k1/5ppp/8/2b5/3N4/8/4PPPP/6K1 w';
    const best: Line = [cp(0), 'e2e3 g8f8 g1f1'];
    expect(readYourMove(yours(fen, 'e2e3', best, [cp(0), 'g8f8 g1f1 f8e7']))).toMatchObject({
      kind: 'saved',
      piece: { kind: 'n', square: 'd4' },
      from: 'd4',
      defended: true,
    });
  });

  it.each<[string, ...Parameters<typeof yours>]>([
    ['ما زالت تنوكل من مكانها الجديد', FEN, 'g5h7', [cp(9), 'g5f3 g7g5 c2c3'], [cp(20), 'h8h7 c2c3 b8d7']],
    ['لم تكن مهددة', 'rn2kb1r/ppp1q1pp/3ppn2/4p1N1/4P3/3P4/PPP2PPP/RNBQ1RK1 w kq - 0 8', 'g5f3', BEST.slice() as Line, [cp(-9), 'g7g5 c2c3 b8d7']],
    ['أنقذتها، والنقلة خطأ', FEN, 'g5h3', [cp(400), 'd1g4 h6g5 g4g5'], [cp(100), 'g7g5 c2c3 b8d7']],
    ['أنقذتها، والنقلة ضعيفة', FEN, 'g5h3', [cp(9), 'g5f3 g7g5 c2c3'], [cp(60), 'g7g5 c2c3 b8d7']],
  ])('لا يظهر: %s', (_, ...input) => {
    expect(kindOf(...input)).not.toBe('saved');
  });
});

describe('أخذت قطعة مجانًا', () => {
  const FEN = 'r2qkb1r/ppp2ppp/5n2/3pn3/5B2/3BPP2/PPP2P1P/RN1QK2R w KQkq - 0 8';
  const TAKES: Line = [cp(584), 'f4e5 f8d6 e5d6 d8d6 d1d2'];
  const REPLY: Line = [cp(-584), 'f8d6 e5d6 d8d6 d1d2'];

  it('بلا حماية، وبحماية مربوطة', () => {
    expect(readYourMove(yours(FEN, 'f4e5', TAKES, REPLY))).toMatchObject({
      kind: 'took-free',
      taken: { kind: 'n', square: 'e5' },
      undefended: true,
    });
    // الفيل على e7 يحمي d6، لكنه مربوط بالملك
    const pinned = '4k3/4b3/3n4/8/8/B7/5PPP/4R1K1 w';
    const best: Line = [cp(500), 'a3d6 e8f7 d6e7'];
    expect(readYourMove(yours(pinned, 'a3d6', best, [cp(-500), 'e8f7 d6e7 f7g6 g1f1']))).toMatchObject({
      kind: 'took-free',
      undefended: false,
    });
  });

  it('أكل مجاني يسمح بكش مات: الكلام عن المات، ولا مدح', () => {
    // القلعة تترك الصف الأول وتاخذ حصانًا مكشوفًا
    const fen = '3r2k1/5ppp/8/n7/8/8/5PPP/R5K1 w';
    const mate = yours(fen, 'a1a5', [cp(0), 'h2h3 d8d2 a1a5'], [{ mate: 1 }, 'd8d1']);
    expect(readYourMove(mate)).toMatchObject({ kind: 'allowed-mate', mate: 1 });
    // حتى لو الموقف خسران من قبل، فلا تنقص فرصتك وتُحسب النقلة «جيدة»
    const lost = yours(fen, 'a1a5', [{ mate: -3 }, 'h2h3 d8d2 h3h4'], [{ mate: 1 }, 'd8d1']);
    expect(judgeMove(lost).good).toBe(true);
    expect(readYourMove(lost)).toBeNull();
  });

  it.each<[string, ...Parameters<typeof yours>]>([
    ['بيدق فقط', '6k1/5ppp/8/4p3/8/2B5/5PPP/6K1 w', 'c3e5', [cp(300), 'c3e5 g8f8 g1f1'], [cp(-300), 'g8f8 g1f1']],
    [
      'يقدر يرد',
      '6k1/5ppp/3p4/4n3/8/2B5/5PPP/6K1 w',
      'c3e5',
      [cp(0), 'c3e5 d6e5 g1f1'],
      [cp(0), 'd6e5 g1f1 g8f8'],
    ],
    [
      'رد على أكله، وليس مجانًا',
      '6k1/5ppp/8/8/8/5b2/6PP/5QK1 w',
      'f1f3',
      [cp(500), 'f1f3 g8f8 g1f1'],
      [cp(-500), 'g8f8 g1f1 f8e7'],
      ['6k1/5ppp/8/8/6b1/5N2/6PP/5QK1 b', 'g4f3'],
    ],
    [
      'يكسب مثلها بعدها في الخط',
      '3r2k1/5ppp/8/4n3/8/2B5/3R1PPP/6K1 w',
      'c3e5',
      [cp(0), 'c3e5 d8d2 e5c3'],
      [cp(0), 'd8d2 h2h3 g8f8'],
    ],
  ])('لا يظهر: %s', (_, ...input) => {
    expect(kindOf(...input)).not.toBe('took-free');
  });
});

describe('تبييت، وتطوير', () => {
  const FEN = 'rnbqk2r/pppp1ppp/5n2/2b1p3/4P3/3P1N2/PPP1BPPP/RNBQK2R w KQkq - 0 5';
  const REPLY: Line = [cp(0), 'e8g8 c1e3'];
  it('ثلاثة بيادق أمام الملك، للأبيض وللأسود', () => {
    expect(kindOf(FEN, 'e1g1', [cp(0), 'e1g1 e8g8'], REPLY)).toBe('castled');
    const black = 'rnbqk2r/pppp1ppp/5n2/2b1p3/4P3/3P1N1P/PPP2PP1/RNBQKB1R b KQkq - 0 4';
    expect(kindOf(black, 'e8g8', [cp(40), 'e8g8 f1e2'], [cp(-40), 'f1e2 f8e8'])).toBe('castled');
    const long = 'r3kbnr/pppqpppp/2n5/3p1b2/3P1B2/2NQ4/PPP1PPPP/R3KBNR w KQkq - 0 6';
    // القلعة على d1 وبيدق d راح: الملك مكشوف من جهة
    expect(kindOf(long, 'e1c1', [cp(0), 'e1c1 f5d3'], [cp(0), 'f5d3 e2d3'])).toBeNull();
  });

  it('لا يظهر: بيدق ناقص، أو نقلة ملك عادية، أو تبييت خطأ', () => {
    const open = FEN.replace('PPP1BPPP', 'PPP1BP1P');
    expect(kindOf(open, 'e1g1', [cp(0), 'e1g1 e8g8'], REPLY)).toBeNull();
    expect(kindOf(FEN, 'e1f1', [cp(0), 'e1f1 e8g8'], REPLY)).toBeNull();
    // الأفضل ياخذ بيدق e5، والبيدق صار سببًا
    expect(kindOf(FEN, 'e1g1', [cp(500), 'f3e5 e8g8'], REPLY)).toBe('missed-pawn');
  });

  it('طلّعت حصانًا أو فيلًا من مكانه الأول، مرة واحدة', () => {
    const start = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const best: Line = [cp(30), 'g1f3 b8c6'];
    expect(readYourMove(yours(start, 'g1f3', best, [cp(-30), 'b8c6 f1b5']))).toMatchObject({
      kind: 'developed',
      piece: { kind: 'n', square: 'f3' },
    });
    expect(kindOf(start, 'd1h5', best, [cp(20), 'b8c6 f1c4'])).toBeNull();
    const again = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3';
    expect(kindOf(again, 'f3g1', [cp(0), 'f3g1 g8f6'], [cp(0), 'g8f6 g1f3'])).toBeNull();
  });
});

describe('خطأ بلا سبب مثبت، ونقلة ضعيفة', () => {
  const FEN = '6k1/5ppp/8/8/8/8/5PPP/6K1 w';
  const best: Line = [cp(200), 'g1f1 g8f8 f1e2'];
  it('خطأ أو أكبر: فيه أحسن منها. الضعيفة: يسكت', () => {
    expect(kindOf(FEN, 'h2h3', best, [cp(100), 'g8f8 g1f1 f8e7'])).toBe('better-exists');
    expect(kindOf(FEN, 'h2h3', best, [cp(-120), 'g8f8 g1f1 f8e7'])).toBeNull();
  });
  it('السبب المثبت يسبق', () => {
    const queen = '6k1/5ppp/1q6/3N4/8/8/5PPP/6K1 w';
    const input = yours(queen, 'h2h3', [cp(800), 'd5b6 g8f8 g1f1'], [cp(0), 'b6d8 g1f1 g8f8']);
    expect(readYourMove(input)?.kind).toBe('missed-capture');
  });
});

it('حكم النقلة وحدها هو حكم شاشة التحليل، والمدح للجيد أو أفضل فقط', () => {
  const PRAISE = new Set(['saved', 'took-free', 'castled', 'developed']);
  let praised = 0;
  for (const game of [WON, LOST, DRAWN, LONG_WHITE, LONG_BLACK, TRADED]) {
    const lines = savedLines(game);
    const moves = classifyGame(game.moves, lines);
    for (const [ply, move] of moves.entries()) {
      const { fenBefore, uci, label } = move;
      // آخر نقلة قد تنهي المباراة بتعادل لا يظهر في الموقف وحده
      const input = { fenBefore, uci, before: lines[ply] ?? [], after: lines[ply + 1] ?? [] };
      const { good, bad, loss } = judgeMove(input);
      expect(loss, move.san).toBeCloseTo(move.loss, 9);
      expect(good, move.san).toBe(['great', 'best', 'good'].includes(label));
      expect(bad, move.san).toBe(['mistake', 'miss', 'blunder'].includes(label));
      const last = moves[ply - 1];
      const found = readYourMove({ ...input, previous: last ?? null });
      if (found && PRAISE.has(found.kind)) {
        praised += 1;
        expect(good, move.san).toBe(true);
      }
      if (bad) expect(found, move.san).not.toBeNull();
    }
  }
  expect(praised).toBeGreaterThan(20);
}, 60_000);

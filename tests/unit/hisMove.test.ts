import { describe, expect, it } from 'vitest';
import { passPosition, readHisMove } from '../../src/coach/hisMove';
import { cp, linesOf, passed, play, type Line } from '../coach/lines';

const full = (fen: string) => (fen.split(' ').length > 3 ? fen : `${fen} - - 0 9`);

/** نقلته في موقف، وأفضل خط لك بعدها، وخطه لو مرّرت دورك. */
function his(position: string, uci: string, best: Line, ifPass: Line | null, yours?: [string, string]) {
  const fenBefore = full(position);
  const now = play(fenBefore, uci);
  play(now, best[1]);
  if (ifPass) play(passed(now), ifPass[1]);
  return readHisMove({
    fenBefore,
    uci,
    yours: yours ? { fenBefore: full(yours[0]), uci: yours[1] } : null,
    now: linesOf(best),
    ifPass: ifPass && linesOf(ifPass),
  });
}

describe('يهدد قطعة لك', () => {
  /** الصورة 01: 5...b5 على الفيل c4. */
  const ITALIAN = 'r1bqkbnr/1pp2ppp/p1np4/4p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 b kq - 0 5';
  const MOVES_AWAY: Line = [cp(92), 'c4d5 g8e7 a2a4'];
  const TAKES: Line = [cp(567), 'b5c4 d3c4 f8e7 b1c3'];

  it('موقف الصورة 01: القطعة والمهاجم وما تخسره وتاخذه', () => {
    expect(his(ITALIAN, 'b7b5', MOVES_AWAY, TAKES)).toMatchObject({
      kind: 'threat',
      moved: { kind: 'p', square: 'b5' },
      attacker: { kind: 'p', square: 'b5' },
      target: { kind: 'b', square: 'c4' },
      targets: [{ square: 'c4' }],
      cost: { lose: { kind: 'b' }, take: { kind: 'p' } },
      focus: ['c4'],
    });
  });

  it('للأسود، بلا مقابل، والمهاجم غير القطعة التي تحركت', () => {
    // الحصان يفتح خط الفيل g2 على القلعة a8 المكشوفة
    const fen = 'r5k1/5ppp/8/8/4N3/8/5PBP/6K1 w';
    const found = his(fen, 'e4c5', [cp(-300), 'a8b8 g1f1 g8f8'], [cp(800), 'g2a8 g8f8 g1f1']);
    expect(found).toMatchObject({
      kind: 'threat',
      moved: { kind: 'n', square: 'c5' },
      attacker: { kind: 'b', square: 'g2' },
      target: { kind: 'r', square: 'a8' },
      cost: { lose: { kind: 'r' }, take: null },
    });
  });

  it('شوكة: كل قطعة مهددة جواب صحيح', () => {
    const fen = '6k1/5ppp/3pp3/8/3N1B2/8/5PPP/6K1 b';
    const found = his(fen, 'e6e5', [cp(-100), 'f4g3 e5d4 g1f1'], [cp(300), 'e5d4 g1f1 g8f8']);
    expect(found).toMatchObject({ kind: 'threat', target: { square: 'd4' } });
    const squares = found.kind === 'threat' ? found.targets.map(({ square }) => square) : [];
    expect(squares.sort()).toEqual(['d4', 'f4']);
  });

  it('ما تاخذه من الرقعة: المحرك يلعب نقلة قبل أن يرد، وعندك رد', () => {
    // 6...Bg4 من مباراة: بعد 7...Bxd1 المحرك يلعب Bxf7+ أولًا، والقلعة تقدر تاخذ الفيل
    const fen = 'rnbq1rk1/ppp1ppbp/3p1np1/6N1/2B1P3/2N5/PPPP1PPP/R1BQ1RK1 b - - 7 6';
    const found = his(fen, 'c8g4', [cp(100), 'd1e1 b8c6 h2h3'], [cp(700), 'g4d1 c4f7 f8f7 f1d1 f7f8']);
    expect(found).toMatchObject({
      target: { kind: 'q', square: 'd1' },
      cost: { lose: { kind: 'q' }, take: { kind: 'b' } },
    });
  });

  it('عندك رد، لكنه يخسّرك أكثر: لا نقول «وتاخذ»', () => {
    // الفيل ياخذ القلعة، والوزير يقدر يرد، والقلعة على d8 وراه
    const fen = '3r2k1/5ppp/8/b7/3R4/3Q4/5PPP/6K1 b';
    const found = his(fen, 'a5b6', [cp(500), 'd4d8 b6d8 d3d8'], [cp(700), 'b6d4 g1f1 d4f6 f1e2']);
    expect(found).toMatchObject({ kind: 'threat', target: { square: 'd4' }, cost: 'more' });
  });

  it.each<[string, string, string, Line, Line | null]>([
    ['المحرك لا يؤكد: تركها لا يضرك', ITALIAN, 'b7b5', MOVES_AWAY, [cp(-60), 'b5c4 d3c4 f8e7 b1c3']],
    ['المحرك يفضّل نقلة ثانية على أكلها', ITALIAN, 'b7b5', MOVES_AWAY, [cp(567), 'g8e7 c4b3 a6a5']],
    ['لم نحلل «لو مرّرت»', ITALIAN, 'b7b5', MOVES_AWAY, null],
    ['الخط مقطوع في نص التبادل', ITALIAN, 'b7b5', MOVES_AWAY, [cp(567), 'b5c4']],
    [
      'كانت مهددة من قبل، ونقلته لم تضف شيئًا',
      'r1bqkbnr/2p2ppp/p1np4/1p2p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 b kq - 0 5',
      'h7h6',
      [cp(92), 'c4d5 g8e7 a2a4'],
      [cp(567), 'b5c4 d3c4 f8e7 b1c3'],
    ],
    [
      'محمية وبنفس القيمة',
      '6k1/5ppp/2n5/8/3N4/4P3/5PPP/6K1 b',
      'c6b4',
      [cp(0), 'd4f3 b4c6 g1f1'],
      [cp(0), 'b4d5 g1f1 g8f8'],
    ],
    [
      'بيدق فقط',
      '6k1/5ppp/2n5/8/3P4/8/5PPP/6K1 b',
      'c6b4',
      [cp(100), 'd4d5 b4d5 g1f1'],
      [cp(100), 'b4d5 g1f1 g8f8'],
    ],
  ])('لا يظهر: %s', (_, fen, uci, best, ifPass) => {
    expect(his(fen, uci, best, ifPass).kind).not.toBe('threat');
  });

  it('بيدق مربوط لا يهدد: 9.c3 والحصان على d4', () => {
    // البيدق على c3 مربوط بالملك، فما يقدر ياخذ d4. يقدر ياخذ الفيل الذي يربطه
    const fen = 'r1bq1rk1/ppp2ppp/3p1n2/8/1b1nP1P1/3PBN1P/PPP2P2/RN1QKB1R w KQ - 0 9';
    const best: Line = [cp(-100), 'd4f3 d1f3 b4a5 b1d2'];
    const found = his(fen, 'c2c3', best, [cp(674), 'c3b4 d4f3 d1f3 d6d5']);
    expect(found).toMatchObject({
      kind: 'threat',
      attacker: { square: 'c3' },
      target: { square: 'b4' },
    });
    // الحصان مهدد فعلًا، لكن بالفيل على e3
    expect(his(fen, 'c2c3', best, [cp(750), 'e3d4 d6d5 e4e5'])).toMatchObject({
      attacker: { square: 'e3' },
      target: { square: 'd4' },
    });
  });
});

describe('ما حصل على الرقعة', () => {
  const best: Line = [cp(0), 'g1f1'];
  it('أكل: وتقدر ترد فقط إذا الرد لا يخسّرك أكثر', () => {
    const game = 'r2qkb1r/ppp2ppp/2n2n2/3pP3/5Bb1/3BPN2/PPP2PPP/RN1QK2R b KQkq - 0 6';
    expect(his(game, 'g4f3', [cp(252), 'd1f3 f6d7'], null)).toMatchObject({
      kind: 'took',
      lost: { kind: 'n', square: 'f3' },
      taker: { kind: 'b', square: 'f3' },
      canRetake: true,
      back: false,
      check: false,
    });
    // 6.Bxg5: وزيرك يصل للفيل، والحصان يحميه
    const guarded = 'rnbqk1nr/pppp3p/8/2b2pp1/8/2NP1N2/PPP2PPP/R1BQKB1R w KQkq - 0 6';
    expect(his(guarded, 'c1g5', [cp(-300), 'g8f6 d1e2'], null)).toMatchObject({
      kind: 'took',
      canRetake: false,
    });
  });

  it('أكل ومعه تهديد ثانٍ: يُذكر فقط إذا ما تقدر ترد على الآكل', () => {
    // 6...Bxf3 يهدد الوزير على d1 أيضًا، لكنك تاخذ الفيل
    const game = 'r2qkb1r/ppp2ppp/2n2n2/3pP3/5Bb1/3BPN2/PPP2PPP/RN1QK2R b KQkq - 0 6';
    const queen: Line = [cp(600), 'f3d1 e1d1 f6g4 d1e2'];
    expect(his(game, 'g4f3', [cp(252), 'd1f3 f6d7'], queen)).toMatchObject({
      kind: 'took',
      canRetake: true,
      threat: null,
    });
    // الحصان ياخذ بيدقًا محميًا بالوزير، ويهدد القلعة
    const fork = '6k1/5ppp/8/5q2/1n6/8/P1P2PPP/R5K1 b';
    const found = his(fork, 'b4c2', [cp(-300), 'a1c1 c2d4 g1f1'], [cp(700), 'c2a1 g1f1 f5b1 f1e2']);
    expect(found).toMatchObject({
      kind: 'took',
      canRetake: false,
      threat: { attacker: { square: 'c2' }, target: { square: 'a1' } },
    });
  });

  it('رد على أكلك في المربع نفسه، والأخذ بالمرور، ومع كش', () => {
    const before = '6k1/5ppp/4p3/3n4/8/2N5/5PPP/6K1 w';
    const after = play(full(before), 'c3d5');
    expect(his(after, 'e6d5', best, null, [before, 'c3d5'])).toMatchObject({ kind: 'took', back: true });
    // نقلتك على المربع نفسه لم تكن أكلًا
    const quiet = '6k1/5ppp/4p3/8/8/2N5/5PPP/6K1 w';
    expect(
      his(play(full(quiet), 'c3d5'), 'e6d5', best, null, [quiet, 'c3d5']),
    ).toMatchObject({ kind: 'took', back: false });
    const passant = '6k1/5ppp/8/8/2Pp4/8/5PPP/6K1 b - c3 0 9';
    expect(his(passant, 'd4c3', best, null)).toMatchObject({
      kind: 'took',
      lost: { kind: 'p', square: 'c4' },
      taker: { square: 'c3' },
    });
    const check = '6k1/5ppp/8/8/8/3q4/3P4/3R2K1 b';
    expect(his(check, 'd3d2', [cp(0), 'd1d2'], null)).toMatchObject({ kind: 'took', check: false });
    const mating = '3r2k1/5ppp/8/8/8/8/5PPP/3R1NK1 b';
    expect(his(mating, 'd8d1', [cp(-500), 'h2h3'], null)).toMatchObject({ kind: 'took', check: false });
    const real = '3r2k1/5ppp/8/8/8/2N5/5PPP/3R2K1 b';
    expect(his(real, 'd8d1', [cp(0), 'c3d1'], null)).toMatchObject({ kind: 'took', check: true });
  });

  it('كش: القطعة التي تعطي الكش، حتى لو انكشفت', () => {
    const fen = '4r1k1/5ppp/8/8/4n3/8/3P1PPP/4K3 b';
    expect(his(fen, 'e4c5', [cp(-300), 'e1d1'], null)).toMatchObject({
      kind: 'checked',
      by: { kind: 'r', square: 'e8' },
      focus: ['e1'],
    });
  });

  it('هرب من تهديدك، وليس إذا انتقل إلى خطر', () => {
    const fen = '6k1/5ppp/8/3q4/8/2N5/5PPP/6K1 b';
    expect(his(fen, 'd5d8', best, null)).toMatchObject({
      kind: 'escaped',
      piece: { kind: 'q', square: 'd8' },
      from: 'd5',
    });
    expect(his(fen, 'd5b5', [cp(900), 'c3b5'], null).kind).not.toBe('escaped');
    expect(his('6k1/5ppp/8/3q4/8/8/5PPP/6K1 b', 'd5d8', best, null).kind).not.toBe('escaped');
  });

  it('تبييت، وطلّع قطعة من مكانها الأول فقط', () => {
    expect(his('4k2r/5ppp/8/8/8/8/5PPP/6K1 b k - 0 9', 'e8g8', best, null).kind).toBe('he-castled');
    expect(his('6k1/5ppp/8/8/8/8/5PPP/6K1 b', 'g8f8', best, null).kind).not.toBe('he-castled');
    const start = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    expect(his(start, 'b8c6', [cp(30), 'g1f3'], null)).toMatchObject({
      kind: 'he-developed',
      piece: { kind: 'n', square: 'c6' },
    });
    const later = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3';
    expect(his(later, 'c6d4', [cp(80), 'c2c3'], null).kind).not.toBe('he-developed');
  });
});

describe('نقلة هادية', () => {
  const FRENCH = 'rnbqkbnr/pp3ppp/4p3/2pp4/3P4/2P1PN2/PP3PPP/RNBQKB1R b KQkq - 0 4';
  const best: Line = [cp(61), 'b2b3 c4b3 a2b3'];
  it('المحرك يؤكد أن تمرير الدور لا يضرك', () => {
    expect(his(FRENCH, 'c5c4', best, [cp(-3), 'a7a6 a2a4 g8f6']).kind).toBe('quiet');
  });

  it.each<[string, string, string, Line, Line | null]>([
    ['لم نحلل «لو مرّرت»', FRENCH, 'c5c4', best, null],
    ['التمرير يضرك، ولا نعرف السبب', FRENCH, 'c5c4', best, [cp(60), 'a7a6 a2a4 g8f6']],
    ['خطه يكسب قطعة بعدها', FRENCH, 'c5c4', best, [{ mate: 5 }, 'a7a6 a2a4 g8f6']],
    [
      'بيدق مكشوف له',
      'rnbqk2r/pppp1ppp/5n2/2b1p3/4P3/3P1N2/PPP2PPP/RNBQKB1R w KQkq - 0 4',
      'h2h3',
      [cp(0), 'e8g8 f1e2 f8e8'],
      [cp(20), 'b1c3 e8g8 f1e2'],
    ],
    [
      'يهاجم قطعة محمية: ما نقول «ما أهدد»',
      '6k1/5ppp/8/8/8/1n1P4/2N2PPP/6K1 b - - 0 9',
      'b3a1',
      [cp(0), 'c2a1 g8f8'],
      [cp(0), 'g8f8 g1f1 f8e7'],
    ],
    [
      'الموقف خسران',
      FRENCH,
      'c5c4',
      [cp(-700), 'b2b3 c4b3 a2b3'],
      [cp(700), 'a7a6 a2a4 g8f6'],
    ],
  ])('لا نقولها: %s', (_, fen, uci, line, ifPass) => {
    expect(his(fen, uci, line, ifPass).kind).toBe('unclear');
  });
});

describe('متى نحتاج تحليل «لو مرّرت دورك»', () => {
  const START = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
  it('لتهديد محتمل أو نقلة هادية، لا لغيرها ولا في الكش', () => {
    const italian = 'r1bqkbnr/1pp2ppp/p1np4/4p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 b kq - 0 5';
    expect(passPosition({ fenBefore: italian, uci: 'b7b5', yours: null })).toBe(
      passed(play(italian, 'b7b5')),
    );
    expect(passPosition({ fenBefore: START, uci: 'a7a6', yours: null })).not.toBeNull();
    expect(passPosition({ fenBefore: START, uci: 'b8c6', yours: null })).toBeNull();
    const check = '4r1k1/5ppp/8/8/4n3/8/3P1PPP/4K3 b - - 0 9';
    expect(passPosition({ fenBefore: check, uci: 'e4c5', yours: null })).toBeNull();
  });
});

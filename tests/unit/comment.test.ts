import { describe, expect, it } from 'vitest';
import { commentOnRound, type Chattiness, type Round } from '../../src/coach/comment';
import { cp, linesOf, passed, play, type Line } from '../coach/lines';

interface Turn {
  fen: string;
  yours: string;
  best: Line;
  reply: Line;
  his: string;
  now: Line;
  ifPass?: Line;
}

/** دور كامل: نقلتك من الموقف، ثم رده، وخطوط المحرك في كل موقف. كل خط يُلعب للتأكد أنه قانوني. */
function round({ fen, yours, best, reply, his, now, ifPass }: Turn): Round {
  const after = play(fen, yours);
  const position = play(after, his);
  play(fen, best[1]);
  play(after, reply[1]);
  play(position, now[1]);
  if (ifPass) play(passed(position), ifPass[1]);
  return {
    yours: { fenBefore: fen, uci: yours, before: linesOf(best), after: linesOf(reply), previous: null },
    his: { fenBefore: after, uci: his },
    now: linesOf(now),
    ifPass: ifPass ? linesOf(ifPass) : null,
  };
}
const kindOf = (turn: Turn, style: Chattiness = 'chatty', asked: Round['asked'] = []) =>
  commentOnRound({ ...round(turn), asked: asked ?? [] }, style)?.kind ?? null;

/** نقلة تطوير جيدة، ورد هادي. */
const START = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const KNIGHT: Turn = {
  fen: START,
  yours: 'g1f3',
  best: [cp(30), 'g1f3 b8c6'],
  reply: [cp(-30), 'b8c6 f1b5'],
  his: 'b8c6',
  now: [cp(30), 'f1b5 a7a6'],
};

describe('جملة واحدة للدور', () => {
  it('تعليق نقلتك يبقى إذا كانت نقلته عادية، وبدونه نتكلم عن نقلته', () => {
    expect(kindOf(KNIGHT)).toBe('developed');
    const pawn: Turn = {
      ...KNIGHT,
      yours: 'a2a3',
      best: [cp(30), 'g1f3 b8c6'],
      reply: [cp(0), 'b8c6 g1f3'],
    };
    expect(kindOf(pawn)).toBe('he-developed');
  });

  it('أكله وكشه وتهديده تسبق الكلام عن نقلتك', () => {
    const taken: Turn = {
      fen: 'r2qkb1r/ppp2ppp/2n2n2/3pP3/5Bb1/2P1PN2/PP3PPP/RN1QKB1R w KQkq - 0 6',
      yours: 'f1e2',
      best: [cp(100), 'f1e2 f6d7'],
      reply: [cp(-100), 'g4f3 e2f3 f6d7'],
      his: 'g4f3',
      now: [cp(100), 'e2f3 f6d7'],
    };
    expect(kindOf(taken)).toBe('took');
    const threatened: Turn = {
      fen: 'r1bqkbnr/1pp2ppp/p1np4/4p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5',
      yours: 'e1g1',
      best: [cp(30), 'e1g1 g8f6'],
      reply: [cp(-30), 'g8f6 c2c3'],
      his: 'b7b5',
      now: [cp(92), 'c4d5 g8e7'],
      ifPass: [cp(567), 'b5c4 d3c4 f8e7 b1c3'],
    };
    expect(kindOf(threatened)).toBe('threat');
    // سألك عنه في توقف، فلا يعيده
    expect(kindOf(threatened, 'chatty', ['threat'])).toBe('castled');
  });

  it('مات في نقلة قبل كل شيء', () => {
    const scholar: Turn = {
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 0 4',
      yours: 'd1h5',
      best: [cp(30), 'd2d3 f8c5'],
      reply: [cp(-10), 'f6h5 g1f3'],
      his: 'a7a6',
      now: [{ mate: 1 }, 'h5f7'],
    };
    expect(kindOf(scholar)).toBe('mate-in-one');
    expect(kindOf(scholar, 'calm')).toBe('mate-in-one');
  });
});

describe('خطؤك بعد رده', () => {
  const HUNG: Turn = {
    fen: '6k1/5ppp/5b2/8/3N4/8/5PPP/6K1 w - - 0 9',
    yours: 'h2h3',
    best: [cp(0), 'd4f3 f6b2 g2g3'],
    reply: [cp(300), 'f6d4 g1f1 d4b2'],
    his: 'g7g6',
    now: [cp(0), 'd4f3 g8f8 g1f1'],
    ifPass: [cp(300), 'f6d4 g1f1 d4b2'],
  };
  it('ما أخذها: ما زالت مكشوفة فنقولها. أخذها: نتكلم عن أكله', () => {
    expect(kindOf(HUNG)).toBe('hung-piece');
    const { ifPass: _, ...taken } = { ...HUNG, his: 'f6d4', now: [cp(-300), 'g1f1 d4b2'] as Line };
    expect(kindOf(taken)).toBe('took');
  });

  it('راح الخطر برده: لا نقول جملة لم تعد صحيحة', () => {
    const { ifPass: _, ...gone } = { ...HUNG, his: 'f6d8', now: [cp(0), 'g1f1 d8b6'] as Line };
    expect(kindOf(gone)).not.toBe('hung-piece');
  });

  it('فرصة فاتتك: إذا راحت نشرحها، وإذا ما زالت نلمّح فقط', () => {
    const missed: Turn = {
      fen: '6k1/5ppp/1q6/3N4/8/8/5PPP/6K1 w - - 0 9',
      yours: 'h2h3',
      best: [cp(800), 'd5b6 g8f8 g1f1'],
      reply: [cp(0), 'b6d8 g1f1 g8f8'],
      his: 'b6d8',
      now: [cp(0), 'd5c3 g8f8 g1f1'],
    };
    expect(kindOf(missed)).toBe('missed-capture');
    const still = { ...missed, his: 'g8f8', now: [cp(800), 'd5b6 f8e8 g1f1'] as Line };
    expect(kindOf(still)).toBe('still-there');
  });

  it('النقلة الفائتة ما زالت ممكنة: لا نذكر مربعها أبدًا', () => {
    // 6.a3 يطرد الحصان من b4. لعب 6.c4، وبعد 6...d6 ما زالت a3 ممكنة
    const pawn: Turn = {
      fen: 'r1bqkbnr/pp1p1ppp/8/2pP4/1n6/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 6',
      yours: 'c2c4',
      best: [cp(200), 'a2a3 b4a6 c2c4'],
      reply: [cp(-80), 'd7d6 a2a3 b4a6'],
      his: 'd7d6',
      now: [cp(80), 'f1e2 g8f6 e1g1'],
    };
    expect(kindOf(pawn)).toBe('better-exists');
    expect(kindOf({ ...pawn, now: [cp(80), 'a2a3 b4a6 f1e2'] })).toBe('still-there');
    // الحصان راح، فما بقي ما نكشفه: البيدق على a3 من نقلة ثانية
    const played: Turn = { ...pawn, his: 'b4c2', now: [cp(80), 'd1c2 g8f6'] };
    expect(kindOf(played)).toBe('checked');
  });

  it('«أنقذت قطعتك» لا تبقى إذا صارت مهددة من جديد', () => {
    const saved: Turn = {
      fen: 'rn2kb1r/ppp1q1p1/3ppn1p/4p1N1/4P3/3P4/PPP2PPP/RNBQ1RK1 w kq - 0 8',
      yours: 'g5f3',
      best: [cp(9), 'g5f3 g7g5 c2c3'],
      reply: [cp(-9), 'b8d7 c2c3 g7g5'],
      his: 'b8d7',
      now: [cp(9), 'c2c3 g7g5'],
    };
    expect(kindOf(saved)).toBe('saved');
    const attacked: Turn = {
      ...saved,
      fen: 'rn2kb1r/ppp1q3/3ppn1p/6N1/3Pp1p1/8/PPP2PPP/RNBQ1RK1 w kq - 0 8',
      yours: 'g5h3',
      best: [cp(9), 'g5h3 g4h3 g2h3'],
      reply: [cp(-9), 'g4h3 g2h3'],
      his: 'a7a6',
      now: [cp(9), 'h3f4 e6e5'],
    };
    expect(kindOf(attacked)).not.toBe('saved');
  });
});

describe('تأكيد ثانٍ من الموقف بعد رده', () => {
  it('المدح يسقط إذا نقصت فرصتك بعد رده', () => {
    expect(kindOf({ ...KNIGHT, now: [cp(-10), 'f1b5 a7a6'] })).toBe('developed');
    expect(kindOf({ ...KNIGHT, now: [cp(-60), 'f1b5 a7a6'] })).toBe('he-developed');
  });

  it('«فيه أحسن منها» تسقط إذا رجعت فرصتك', () => {
    const weak: Turn = {
      fen: START,
      yours: 'a2a3',
      best: [cp(200), 'g1f3 b8c6'],
      reply: [cp(0), 'b8c6 g1f3'],
      his: 'h7h6',
      now: [cp(0), 'g1f3 b8c6'],
    };
    expect(kindOf(weak)).toBe('better-exists');
    expect(kindOf({ ...weak, now: [cp(180), 'g1f3 b8c6'] })).toBeNull();
  });
});

describe('«هادي»', () => {
  it('يسكت عن التطوير والأكل العادي، ويقول التبييت', () => {
    expect(kindOf(KNIGHT, 'calm')).toBeNull();
    const castles: Turn = {
      fen: 'rnbqk2r/pppp1ppp/5n2/2b1p3/4P3/3P1N2/PPP1BPPP/RNBQK2R w KQkq - 0 5',
      yours: 'e1g1',
      best: [cp(0), 'e1g1 e8g8'],
      reply: [cp(0), 'e8g8 c1e3'],
      his: 'e8g8',
      now: [cp(0), 'c1e3 c5e3'],
    };
    expect(kindOf(castles, 'calm')).toBe('castled');
  });
});

describe('الموقف محسوم', () => {
  // وزيره ياخذ بيدقًا، وأنت متقدم بقلعتين
  const CHECKS: Turn = {
    fen: '6k1/5pp1/7p/8/8/1q6/1P3PPP/R2QR1K1 w - - 0 25',
    yours: 'h2h3',
    best: [cp(1500), 'd1b3 g7g6'],
    reply: [cp(-1500), 'b3b2 e1e8'],
    his: 'b3b2',
    now: [cp(1500), 'e1e8'],
  };
  const now = (score: number): Line => [cp(score), CHECKS.now[1]];
  const best = (score: number): Line => [cp(score), CHECKS.best[1]];

  it('أكل عادي: يسكت، سواء كنت الفائز أو الخاسر', () => {
    expect(kindOf(CHECKS)).toBeNull();
    expect(kindOf({ ...CHECKS, best: best(-1500), now: now(-1500) })).toBeNull();
    // الأكل نفسه في موقف غير محسوم له تعليق
    expect(kindOf({ ...CHECKS, best: best(300), now: now(300) })).toBe('took');
  });

  it('الأكل الذي حسمه مهم', () => {
    expect(kindOf({ ...CHECKS, best: best(100), now: now(-1500) })).toBe('took');
  });

  it('يبقى المهم: مات في نقلة، وتهديد قطعة', () => {
    const backRank = { ...CHECKS, fen: '6k1/5ppp/8/8/8/1q6/1P3PPP/R2QR1K1 w - - 0 25' };
    expect(kindOf({ ...backRank, now: [{ mate: 1 }, 'e1e8'] })).toBe('mate-in-one');
    const threatened: Turn = {
      fen: 'r1bqkbnr/1pp2ppp/p1np4/4p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5',
      yours: 'e1g1',
      best: [cp(-1000), 'e1g1 g8f6'],
      reply: [cp(1000), 'g8f6 c2c3'],
      his: 'b7b5',
      now: [cp(-1000), 'c4d5 g8e7'],
      ifPass: [cp(1900), 'b5c4 d3c4 f8e7 b1c3'],
    };
    // الفرصة 2%، ولا يمكن أن تنقص 10%: التهديد غير مؤكد، فيسكت
    expect(kindOf(threatened)).toBeNull();
    expect(kindOf({ ...threatened, best: [cp(1000), 'e1g1 g8f6'], now: [cp(1000), 'c4d5 g8e7'], ifPass: [cp(-300), 'b5c4 d3c4 f8e7 b1c3'] })).toBe('threat');
  });

  it('كش عادي يسكت عنه أيضًا', () => {
    const check: Turn = {
      fen: '6k1/5pp1/7p/8/8/2q5/6PP/3RR1K1 w - - 0 25',
      yours: 'h2h3',
      best: [cp(1500), 'd1d8 g8h7'],
      reply: [cp(-1500), 'c3c5 g1h1'],
      his: 'c3c5',
      now: [cp(1500), 'g1h1 g7g6'],
    };
    expect(kindOf(check)).toBeNull();
    expect(kindOf({ ...check, best: [cp(300), 'd1d8 g8h7'], now: [cp(300), 'g1h1 g7g6'] })).toBe('checked');
  });
});

it('لا شيء مثبت: يسكت', () => {
  const silent: Turn = {
    fen: START,
    yours: 'a2a3',
    best: [cp(30), 'g1f3 b8c6'],
    reply: [cp(0), 'b8c6 g1f3'],
    his: 'h7h6',
    now: [cp(30), 'g1f3 b8c6'],
  };
  expect(kindOf(silent)).toBeNull();
});

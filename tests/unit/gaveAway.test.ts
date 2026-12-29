import { describe, expect, it } from 'vitest';
import { classifyGame, givesAway, judgeMove } from '../../src/coach/classify';
import { reviewGame, type ReviewedMove } from '../../src/coach/gameReview';
import { gameSkills } from '../../src/coach/skills';
import type { Score } from '../../src/engine/stockfish/lines';
import { cp, linesOf as written } from '../coach/lines';
import { linesOf, USER_C } from '../games';

const mate = (moves: number): Score => ({ mate: moves });

/** الموقف نفسه باللون الثاني: الرقعة مقلوبة، والنقلات معها. */
const flipMove = (uci: string) => uci.replace(/[1-8]/g, (rank) => String(9 - Number(rank)));
const swapCase = (text: string) =>
  text.replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
function flipFen(fen: string): string {
  const [board = '', turn, castling = '-', passing = '-', ...counters] = fen.split(' ');
  const rows = swapCase(board).split('/').reverse().join('/');
  const rights = [...swapCase(castling)].sort().join('');
  return [rows, turn === 'w' ? 'b' : 'w', rights, flipMove(passing), ...counters].join(' ');
}

interface Case {
  fen: string;
  uci: string;
  best: [Score, string];
  reply: [Score, string];
}
const inputOf = ({ fen, uci, best, reply }: Case) => ({
  fenBefore: fen,
  uci,
  before: written(best),
  after: written(reply),
});
const flipped = ({ fen, uci, best, reply }: Case): Case => ({
  fen: flipFen(fen),
  uci: flipMove(uci),
  best: [best[0], flipMove(best[1])],
  reply: [reply[0], flipMove(reply[1])],
});

/** مواقف حقيقية من floor5.jsonl، وخطوطها من محرك التطبيق. كلها كانت «جيد» أو «ضعيفة». */
const MATE: Case = {
  // 28.Nxe4 وبعدها Bf3 كش مات، والملك كان يقدر يهرب إلى g1
  fen: 'rn2k1r1/p6p/3p1B2/2p2p2/4n1bP/1PN5/P6P/4R2K w q - 6 28',
  uci: 'c3e4',
  best: [cp(-887), 'h1g1 g4h3 f6g5 e8d7 c3e4 f5e4'],
  reply: [mate(1), 'g4f3'],
};
const ROOK: Case = {
  // 33...Re3 والفيل ياخذ القلعة
  fen: '8/2p4p/8/1p4k1/8/3r4/PB2B2P/R3K3 b - - 5 33',
  uci: 'd3e3',
  best: [cp(-598), 'd3h3 a1c1 h3h2 c1c7 g5g6 e2d3 g6g5 c7c5 g5h6'],
  reply: [cp(849), 'b2c1 g5f4 c1e3 f4e3 a1d1 e3f4 e2b5 c7c5'],
};
const TWO: Case = {
  // 15.Kf1 تخسّر أكثر من قلعة
  fen: 'r3k2r/ppp2ppp/8/4p3/1b2q3/PB5P/1P2KP1P/1RB4R w kq - 0 15',
  uci: 'e2f1',
  best: [cp(-643), 'c1e3 e8c8 h1d1 d8d1 b1d1 e4c6 b3f7 c6b5 d1d3'],
  reply: [cp(2102), 'e4h1 f1e2 h1e4 c1e3 e4b1 a3b4 b1b2 e2f3 b2b3'],
};

describe('نقلة تسلّم المباراة أو قطعة وفرصتك قريبة من صفر', () => {
  const BOTH: [string, Case, 'mistake' | 'blunder'][] = [
    ['سمحت بكش مات في نقلة', MATE, 'blunder'],
    ['خسرت 3 بعد أن هدأ الخط', ROOK, 'mistake'],
    ['خسرت 5 أو أكثر', TWO, 'blunder'],
  ];
  it.each(BOTH)('%s، بالأبيض وبالأسود', (_, one, label) => {
    expect(givesAway(inputOf(one))).toBe(label);
    expect(givesAway(inputOf(flipped(one)))).toBe(label);
  });

  it('المات قادم مهما لعبت: النقلة ليست السبب', () => {
    expect(givesAway(inputOf({ ...MATE, best: [mate(-2), MATE.best[1]] }))).toBeNull();
  });

  it('مات في نقلتين ليس من هذه القاعدة: لا قطعة راحت', () => {
    const slower: Case = { ...MATE, reply: [mate(2), 'g4h3 e4d6'] };
    expect(givesAway(inputOf(slower))).toBeNull();
  });

  it('الشرطان معًا: قطعة بلا نزول 250، أو نزول 250 بلا قطعة، لا يكفي', () => {
    // نزل 249 فقط
    expect(givesAway(inputOf({ ...ROOK, reply: [cp(598 + 249), ROOK.reply[1]] }))).toBeNull();
    expect(givesAway(inputOf({ ...ROOK, reply: [cp(598 + 250), ROOK.reply[1]] }))).toBe('mistake');
    // التقييم انهار والقطع كما هي في الخط
    expect(givesAway(inputOf({ ...ROOK, reply: [cp(2000), 'a1c1 g5f4 a2a3 f4e5'] }))).toBeNull();
  });

  it('الأفضل يخسر القطعة نفسها: ليست أسوأ منه بثلاثة', () => {
    // الأفضل يخسر بيدقًا، ونقلته ثلاثة: الفرق اثنان
    const same: Case = { ...ROOK, best: [cp(-598), 'd3d7 e2b5 d7d6 a1c1 h7h5'] };
    expect(givesAway(inputOf(same))).toBeNull();
  });

  it('خط ينقطع في نص الأكل لا يثبت شيئًا', () => {
    expect(givesAway(inputOf({ ...ROOK, reply: [cp(849), 'e2b5'] }))).toBeNull();
  });
});

describe('فائز بوضوح: 90% قبلها وبعدها', () => {
  // 91% عند 628 سنتي بيدق تقريبًا، و89% عند 568
  const [over, under] = [628, 568];
  const won = (before: number, after: number): Case => ({
    ...ROOK,
    best: [cp(before), ROOK.best[1]],
    reply: [cp(-after), ROOK.reply[1]],
  });

  it.each([
    ['قبلها وبعدها فوق 90%: لا تُطبَّق', won(over + 300, over), null],
    ['بعدها نزلت عن 90%: تُطبَّق', won(over + 300, under), 'mistake'],
    ['قبلها أقل من 90%: تُطبَّق', won(under, under - 300), 'mistake'],
  ] as const)('%s، بالأبيض وبالأسود', (_, one, label) => {
    expect(givesAway(inputOf(one))).toBe(label);
    expect(givesAway(inputOf(flipped(one)))).toBe(label);
  });

  it('سماح بكش مات في نقلة يبقى خطأ كبيرًا مهما كنت فائزًا', () => {
    const lost: Case = { ...MATE, best: [cp(2000), MATE.best[1]] };
    expect(givesAway(inputOf(lost))).toBe('blunder');
    expect(givesAway(inputOf(flipped(lost)))).toBe('blunder');
  });
});

describe('في مباراة كاملة', () => {
  const moves = classifyGame(USER_C.moves, linesOf(USER_C));
  const at = (n: number, side: string) => moves.find((move) => move.n === n && move.side === side);

  it('نقلتا المدرب في مباراة المستخدم الثالثة: حصان راح، ومات في نقلة', () => {
    expect(at(13, 'b')).toMatchObject({ san: 'Nxc4', label: 'mistake', gaveAway: true });
    expect(at(29, 'b')).toMatchObject({ san: 'b4', label: 'blunder', gaveAway: true });
    expect(at(29, 'b')?.loss).toBeLessThan(1);
    expect(moves.filter(({ gaveAway }) => gaveAway)).toHaveLength(2);
  });

  it('الدقة ومستوى الأداء لا يتغيران', () => {
    const { summary } = reviewGame(USER_C.moves, linesOf(USER_C), 'w', 700);
    expect(summary.w).toMatchObject({ accuracy: 79, performance: 950 });
    expect(summary.b).toMatchObject({ accuracy: 80, performance: 1000 });
  });

  it('في «أهم اللحظات» بعد الأخطاء التي نزّلت الفرصة أكثر، ولها سبب مثبت', () => {
    const { mine, moments } = reviewGame(USER_C.moves, linesOf(USER_C), 'b');
    const gave = mine.filter((move) => move.gaveAway);
    expect(gave.map(({ explanation }) => explanation?.kind)).toEqual(['hung-piece', 'ignored-mate']);
    const kept = moments.filter((move) => !move.gaveAway && move.label !== 'great');
    for (const move of moments.filter((one) => one.gaveAway)) {
      for (const other of kept) expect(other.loss).toBeGreaterThanOrEqual(move.loss);
    }
  });
});

it('التدريب و«جرّبها بنفسك» بالحكم نفسه: خطأ، وليست قريبة من الأفضل', () => {
  expect(judgeMove(inputOf(TWO))).toMatchObject({ good: false, bad: true });
  expect(judgeMove(inputOf(MATE))).toMatchObject({ good: false, bad: true });
  expect(judgeMove(inputOf({ ...ROOK, reply: [cp(598 + 100), ROOK.reply[1]] })).good).toBe(true);
});

it('المهارات تُقاس كما قيس المتوقع: ما سلّمته في موقف خسران لا يغيّرها', () => {
  const move = (label: string, gaveAway: boolean) =>
    ({ n: 12, loss: 2, label, gaveAway, explanation: { kind: 'hung-piece' } }) as unknown as ReviewedMove;
  expect(gameSkills([move('blunder', true)])).toEqual({ protect: 0, threats: 0, plan: { good: 1, total: 1 } });
  expect(gameSkills([move('blunder', false)])).toEqual({ protect: 1, threats: 0, plan: { good: 0, total: 1 } });
});

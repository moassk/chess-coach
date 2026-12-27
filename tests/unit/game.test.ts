import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { Game, PROMOTION_PIECES } from '../../src/engine/game';
import { KIWIPETE, perft } from '../perft';

const play = (moves: string, fen?: string) =>
  new Game(moves.split(' ').filter(Boolean), fen).position;
const uciFrom = (fen: string, from: string) =>
  new Game([], fen).position.legal.filter((move) => move.from === from).map((move) => move.uci);

describe('perft', () => {
  it.each([
    [1, 20],
    [2, 400],
    [3, 8902],
  ])('موقف البداية، عمق %i', (depth, nodes) => {
    expect(perft(undefined, depth)).toBe(nodes);
  });

  it.each([
    [1, 48],
    [2, 2039],
  ])('Kiwipete، عمق %i', (depth, nodes) => {
    expect(perft(KIWIPETE, depth)).toBe(nodes);
  });

  // عبر Game يحتاج 15 ثانية، فهو في tests/maia/perft.test.ts. هنا المكتبة مباشرة.
  it('Kiwipete، عمق 3', () => {
    expect(new Chess(KIWIPETE).perft(3)).toBe(97862);
  });
});

describe('التبييت', () => {
  const OPEN = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';

  it('بنوعيه للونين، وتتحرك القلعة مع الملك', () => {
    expect(uciFrom(OPEN, 'e1')).toEqual(expect.arrayContaining(['e1g1', 'e1c1']));
    expect(play('e1g1', OPEN).lastSteps).toEqual([
      { from: 'e1', to: 'g1' },
      { from: 'h1', to: 'f1' },
    ]);
    expect(play('e1c1', OPEN).lastSteps[1]).toEqual({ from: 'a1', to: 'd1' });
    const black = OPEN.replace(' w ', ' b ');
    expect(play('e8g8', black).fen.startsWith('r4rk1/')).toBe(true);
    expect(play('e8c8', black).fen.startsWith('2kr3r/')).toBe(true);
  });

  it.each([
    ['الملك في كش', 'r3k2r/8/8/8/4r3/8/8/R3K2R w KQkq - 0 1', []],
    ['مربع العبور مهدد', '4k3/8/8/8/5r2/8/8/R3K2R w KQ - 0 1', ['e1c1']],
    ['مربع الوصول مهدد', '4k3/8/8/8/6r1/8/8/R3K2R w KQ - 0 1', ['e1c1']],
    ['b1 مهدد فقط، وهذا لا يمنع', '4k3/8/8/8/1r6/8/8/R3K2R w KQ - 0 1', ['e1c1', 'e1g1']],
    ['قطعة في الطريق', '4k3/8/8/8/8/8/8/RN2K1NR w KQ - 0 1', []],
    ['فقد الحق', '4k3/8/8/8/8/8/8/R3K2R w - - 0 1', []],
  ])('%s', (_, fen, castles) => {
    const found = uciFrom(fen, 'e1').filter((uci) => ['e1g1', 'e1c1'].includes(uci));
    expect(found.sort()).toEqual(castles);
  });

  it('حركة الملك أو القلعة تلغيه حتى لو رجعت', () => {
    const { legal } = play('e1e2 a8b8 e2e1 b8a8', OPEN);
    expect(legal.map((move) => move.uci)).not.toContain('e1g1');
    const afterRook = play('h1h2 a8b8 h2h1 b8a8', OPEN).legal.map((move) => move.uci);
    expect(afterRook).not.toContain('e1g1');
    expect(afterRook).toContain('e1c1');
  });
});

describe('الأخذ بالمرور', () => {
  it('متاح في النقلة التالية فقط، ويشيل البيدق الصحيح', () => {
    const position = play('e2e4 a7a6 e4e5 d7d5');
    const capture = position.legal.find((move) => move.uci === 'e5d6');
    expect(capture?.capture).toBe(true);
    expect(play('e2e4 a7a6 e4e5 d7d5 e5d6').fen).toContain('1pp1pppp/p2P4/8/8/');
    const later = play('e2e4 a7a6 e4e5 d7d5 a2a3 a6a5');
    expect(later.legal.map((move) => move.uci)).not.toContain('e5d6');
  });

  it('ممنوع إذا كشف الملك', () => {
    const fen = '8/8/8/8/k2Pp2Q/8/8/3K4 b - d3 0 1';
    expect(uciFrom(fen, 'e4')).toEqual(['e4e3']);
  });
});

describe('الترقية', () => {
  const FEN = '1n5k/P7/8/8/8/8/8/K7 w - - 0 1';

  it('للقطع الأربع، بأكل وبدونه', () => {
    expect(uciFrom(FEN, 'a7').sort()).toEqual(
      ['a7a8', 'a7b8'].flatMap((move) => PROMOTION_PIECES.map((piece) => move + piece)).sort(),
    );
    for (const [piece, letter] of [
      ['q', 'Q'],
      ['r', 'R'],
      ['b', 'B'],
      ['n', 'N'],
    ]) {
      expect(play(`a7a8${piece}`, FEN).fen.startsWith(`${letter}n5k/`)).toBe(true);
    }
  });

  it('قبل الاختيار يبقى البيدق على الصف الأخير، والمباراة ما تتغير', () => {
    const game = new Game([], FEN);
    expect(game.preview('a7', 'a8').fen.startsWith('Pn5k/8/')).toBe(true);
    expect(game.position.fen).toBe(FEN);
  });
});

describe('نهاية المباراة', () => {
  it('كش مات، والملك المهزوم معروف', () => {
    const mate = play('f2f3 e7e5 g2g4 d8h4');
    expect(mate.outcome).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(mate.checkedKing).toBe('e1');
    expect(mate.legal).toEqual([]);
  });

  it('جمود', () => {
    const moves =
      'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6';
    const stalemate = play(moves);
    expect(stalemate.outcome).toEqual({ winner: null, reason: 'stalemate' });
    expect(stalemate.checkedKing).toBeNull();
  });

  it('تكرار الموقف ثلاث مرات، لا مرتين', () => {
    const dance = 'g1f3 g8f6 f3g1 f6g8';
    expect(play(dance).outcome).toBeNull();
    expect(play(`${dance} ${dance}`).outcome).toEqual({ winner: null, reason: 'repetition' });
  });

  it('50 نقلة لكل لاعب بدون أكل ولا بيدق', () => {
    const at = (halfMoves: number) => `4k3/8/8/8/8/8/8/R3K3 w Q - ${halfMoves} 80`;
    expect(play('a1a2', at(98)).outcome).toBeNull();
    expect(play('a1a2', at(99)).outcome).toEqual({ winner: null, reason: 'fifty-moves' });
    // المات في النقلة نفسها يغلب
    const mate = play('a1a8', '7k/8/6K1/8/8/8/8/R7 w - - 99 80');
    expect(mate.outcome).toEqual({ winner: 'w', reason: 'checkmate' });
  });

  it.each([
    ['ملك وملك', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', true],
    ['ملك وفيل', '4k3/8/8/8/8/8/8/2B1K3 w - - 0 1', true],
    ['ملك وحصان', '4k3/8/8/8/8/8/8/1N2K3 w - - 0 1', true],
    ['فيلان على لون واحد', '4kb2/8/8/8/8/8/8/2B1K3 w - - 0 1', true],
    ['فيلان على لونين', '2b1k3/8/8/8/8/8/8/2B1K3 w - - 0 1', false],
    ['بيدق واحد', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', false],
    ['قلعة', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', false],
  ])('القطع غير الكافية: %s', (_, fen, draw) => {
    expect(new Game([], fen).position.outcome).toEqual(
      draw ? { winner: null, reason: 'insufficient-material' } : null,
    );
  });

  it('يرفض النقلة غير القانونية، والنقلة بعد النهاية', () => {
    expect(() => play('e2e5')).toThrow('غير قانونية');
    expect(() => play('e2e4q')).toThrow('غير قانونية');
    // الترقية بدون قطعة
    expect(() => play('a7a8', '7k/P7/8/8/8/8/8/K7 w - - 0 1')).toThrow('غير قانونية');
    expect(() => play('f2f3 e7e5 g2g4 d8h4 a2a3')).toThrow('منتهية');
  });
});

it('الكش يحدد مربع الملك بدون إنهاء المباراة', () => {
  const position = play('e2e4 f7f6 d1h5');
  expect(position.checkedKing).toBe('e8');
  expect(position.outcome).toBeNull();
  expect(new Chess(position.fen).isCheck()).toBe(true);
});

import { describe, expect, it } from 'vitest';
import { classifyGame } from '../../src/coach/classify';
import { isRoutine, isSacrifice, losesPiece } from '../../src/coach/sacrifice';
import { Game } from '../../src/engine/game';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { cp, linesOf } from '../coach/lines';

const after = (moves: string) => new Game(moves ? moves.split(' ') : []).position.fen;
/** الموقف نفسه واللونان معكوسان. */
const flip = (fen: string) => {
  const [board = '', turn, castling = '', passant = '', ...rest] = fen.split(' ');
  const swap = (text: string) => text.replace(/[a-z]/gi, (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()));
  const rows = board.split('/').reverse().map(swap).join('/');
  const rights = swap(castling);
  return [rows, turn === 'w' ? 'b' : 'w', rights, passant.replace(/[36]/, (n) => (n === '3' ? '6' : '3')), ...rest].join(' ');
};
const flipMove = (uci: string) => uci.replace(/\d/g, (n) => String(9 - Number(n)));

const TWO_KNIGHTS = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5';

describe('«رائع» ليست للافتتاح العادي ولا للتبييت', () => {
  it('4...d5 في مثال المستخدم: أفضل نقلة', () => {
    const moves = [...TWO_KNIGHTS.split(' '), 'd7d5'];
    // الأفضل يسبق الثاني بكثير، والباقي مواقف متعادلة
    const quiet: PositionLines = linesOf([cp(0), 'e4d5']);
    const lines = moves.map((uci, i) => (i === 7 ? linesOf([cp(20), 'd7d5 e4d5'], [cp(-150), 'f8c5 g5f7']) : [{ score: { cp: 0 }, pv: [uci] }]));
    const played = classifyGame(moves, [...lines, quiet]);
    expect(played[7]).toMatchObject({ n: 4, side: 'b', san: 'd5', label: 'best' });
  });

  it('فخ الفيل: 7...Bb4+ في الافتتاح، والتضحية كانت في التي قبلها', () => {
    expect(isRoutine(after('d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 b8d7 c4d5 e6d5 c3d5 f6d5 g5d8'), 'f8b4')).toBe(true);
    expect(isRoutine(after('d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 b8d7 c4d5 e6d5 c3d5'), 'f6d5')).toBe(false);
  });

  it.each([
    ['بيدق ليس تضحية بقطعة', after(TWO_KNIGHTS), 'd7d5', false, true],
    ['فخ ليغال: الوزير على d1 ينوكل بعدها', after('e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6'), 'f3e5', true, false],
    ['نقلة 5 بلا تضحية', after('e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6'), 'd2d3', false, true],
    ['أكل محمي بقطعة أغلى: الفيل على f7', after('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5'), 'c4f7', true, false],
  ])('%s، باللونين', (_, fen, uci, sacrifices, routine) => {
    expect(isSacrifice(fen, uci)).toBe(sacrifices);
    expect(isRoutine(fen, uci)).toBe(routine);
    expect(isSacrifice(flip(fen), flipMove(uci))).toBe(sacrifices);
    expect(isRoutine(flip(fen), flipMove(uci))).toBe(routine);
  });

  it('بعد النقلة 8 يبقى «رائع» إلا للتبييت، في أي وقت وللجهتين', () => {
    const late = 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 9';
    expect(isRoutine(late, 'c4e6')).toBe(false);
    for (const uci of ['e1g1', 'e1c1']) {
      expect(isRoutine(late.replace(/9$/, '20'), uci)).toBe(true);
      expect(isRoutine(flip(late), flipMove(uci))).toBe(true);
    }
    // الملك مربعًا واحدًا ليس تبييتًا
    expect(isRoutine(late, 'e1e2')).toBe(false);
  });

  it('رقم النقلة من الموقف، فالتجربة من نص المباراة لا تُعامل كافتتاح', () => {
    const start = 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 15';
    const [move] = classifyGame(['c4b5'], [linesOf([cp(300), 'c4b5'], [cp(0), 'a2a3']), linesOf([cp(-300), 'a7a6'])], start);
    expect(move?.label).toBe('great');
  });
});

describe('«فرصة ضائعة» خسّرت قطعة', () => {
  /** من مباريات آلية، بخط محرك التطبيق. */
  const WHITE = {
    fenBefore: 'r2q1rk1/ppp2p2/6p1/8/2B2pQ1/3P4/PbP2P2/RN2K2R w KQ - 0 17',
    uci: 'g4f4',
    before: linesOf([{ mate: 2 }, 'g4g6 b2g7 g6h7']),
    after: linesOf([cp(80), 'b2a1 c2c3 d8d6 f4h4 d6e5 e1d1 e5g7 f2f4']),
  };
  const mirrored = ({ fenBefore, uci, before, after }: typeof WHITE) => {
    const turn = (lines: PositionLines) => lines.map(({ score, pv }) => ({ score, pv: pv.map(flipMove) }));
    return { fenBefore: flip(fenBefore), uci: flipMove(uci), before: turn(before), after: turn(after) };
  };
  it('القلعة راحت بلا مقابل، باللونين', () => {
    expect(losesPiece(WHITE)).toBe(true);
    expect(losesPiece(mirrored(WHITE))).toBe(true);
  });

  it('6.Qf3 Qxg5 7.Bxd5: القطعة رجعت، ولو كان في آخر الخط ضربة ثانية', () => {
    const fenBefore = after(`${TWO_KNIGHTS} d7d5 e4d5 f6d5`);
    const back = {
      fenBefore,
      uci: 'd1f3',
      before: linesOf([cp(110), 'g5f7 e8f7 d1f3 f7e6 b1c3']),
      after: linesOf([cp(90), 'd8g5 c4d5 c6d4 f3f7 e8d8 e1g1 d4c2 d5e4 c2a1 d2d4']),
    };
    expect(losesPiece(back)).toBe(false);
    expect(losesPiece(mirrored(back))).toBe(false);
    // وبلا استرداد: خسرها
    const before = linesOf([cp(110), 'd2d4 c6d4 g5f7 e8f7 d1d4']);
    const kept = { ...back, before, after: linesOf([cp(400), 'd8g5 a2a3 c8e6 h2h3 a7a6']) };
    expect(losesPiece(kept)).toBe(true);
  });

  it('خط لم يهدأ لا يثبت شيئًا', () => {
    expect(losesPiece({ ...WHITE, after: linesOf([cp(80), 'b2a1']) })).toBe(false);
  });
});

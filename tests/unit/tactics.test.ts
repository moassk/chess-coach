import { beforeAll, describe, expect, it } from 'vitest';
import { abuSalehSays } from '../../src/coach/abuSaleh';
import { findMistake } from '../../src/coach/explain';
import type { Finding, MistakeReason } from '../../src/coach/findings';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { play } from '../coach/lines';
import { loadStockfish } from '../engine/stockfish';

let engine: UciEngine;
beforeAll(async () => {
  engine = await loadStockfish();
}, 60_000);

/** سبب النقلة بالمحرك الحقيقي: موقف قبلها، وموقف بعدها. */
async function reasonOf(fenBefore: string, uci: string): Promise<Finding | null> {
  const before = await engine.probe(fenBefore);
  const after = await engine.probe(play(fenBefore, uci));
  if (!before || !after) throw new Error('المحرك ما جاوب');
  return findMistake({ fenBefore, uci, before, after });
}
const said = (found: Finding | null) => found && abuSalehSays(found as MistakeReason);

const NEW = ['allowed-fork', 'discovered', 'pinned', 'overloaded', 'check-wins'];

describe('شوكة ضدك', () => {
  it.each([
    [
      'حصان يكش وياخذ القلعة',
      'rnbk3r/ppp3pp/3p4/4p1N1/2B1P1n1/3P2K1/PPP3PP/RNB4R b - - 3 10',
      'h7h5',
      'هذي تسمح لي بشوكة: الحصان إلى f7، على ملكك على d8 وقلعتك على h8.',
    ],
    [
      'حصان يكش وياخذ الوزير، وأول أكلها بيدق',
      '3r2k1/p6p/1p4p1/4Q3/2Pn2Pq/P4P2/8/4R1K1 w - - 5 29',
      'e1e4',
      'هذي تسمح لي بشوكة: الحصان إلى f3، على ملكك على g1 ووزيرك على e5.',
    ],
  ])('%s', async (_, fen, uci, text) => {
    const found = await reasonOf(fen, uci);
    expect(found?.kind).toBe('allowed-fork');
    expect(said(found)).toBe(text);
  });

  it.each([
    ['مربع الشوكة محمي', 'rnbkb2r/ppp3pp/3p4/4p1N1/2B1P1n1/3P2K1/PPP3PP/RNB4R b - - 3 10', 'h7h6'],
    ['يكش ولا يهاجم شيئًا ثانيًا', 'rnbk1r2/ppp3pp/3p1b2/4p1N1/2B1P1n1/3P2K1/PPP3PP/RNB4R b - - 3 10', 'h7h5'],
    ['القطعتان محميتان بمثلهما', '6k1/2p2pp1/1p2b2p/4n3/8/2N5/5PPP/2R3K1 b - - 0 20', 'h6h5'],
  ])('لا شوكة: %s', async (_, fen, uci) => {
    expect((await reasonOf(fen, uci))?.kind).not.toBe('allowed-fork');
  });
});

describe('هجوم مكشوف', () => {
  it('الحصان يكش ويفتح خط الوزير على وزيرك', async () => {
    const found = await reasonOf('r6r/pppk1pp1/3b3p/n6q/4R3/3P1N1P/PPP2PP1/R1BQ2K1 b - - 0 15', 'g7g5');
    expect(found).toMatchObject({
      kind: 'discovered',
      attacker: { square: 'd1', kind: 'q' },
      target: { square: 'h5', kind: 'q' },
    });
    expect(said(found)).toBe(
      'هجوم مكشوف: الحصان إلى e5، وينكشف وزيرك على h5 لوزيري.',
    );
  });

  it.each([
    ['وزيرك محمي فالتبديل متساوٍ', 'r6r/pppk1p2/3b2pp/n6q/4R3/3P1N1P/PPP2PP1/R1BQ2K1 b - - 0 15', 'a7a6'],
    ['خط الوزير مسدود ببيدق على g4', 'r6r/pppk1pp1/3b3p/n6q/4R1p1/3P1N1P/PPP2PP1/R1BQ2K1 b - - 0 15', 'a7a6'],
    // الفيل على e2 يسد خط الوزير، وهو نفسه ينكشف: مهاجم ثانٍ، لا وزيره
  ])('لا هجوم مكشوف: %s', async (_, fen, uci) => {
    expect((await reasonOf(fen, uci))?.kind).not.toBe('discovered');
  });
});

describe('قطعة مربوطة', () => {
  it('الفيل يربط وزيرك بملكك', async () => {
    const found = await reasonOf('rnb1k3/pp2qr2/2p5/8/4Q2b/5P2/PPKP2PP/RNB3NR w q - 0 20', 'g2g3');
    expect(found).toMatchObject({ kind: 'pinned', piece: { square: 'e4' }, back: { kind: 'k', square: 'c2' } });
    expect(said(found)).toBe('وزيرك على e4 مربوط بملكك. الفيل إلى f5، وما يقدر يهرب.');
  });

  it.each([
    ['ملكك خرج من الخط', 'rnb1k3/pp2qr2/2p5/8/4Q2b/5P2/PP1P2PP/RNBK2NR w q - 0 20', 'g2g3'],
    ['فيله ينوكل إذا ربط', 'rnb1k3/pp2qr2/2p5/8/4Q1Pb/5P2/PPKP3P/RNB3NR w q - 0 20', 'a2a3'],
  ])('لا ربط: %s', async (_, fen, uci) => {
    expect((await reasonOf(fen, uci))?.kind).not.toBe('pinned');
  });
});

describe('قطعة تحمي شيئين', () => {
  // القلعة على d1 تحمي الحصان على d5 والفيل على c1
  const LOADED = '8/1b4kp/6p1/8/5N2/7P/2r2PP1/2BR2K1 w - - 0 20';
  it('يأخذ الحصان، وإذا ردت القلعة راح الفيل', async () => {
    const found = await reasonOf(LOADED, 'f4d5');
    expect(found).toMatchObject({
      kind: 'overloaded',
      guard: { square: 'd1' },
      first: { square: 'd5' },
      second: { square: 'c1' },
    });
    expect(said(found)).toBe(
      'قلعتك على d1 تحمي حصانك على d5 وفيلك على c1، وما تقدر على الاثنين.',
    );
  });

  it.each([
    ['بيدق يحمي الحصان أيضًا', '8/1b4kp/6p1/8/2P2N2/7P/2r2PP1/2BR2K1 w - - 0 20', 'f4d5'],
    ['قلعته ما تصل الفيل', '8/1b4kp/6p1/8/5N2/7P/1r3PP1/2BR2K1 w - - 0 20', 'f4d5'],
  ])('لا: %s', async (_, fen, uci) => {
    expect((await reasonOf(fen, uci))?.kind).not.toBe('overloaded');
  });
});

describe('كش يكسب قطعة', () => {
  it('يكش بالوزير، والملك يترك حماية وزيرك', async () => {
    const found = await reasonOf('r6r/p2qb1pp/3kp3/3p1p2/5B2/2P5/PP3PPP/R2Q1RK1 b - - 1 17', 'd6c6');
    expect(found).toMatchObject({ kind: 'check-wins', lost: { square: 'd7', kind: 'q' } });
    expect(said(found)).toBe('هذي تسمح لي بكش يكسب: الوزير إلى a4، وبعدها آخذ وزيرك على d7.');
  });

  it.each([
    ['وزيرك محمي بقلعة: التبديل متساوٍ', '3r3r/p2qb1pp/3kp3/3p1p2/5B2/2P5/PP3PPP/R2Q1RK1 b - - 1 17', 'd6c6'],
    ['كش بلا مكسب', '6k1/5ppp/8/8/8/8/1r3PPP/R5K1 b - - 0 20', 'h7h6'],
  ])('لا: %s', async (_, fen, uci) => {
    expect((await reasonOf(fen, uci))?.kind).not.toBe('check-wins');
  });
});

describe('لا يدّعي ضربة', () => {
  it.each([
    ['الأفضل يخسر القطعة نفسها', '4k3/8/8/8/8/2n5/5PPP/R3K2R w - - 0 20', 'g2g3'],
    ['خسارة بيدق فقط', 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'b1c3'],
  ])('%s', async (_, fen, uci) => {
    expect(NEW).not.toContain((await reasonOf(fen, uci))?.kind);
  });
});

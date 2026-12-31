import { beforeAll, describe, expect, it } from 'vitest';
import { abuSalehSays } from '../../../src/coach/abuSaleh';
import { explainMistake, findMistake } from '../../../src/coach/explain';
import { MISTAKES_VERSION } from '../../../src/coach/drills/mistakes';
import { Scene } from '../../../src/engine/scene';
import type { PositionLines } from '../../../src/engine/stockfish/lines';
import type { UciEngine } from '../../../src/engine/stockfish/uci';
import { flip, flipMove } from '../../coach/flip';
import { cp, linesOf } from '../../coach/lines';
import { loadStockfish } from '../../engine/stockfish';

let engine: UciEngine;
beforeAll(async () => {
  engine = await loadStockfish();
}, 60_000);
const inputOf = async (fen: string, uci: string) => ({
  fenBefore: fen,
  uci,
  before: (await engine.probe(fen)) ?? [],
  after: (await engine.probe(new Scene(fen).after(uci)?.fen ?? '')) ?? [],
});

describe('أمثلة المستخدم الثلاثة: القطعة تروح، وكانت بلا سبب', () => {
  it.each([
    ['19.Bf4', 'r4b2/pp2k1p1/3q4/4N1p1/1p1nP3/7r/PPP2P1P/R1BQ1RK1 w - - 1 19', 'c1f4', 'f4', 'hung-piece'],
    ['10.fxe5', 'r1b1k2r/p1p1qppp/2p5/2N1p3/5P2/8/PPPP2PP/R1BQK2R w KQkq - 0 10', 'f4e5', 'c5', 'ignored-threat'],
    ['15...d4', 'r2q2k1/p1p2rpp/2Q3b1/2bp4/4p3/2N5/PPPP1PPP/R1B2RK1 b - - 0 15', 'd5d4', 'c5', 'ignored-threat'],
  ])('%s', async (_, fen, uci, square, kind) => {
    // «مكشوف» و«كان مهدد وما عالجته» صحيحتان معًا، والأولى إذا بقي الخط خاسرًا إلى آخره
    const kinds = expect.stringMatching(new RegExp(`^(hung-piece|${kind})$`));
    const input = await inputOf(fen, uci);
    expect(findMistake(input)).toMatchObject({ kind: kinds, lost: { square } });
    // التحليل نفسه باللون الثاني
    const turned = (lines: PositionLines) => lines.map(({ score, pv }) => ({ score, pv: pv.map(flipMove) }));
    const other = { fenBefore: flip(fen), uci: flipMove(uci), before: turned(input.before), after: turned(input.after) };
    expect(findMistake(other)).toMatchObject({ kind: kinds, lost: { square: flipMove(square) } });
  });
});

describe('شروطها', () => {
  // حصان على a5، والبيدق b4 يهاجمه ولا مربع له
  const TRAPPED = 'r1bqk2r/ppp2ppp/1b1p1n2/n2P4/4P3/2NB1N2/PP3PPP/R1BQK2R b KQkq - 2 9';
  it('محبوسة: تروح مهما رددت، ولو لها مهرب فلا', async () => {
    const found = findMistake(await inputOf(TRAPPED, 'e8g8'));
    expect(found).toMatchObject({ kind: 'trapped', san: 'b4', lost: { square: 'a5' } });
    expect(found && found.kind !== 'reply' && abuSalehSays(found)).toBe('بعدها البيدق إلى b4 يهاجم حصانك على a5، وما له مهرب.');
    // c5 يفتح له c6 وb7: الأفضل
    const free = findMistake({ fenBefore: TRAPPED, uci: 'a7a6', before: linesOf([cp(240), 'c7c5 h2h3 h7h6']), after: linesOf([cp(0), 'h2h3 h7h6']) });
    expect(free?.kind).not.toBe('trapped');
  });

  it('الأفضل يخسّرها أيضًا بلا مقابل: ليست السبب', () => {
    // الفيل على c4 يروح في الخطين
    const fen = '4k3/8/8/3p4/2B5/8/7P/4K3 w - - 0 1';
    const found = findMistake({
      fenBefore: fen,
      uci: 'h2h3',
      before: linesOf([cp(-300), 'e1e2 d5c4 e2e3 e8e7']),
      after: linesOf([cp(500), 'd5c4 e1e2 e8e7']),
    });
    expect(found?.kind).toBe('reply');
  });

  it('أكلت مثلها بنقلتك: تبديل متكافئ وليس ضياعًا', () => {
    // Bxc6 bxc6: فيل بحصان
    const fen = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3';
    const found = findMistake({
      fenBefore: fen,
      uci: 'b5c6',
      before: linesOf([cp(300), 'e1g1 a7a6 b5a4']),
      after: linesOf([cp(0), 'd7c6 e1g1 f7f6']),
    });
    expect(found?.kind).toBe('reply');
  });

  it('رقم الإصدار زاد، فالمحفوظ يُحسب من جديد', () => {
    expect(MISTAKES_VERSION).toBe(3);
  });

  it('جملة التحليل', async () => {
    const said = explainMistake(await inputOf('r4b2/pp2k1p1/3q4/4N1p1/1p1nP3/7r/PPP2P1P/R1BQ1RK1 w - - 1 19', 'c1f4'));
    expect(said?.text).toBe('فيلك على f4 مكشوف. بيدقه على g5 يقدر ياخذه، وما عندك قطعة ترد.');
  });
});

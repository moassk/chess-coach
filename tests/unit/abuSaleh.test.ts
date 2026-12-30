import { beforeAll, describe, expect, it } from 'vitest';
import {
  abuSalehExplains,
  abuSalehSays,
  MATE_HINT,
  THINK_WORDS,
  THREAT_WORDS,
} from '../../src/coach/abuSaleh';
import { commentOnRound, whyHePlayed, type Round } from '../../src/coach/comment';
import type { HisMove } from '../../src/coach/findings';
import { dangerOf, passPosition, readHisMove } from '../../src/coach/hisMove';
import { thinkAbout } from '../../src/coach/improve';
import { readYourMove } from '../../src/coach/yourMove';
import { Scene } from '../../src/engine/scene';
import { WIDE_LIMIT, type PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { allFindings } from '../coach/findings';
import { play } from '../coach/lines';
import { loadStockfish } from '../engine/stockfish';

describe('الجمل الـ15 التي وافق عليها المستخدم، بالمحرك الحقيقي', () => {
  let engine: UciEngine;
  beforeAll(async () => {
    engine = await loadStockfish();
  }, 60_000);
  const at = async (fen: string) => (await engine.probe(fen)) as PositionLines;

  async function his(fenBefore: string, uci: string): Promise<HisMove> {
    const pass = passPosition({ fenBefore, uci, yours: null });
    const now = await at(play(fenBefore, uci));
    const ifPass = pass === null ? null : await at(pass);
    return readHisMove({ fenBefore, uci, yours: null, now, ifPass });
  }
  async function yours(fenBefore: string, uci: string) {
    const [before, after] = [await at(fenBefore), await at(play(fenBefore, uci))];
    return readYourMove({ fenBefore, uci, before, after, previous: null });
  }
  async function threat(fenBefore: string, uci: string) {
    const found = await his(fenBefore, uci);
    if (found.kind !== 'threat') throw new Error(`ليس تهديدًا: ${found.kind}`);
    return found;
  }
  const says = async (fen: string, uci: string) => {
    const found = await yours(fen, uci);
    return found && abuSalehSays(found);
  };

  it('1 إلى 3: سؤال التهديد وتلميحه وشرحه', async () => {
    const b5 = await threat('r1bqkbnr/1pp2ppp/p1np4/4p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 b kq - 0 5', 'b7b5');
    expect(THREAT_WORDS.ask(b5).text).toBe('لعبت البيدق لسبب. وش أهدد الحين؟');
    expect(THREAT_WORDS.wrong(b5).text).toBe('مو هذي. شوف بيدقي على b5، وش يضرب؟');
    expect(abuSalehExplains(b5)).toEqual({
      text: 'بيدقي على b5 يهدد فيلك على c4. إذا تركته، تخسر فيل وتاخذ بيدق.',
      more: 'وين تحطه عشان يكون آمن؟',
    });
  });

  it('4: الجواب الصحيح', async () => {
    const d6 = await threat('rnbq1rk1/pppp1ppp/5n2/2b1N3/4P3/3P3P/PPP2PP1/RNBQKB1R b KQ - 0 5', 'd7d6');
    expect(THREAT_WORDS.right(d6).text).toBe('صح عليك. بيدقي على d6 يهدد حصانك على e5.');
    expect(THREAT_WORDS.explain(d6).text).toBe(
      'بيدقي على d6 يهدد حصانك على e5. إذا تركته، تخسر حصان وما تاخذ شي.',
    );
  });

  it.each([
    [
      5,
      'rn1qkbnr/pp2pppp/2p5/3pN3/3P2b1/2N5/PPP1PPPP/R1BQKB1R b KQkq - 1 4',
      'f7f6',
      'فيلك على g4 مكشوف. حصاني على e5 ياخذه، وما عندك قطعة ترد.',
    ],
    [
      6,
      '1r1qkb1r/p1pb1ppp/B2ppn2/4n3/4P3/2N5/PPPP1PPP/R1BQK1NR w KQk - 0 8',
      'a6b5',
      'فيلك على b5 ياخذه فيلي على d7. تقدر ترد، لكنك تخسر أكثر مما تاخذ.',
    ],
    [
      7,
      'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
      'f8c5',
      // كان المات يهدد قبل نقلتك، فالسبب صار «تركت التهديد»
      'كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f7.',
    ],
    [
      7,
      '4r1k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 20',
      'a1a7',
      'هذي تسمح لي بكش مات في نقلة وحدة: القلعة إلى e1.',
    ],
    [
      9,
      'rn2kb1r/ppp1q1p1/3ppn1p/4p1N1/4P3/3P4/PPP2PPP/RNBQ1RK1 w kq - 0 8',
      'g5f3',
      'زين. حصانك كان مهدد على g5، والحين آمن على f3.',
    ],
    [
      10,
      'rn2kb1r/ppp1q1pp/3ppn2/4p1N1/4P3/3P4/PPP2PPP/RNBQK2R w KQkq - 4 7',
      'e1g1',
      'حلو، ملكك صار آمن.',
    ],
    [
      11,
      'r2qkb1r/ppp2ppp/5n2/3pn3/5B2/3BPP2/PPP2P1P/RN1QK2R w KQkq - 0 8',
      'f4e5',
      'زين عليك. حصاني على e5 كان بلا حماية، وأخذته.',
    ],
  ])('%i: نقلتك', async (_, fen, uci, text) => {
    expect(await says(fen, uci)).toBe(text);
  });

  it('8: مات في نقلة، بعد رده', async () => {
    const fenBefore = 'k7/3R4/2Q5/8/8/4r3/PPP3PP/R1B3K1 b - - 0 24';
    const now = await at(play(fenBefore, 'a8b8'));
    const round: Round = { yours: null, his: { fenBefore, uci: 'a8b8' }, now, ifPass: null };
    const found = commentOnRound(round, 'calm');
    expect(found && abuSalehSays(found)).toBe('فيه شي كبير هنا، دوّر.');
    expect(MATE_HINT.text).not.toMatch(/[a-h][1-8]/);
  });

  it('12 و13: نقلته', async () => {
    const took = await his('r2qkb1r/ppp2ppp/2n2n2/3pP3/5Bb1/3BPN2/PPP2PPP/RN1QK2R b KQkq - 0 6', 'g4f3');
    expect(abuSalehSays(took)).toBe('أخذت حصانك على f3، وتقدر ترد.');
    const quiet = await his('rnbqkbnr/pp3ppp/4p3/2pp4/3P4/2P1PN2/PP3PPP/RNBQKB1R b KQkq - 0 4', 'c5c4');
    expect(abuSalehExplains(quiet).text).toBe('نقلة هادية، ما أهدد فيها أي قطعة عندك.');
  });

  it('14 و15: «وش أسوي؟»', async () => {
    const position = new Scene('r1bq1rk1/bpp2pp1/p1np1n1p/4p3/4P3/1BPP1N1P/PP1N1PP1/R1BQ1RK1 w - - 0 11');
    const wide = (await engine.probe(position.fen, WIDE_LIMIT)) as PositionLines;
    const ifPass = await engine.probe(position.pass()?.fen ?? '');
    const think = thinkAbout(position, wide, dangerOf(position, wide, ifPass));
    expect(THINK_WORDS.ask(think).text).toBe('ما فيه تهديد عليك. أي قطعة تقدر تحسّن مكانها؟');
    const rook = think.step === 3 && think.improvements.find(({ to }) => to === 'e1');
    if (!rook) throw new Error('القلعة إلى e1 غير موجودة');
    expect(THINK_WORDS.whereTo(rook).text).toBe(
      'صح. قلعتك على f1 نايمة، ما لها إلا نقلة وحدة. وين أحسن مكان لها؟',
    );
    const guards = rook.benefits.filter(({ kind }) => kind === 'protects');
    expect(THINK_WORDS.right({ ...rook, benefits: guards }).text).toBe(
      'زين. من e1 قلعتك تحمي بيدقك على e4.',
    );
  });
});

describe('الصياغة', () => {
  const PRAISE = /زين|حلو/;
  it('كل صيغة لكل معلومة جملة سليمة، والصيغتان مختلفتان', () => {
    for (const finding of allFindings()) {
      const texts = [0, 1, 2].map((variant) => abuSalehSays(finding, variant));
      for (const text of texts) {
        expect(text).toMatch(/[.؟]$/);
        expect(text).not.toMatch(/undefined|null|\s{2}|،،|\.\./);
      }
      if (finding.kind !== 'unclear') expect(texts[1], finding.kind).not.toBe(texts[0]);
    }
  });

  it('المدح في كلام نقلتك الجيدة وحدها', () => {
    const good = new Set(['saved', 'took-free', 'castled', 'developed']);
    for (const finding of allFindings()) {
      for (const variant of [0, 1, 2]) {
        const text = abuSalehSays(finding, variant);
        // «طالع الرقعة زين» و«انتبهت» ليست مدحًا
        const praises = PRAISE.test(text.replace('طالع الرقعة زين', ''));
        expect(praises, text).toBe(good.has(finding.kind));
      }
    }
  });

  it('المؤنث: القلعة', () => {
    const rook = { kind: 'r', square: 'a1', color: 'w' } as const;
    const bishop = { kind: 'b', square: 'g7', color: 'b' } as const;
    expect(abuSalehSays({ kind: 'hung-piece', lost: rook, taker: bishop, focus: [] })).toBe(
      'قلعتك على a1 مكشوفة. فيلي على g7 ياخذها، وما عندك قطعة ترد.',
    );
    const saved = { kind: 'saved', piece: rook, from: 'a1', defended: true, focus: [] } as const;
    expect(abuSalehSays({ ...saved, focus: [] })).toBe('زين. قلعتك كانت مهددة على a1، والحين محمية.');
  });
});

it('«ليش؟» جملتان أو أقل، وبلا سبب مثبت يقول ذلك', () => {
  const round: Round = {
    yours: null,
    his: { fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', uci: 'a7a6' },
    now: [],
    ifPass: null,
  };
  expect(abuSalehExplains(whyHePlayed(round)).text).toBe('ما لقيت لها سبب أكيد.');
  for (const finding of allFindings()) {
    if (!['threat', 'took', 'checked', 'escaped', 'quiet'].includes(finding.kind)) continue;
    const { text } = abuSalehExplains(finding as HisMove);
    expect(text.split(/[.؟]\s/).length, text).toBeLessThanOrEqual(3);
  }
});

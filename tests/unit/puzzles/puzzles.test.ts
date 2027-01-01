import { describe, expect, it } from 'vitest';
import rows from '../../../src/coach/puzzles/bank.json';
import { hintQuestion, punishment } from '../../../src/coach/drills/words';
import { unguarded } from '../../../src/coach/puzzles/hanging';
import { answerTime, levelAfter, levelNow, startingLevel } from '../../../src/coach/puzzles/level';
import { readPuzzle, solverOf, type Puzzle, type PuzzleRow } from '../../../src/coach/puzzles/puzzle';
import { itemKey, pickPuzzles, puzzleRecord } from '../../../src/coach/puzzles/session';
import { checkMove, solutionSteps, wrongMove } from '../../../src/coach/puzzles/solve';
import { puzzleSummary } from '../../../src/coach/puzzles/words';
import type { Drill } from '../../../src/coach/drills/collect';
import { addDays } from '../../../src/coach/drills/schedule';
import type { PracticeRecord } from '../../../src/data/records';
import { Game } from '../../../src/engine/game';
import { seededRandom } from '../../../src/engine/pick';
import { Scene } from '../../../src/engine/scene';
import { checkWords } from './words';

const BANK = (rows as unknown as PuzzleRow[]).map(readPuzzle);
const TODAY = '2026-12-31';
const NOW = new Date(2026, 11, 31, 12);
const NONE: ReadonlyMap<string, PracticeRecord> = new Map();
const mapOf = (records: PracticeRecord[]) => new Map(records.map((record) => [record.key, record]));
const near = (level: number) => BANK.filter(({ rating }) => Math.abs(rating - level) <= 100);
const MISTAKE: Drill = { key: 'موقف', kind: null, loss: 30, sources: [{ gameId: 'g', ply: 3 }] };

describe('مستوى الألغاز', () => {
  it('يبدأ من أقرب رقم لنقاطي بين 600 و1400، ثم من آخر لغز وحده', () => {
    expect([400, 742, 1900].map(startingLevel)).toEqual([600, 742, 1400]);
    expect(levelNow(NONE, 742)).toBe(742);
    const record = puzzleRecord(near(800)[0] as Puzzle, { record: undefined, level: 800 }, 'clean', NONE, NOW, TODAY);
    expect(levelNow(mapOf([record]), 1300)).toBe(record.level);
  });
  it('الأصعب يرفع أكثر، والأسهل ينزّل أكثر، و«القطع غير المحمية» نصف الرفع، والتلميح لا يحرّكه', () => {
    const up = (rating: number) => levelAfter(900, rating, 'clean') - 900;
    const down = (rating: number) => 900 - levelAfter(900, rating, 'wrong');
    expect(up(1000)).toBeGreaterThan(up(800));
    expect(down(800)).toBeGreaterThan(down(1000));
    expect(up(900)).toBe(20);
    expect(levelAfter(900, 950, 'colored') - 900).toBeCloseTo(up(950) / 2);
    expect(levelAfter(900, 950, 'hinted')).toBe(900);
    expect([levelAfter(1400, 1400, 'clean'), levelAfter(600, 600, 'wrong')]).toEqual([1400, 600]);
  });
  it('الساعة رجعت للخلف: الجواب الجديد يبقى هو الأخير', () => {
    const [first, second] = near(800) as [Puzzle, Puzzle];
    const ahead = puzzleRecord(first, { record: undefined, level: 800 }, 'clean', NONE, new Date('2030-01-01'), '2030-01-01');
    const records = mapOf([ahead]);
    expect(answerTime(records, NOW) > ahead.at).toBe(true);
    const next = puzzleRecord(second, { record: undefined, level: ahead.level ?? 0 }, 'wrong', records, NOW, TODAY);
    expect(levelNow(mapOf([ahead, next]), 600)).toBe(next.level);
  });
});

describe('الجلسة', () => {
  const pick = (change: Partial<Parameters<typeof pickPuzzles>[0]> = {}) =>
    pickPuzzles({ bank: BANK, records: NONE, level: 850, today: TODAY, mistake: null, random: seededRandom(3), ...change });
  const puzzles = (items: ReturnType<typeof pick>) => items.flatMap((item) => (item.kind === 'puzzle' ? [item.puzzle] : []));

  it('5 مختلفة ضمن 100 من المستوى، والأسهل أولًا', () => {
    for (const level of [600, 850, 1400]) {
      const found = puzzles(pick({ level }));
      expect(new Set(found.map(({ id }) => id)).size).toBe(5);
      for (const { rating } of found) expect(Math.abs(rating - level)).toBeLessThanOrEqual(100);
      expect(found.map(({ rating }) => rating)).toEqual([...found].map(({ rating }) => rating).sort((a, b) => a - b));
    }
  });
  it('ما حان وقته أولًا، وما ينتظر أو أُتقن لا يرجع', () => {
    const [due, waits, mastered] = near(850) as [Puzzle, Puzzle, Puzzle];
    const record = (puzzle: Puzzle, when: string | null, streak: number): PracticeRecord => ({
      key: `puzzle:${puzzle.id}`, kind: 'puzzle', streak, due: when, last: addDays(TODAY, -1), at: '2026-12-30T10:00:00.000Z', clean: true, level: 850, stage: 0,
    });
    const records = mapOf([record(due, TODAY, 1), record(waits, addDays(TODAY, 1), 1), record(mastered, null, 4)]);
    for (let seed = 0; seed < 60; seed += 1) {
      const ids = puzzles(pick({ records, random: seededRandom(seed) })).map(({ id }) => id);
      expect(ids).toContain(due.id);
      expect(ids).not.toContain(waits.id);
      expect(ids).not.toContain(mastered.id);
    }
  });
  it('موقف واحد من غلطاتي ضمن الخمسة، وليس أولها', () => {
    const items = pick({ mistake: MISTAKE });
    expect(items).toHaveLength(5);
    expect(items.filter(({ kind }) => kind === 'mistake')).toHaveLength(1);
    expect(items[0]?.kind).toBe('puzzle');
    expect(items.map(itemKey)).toContain('موقف');
  });
  it('خلص القريب: أقرب ما بقي', () => {
    const few = [...near(850).slice(0, 2), ...BANK.slice(-10)];
    const found = puzzles(pick({ bank: few }));
    expect(found).toHaveLength(5);
    expect(found.slice(0, 2).every(({ rating }) => rating <= 950)).toBe(true);
  });
});

describe('سجل اللغز', () => {
  const puzzle = near(850)[0] as Puzzle;
  const base = { record: undefined, level: 850 };
  it.each([
    ['clean', 1, 3],
    ['colored', 1, 3],
    ['hinted', 0, 1],
    ['wrong', 0, 1],
  ] as const)('%s: يرجع بعد %i', (result, streak, days) => {
    expect(puzzleRecord(puzzle, base, result, NONE, NOW, TODAY)).toMatchObject({
      key: `puzzle:${puzzle.id}`, streak, due: addDays(TODAY, days), clean: streak === 1,
    });
  });
  it('3 ثم 7 ثم 21 ثم أُتقن', () => {
    let record: PracticeRecord | undefined;
    let day = TODAY;
    const waits: (number | null)[] = [];
    for (const wait of [3, 7, 21, null]) {
      record = puzzleRecord(puzzle, { record, level: 850 }, 'clean', NONE, NOW, day);
      waits.push(record.due === null ? null : wait);
      if (record.due === null) break;
      expect(record.due).toBe(addDays(day, wait ?? 0));
      day = record.due;
    }
    expect(waits).toEqual([3, 7, 21, null]);
  });
  it('تلميح ثم غلط يُحسب من البداية مرة واحدة', () => {
    const wrong = puzzleRecord(puzzle, base, 'wrong', NONE, NOW, TODAY);
    const hinted = puzzleRecord(puzzle, base, 'hinted', NONE, NOW, TODAY);
    expect(puzzleRecord(puzzle, base, 'wrong', mapOf([hinted]), NOW, TODAY).level).toBe(wrong.level);
  });
});

describe('الحكم', () => {
  it('نقلة الحل صح، وغيرها غلط، والحل يكتمل بآخرها', () => {
    const long = BANK.find(({ moves }) => moves.length === 5) as Puzzle;
    const other = new Game([], long.fen).position.legal.find(({ uci }) => uci !== long.moves[0])?.uci ?? '';
    expect(checkMove(long, [], long.moves[0] ?? '')).toEqual({ right: true, solved: false });
    expect(checkMove(long, [], other).right).toBe(false);
    expect(checkMove(long, long.moves.slice(0, 4), long.moves[4] ?? '')).toEqual({ right: true, solved: true });
  });
  it('أي كش مات صحيح، باللونين', () => {
    const seen = new Set<string>();
    // في البنك للأسود فقط، فللأبيض موقف مكتوب: قلعتان وكل واحدة تعطي كش مات
    const two = readPuzzle(['two', '6k1/5ppp/8/8/8/8/8/RR4K1 w - - 0 1', 'a1a8', 700, 'mate']);
    for (const puzzle of [...BANK, two]) {
      if (puzzle.moves.length !== 1 || puzzle.theme !== 'mate') continue;
      const mates = new Scene(puzzle.fen).matingMoves().map(({ uci }) => uci);
      for (const uci of mates) expect(checkMove(puzzle, [], uci)).toEqual({ right: true, solved: true });
      if (mates.length > 1) seen.add(solverOf(puzzle));
    }
    expect(seen).toEqual(new Set(['w', 'b']));
  });
});

describe('الكلام', () => {
  it('«ورّني وش يصير» يمشي الحل كله إلى آخره', () => {
    for (const puzzle of BANK.filter((_, i) => i % 25 === 0)) {
      const steps = solutionSteps(puzzle, 0, 'abu-saleh');
      expect(steps.map(({ uci }) => uci)).toEqual(puzzle.moves);
      expect(steps.at(-1)?.fen).toBe(new Game(puzzle.moves, puzzle.fen).position.fen);
      if (puzzle.theme === 'mate') expect(steps.at(-1)?.text).toContain('كش مات');
      for (const [i, step] of steps.entries()) expect(step.isYours).toBe(i % 2 === 0);
    }
  });
  it('كل لغز له سبب وجواب، ولا يذكر قطعة ليست على مربعها', { timeout: 90_000 }, () => {
    // ربع البنك هنا. وكله في tests/maia/puzzles
    const { plain } = checkWords(BANK.filter((_, i) => i % 4 === 0));
    // نهايات بيادق وردود على كش: لا قالب يثبتها، فلا يدّعي سببًا
    expect(plain).toBeLessThan(25);
  });
  it('العقاب من موقف اللغز نفسه، بلا محرك وبه', () => {
    const puzzle = readPuzzle(['x', '3r2k1/5ppp/8/8/8/8/5PPP/3RQ1K1 w - - 0 1', 'd1d8', 800, 'hanging']);
    expect(punishment(wrongMove(puzzle, [], 'd1d7', null, null, 'abu-saleh'), 0).text).toBe('فيه أقوى منها بكثير.');
    const after = [{ score: { cp: 500 }, pv: ['d8d7', 'g2g3', 'd7d8'] }];
    const { text, reply } = punishment(wrongMove(puzzle, [], 'd1d7', null, after, 'abu-saleh'), 0);
    expect(reply).toBe('d8d7');
    expect(text).toContain('قلعتك');
  });
  it('سؤال التلميح حسب الحل: كش، ثم أكل، ثم تهديد الخصم', () => {
    const fen = '3r2k1/5ppp/8/8/8/8/5PPP/3RQ1K1 w - - 0 1';
    expect(hintQuestion(fen, 'e1e8', null)).toBe('وش الكشات اللي عندك؟');
    expect(hintQuestion('3r2k1/5ppp/8/3n4/8/8/5PPP/3RQ1K1 w - - 0 1', 'd1d5', null)).toBe('فيه كش أو أكل؟');
    expect(hintQuestion(fen, 'h2h3', null)).toBe('وش يهدد خصمك؟');
    expect(hintQuestion(fen, 'e1e8', 'ignored-threat')).toBe('وش يهدد خصمك؟');
  });
  it('الختام: العدد والمستوى', () => {
    expect(puzzleSummary(5, 5, 680.4)).toBe('صح من أول مرة: 5 من 5. مستواك في الألغاز 680.');
    expect(puzzleSummary(3, 5, 680)).toBe('صح من أول مرة: 3 من 5، والباقي يرجع لك بكرة. مستواك في الألغاز 680.');
  });
});

describe('«القطع غير المحمية»', () => {
  const read = (fen: string) => {
    const { loose, falling } = unguarded(new Scene(fen));
    return { loose: [...loose].sort(), falling: [...falling].sort() };
  };
  it('للطرفين، بلا الملك', () => {
    // حصان أبيض a2 بلا حماية. قلعة سوداء h8 يهاجمها الفيل بلا حماية
    expect(read('4k2r/8/8/8/3B4/8/N7/4K3 w - - 0 1')).toEqual({ loose: ['a2', 'd4'], falling: ['h8'] });
    expect(read('4k3/8/8/8/8/8/8/4K3 w - - 0 1')).toEqual({ loose: [], falling: [] });
  });
  it('محمية: لا لون بالتساوي، والأقوى إذا زاد المهاجمون', () => {
    // d5 يحميه بيدق، ويهاجمه واحد ثم اثنان
    expect(read('4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1').falling).toEqual([]);
    expect(read('4k3/8/4p3/3n4/2B5/8/8/3RK3 w - - 0 1').falling).toEqual(['d5']);
    expect(read('3rk3/8/8/8/2b5/3N4/4P3/4K3 b - - 0 1').falling).toEqual(['d3']);
  });
});

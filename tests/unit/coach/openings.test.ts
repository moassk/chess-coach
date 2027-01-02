import { beforeAll, describe, expect, it } from 'vitest';
import { OPENINGS, WHY } from '../../../src/coach/openings/book';
import { checkedAt, judgeBookMove, LESSON_WORDS, whyWeaker } from '../../../src/coach/openings/lesson';
import { lineById, movesOf } from '../../../src/coach/openings/lines';
import { openingOf } from '../../../src/coach/openings/match';
import { afterLesson, pickLine, progressOf, progressText, returnText, type LinePick } from '../../../src/coach/openings/progress';
import { reviewOpening } from '../../../src/coach/openings/review';
import { addDays } from '../../../src/coach/drills/schedule';
import { practiceKey, type PracticeRecord } from '../../../src/data/records';
import { Game } from '../../../src/engine/game';
import type { UciEngine } from '../../../src/engine/stockfish/uci';
import { loadStockfish } from '../../engine/stockfish';
import { USER_A } from '../../games';

const LINES = OPENINGS.flatMap((opening) => opening.lines.map((line) => ({ opening, line })));
const lineOf = (id: string) => {
  const found = lineById(id);
  if (!found) throw new Error(id);
  return found;
};
const uciOf = (id: string) => movesOf(lineOf(id).line, lineOf(id).opening.side).map(({ uci }) => uci);

describe('الخطوط', () => {
  it('كما طلبها المستخدم، بأرقام لا تتكرر، والأول ضد e4 هو خط الوزير', () => {
    expect(OPENINGS.map(({ id }) => id)).toEqual(['italian', 'e5', 'd5']);
    expect(new Set(LINES.map(({ line }) => line.id)).size).toBe(LINES.length);
    expect(OPENINGS[1]?.lines[0]?.id).toBe('e5-qh5');
    const starts = LINES.map(({ line }) => line.moves);
    for (const asked of [
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3',
      'e4 e5 Nf3 d6',
      'e4 e5 Nf3 Nf6',
      'e4 d5',
      'e4 c5',
      'e4 e6',
      'e4 c6',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5',
      'e4 e5 Nf3 Nc6 Bb5 a6',
      'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6',
    ]) {
      expect(starts.some((moves) => moves.startsWith(asked)), asked).toBe(true);
    }
  });

  it.each(LINES)('$line.id: قانوني، ينتهي بنقلتي، وكل نقلة لي مشروحة وفحصها المحرك الكامل', ({ opening, line }) => {
    const moves = movesOf(line, opening.side);
    expect(moves.at(-1)?.isMine).toBe(true);
    for (const move of moves.filter(({ isMine }) => isMine)) {
      expect(move.why).toBeTruthy();
      // checked.json يُولَّد بـ npm run tool -- coach/openings: كل ما فيه أقل من 5% عن الأفضل
      expect(checkedAt(move.fen)?.good, `${line.id} ${move.san}`).toContain(move.uci);
    }
  });

  it('لا شرح زائد، وكل مربع في الشرح عليه ما يذكره', () => {
    const used = new Set(LINES.flatMap(({ opening, line }) => {
      const sans = line.moves.split(' ');
      return movesOf(line, opening.side).flatMap(({ isMine }, i) => (isMine ? [sans.slice(0, i + 1).join(' ')] : []));
    }));
    expect(Object.keys(WHY).filter((key) => !used.has(key))).toEqual([]);
    const kinds = { بيدق: 'p', حصان: 'n', فيل: 'b', وزير: 'q', قلعة: 'r' } as const;
    for (const { opening, line } of LINES) {
      const moves = movesOf(line, opening.side);
      for (const [i, move] of moves.entries()) {
        const { position } = new Game(moves.slice(0, i + 1).map(({ uci }) => uci));
        const board = new Map<string, string>(position.fen.split(' ')[0]?.split('/').flatMap((row, r) => {
          let file = 0;
          return [...row].flatMap((c) => {
            if (/\d/.test(c)) return (file += Number(c)), [];
            return [[`${'abcdefgh'[file++]}${8 - r}`, c] as [string, string]];
          });
        }));
        const before = new Map([...board]);
        // «بيدقي على e5»: الياء للمدرب والكاف لي
        for (const [, name, owner, square] of (move.why ?? '').matchAll(/(?<!و)(بيدق|حصان|فيل|وزير|قلعة)(ي|ك) على ([a-h][1-8])/g)) {
          const mine = owner === 'ك' ? opening.side : opening.side === 'w' ? 'b' : 'w';
          const letter = kinds[name as keyof typeof kinds];
          const taken = move.uci.slice(2, 4) === square;
          expect(taken || before.get(square ?? '') === (mine === 'w' ? letter.toUpperCase() : letter), `${move.san}: ${move.why}`).toBe(true);
        }
      }
    }
  });
});

describe('الدرس', () => {
  let engine: UciEngine;
  beforeAll(async () => {
    engine = await loadStockfish();
  }, 60_000);

  it('2...Nf6 ضد الوزير: ضمن 5% عند المحرك الكامل فلا تُحسب غلطًا، لكن بيدق e5 يروح ويقولها', async () => {
    const move = movesOf(lineOf('e5-qh5').line, 'b')[3]!;
    expect(move.san).toBe('Nc6');
    expect(judgeBookMove(move, 'g8f6')).toBe('costly');
    const after = (await engine.probe(new Game(['e2e4', 'e7e5', 'd1h5', 'g8f6']).position.fen)) ?? [];
    expect(whyWeaker(move.fen, 'g8f6', after)).toContain('بيدقك على e5');
  });

  it('3...Nf6 بعد الفيل: كش مات على f7', async () => {
    const move = movesOf(lineOf('e5-qh5').line, 'b')[5]!;
    const after = (await engine.probe(new Game(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6']).position.fen)) ?? [];
    expect(judgeBookMove(move, 'g8f6')).toBe('wrong');
    expect(whyWeaker(move.fen, 'g8f6', after)).toContain('كش مات');
  });

  it('نقلة خارج الخط وضمن 5%: زينة. والمحرك الساكت لا يخترع سببًا', () => {
    const move = movesOf(lineOf('italian-bc5').line, 'w')[4]!;
    expect(move.san).toBe('Bc4');
    expect(judgeBookMove(move, 'f1b5')).toBe('fine');
    expect(judgeBookMove(move, 'f1c4')).toBe('book');
    expect(judgeBookMove(move, 'f3g5')).toBe('wrong');
    expect(whyWeaker(move.fen, 'f3g5', [])).toBe(LESSON_WORDS.weaker);
  });
});

describe('التكرار والتقدم', () => {
  const [italian, e5] = OPENINGS as unknown as [(typeof OPENINGS)[number], (typeof OPENINGS)[number]];
  const pick = (mode: LinePick['mode']): LinePick => ({ line: e5.lines[0]!, mode });
  const at = (today: string) => ({ today, at: `${today}T10:00:00.000Z` });
  const put = (all: Map<string, PracticeRecord>, record: PracticeRecord) => new Map(all).set(record.key, record);

  it('الشرح: بكرة. ثم من الذاكرة بلا غلط: 3 و7 و21 يومًا، ثم أتقنته. والغلط يرجّعه بكرة', () => {
    let practice = new Map<string, PracticeRecord>();
    let day = '2026-12-31';
    const shown = afterLesson(practice, pick('learn'), true, at(day));
    expect(shown).toMatchObject({ key: practiceKey('opening', 'e5-qh5'), kind: 'opening', due: '2027-01-01', streak: 0, stage: 1, clean: false, level: null });
    expect(returnText(shown, day)).toBe('يرجع لك بكرة.');
    practice = put(practice, shown);
    // من الذاكرة في اليوم نفسه: لا يتقدم الموعد
    const early = afterLesson(practice, pick('recall'), true, at(day));
    expect(early).toMatchObject({ due: '2027-01-01', stage: 2 });
    practice = put(practice, early);
    for (const days of [3, 7, 21]) {
      day = practice.get('opening:e5-qh5')?.due as string;
      const record = afterLesson(practice, pick('recall'), true, at(day));
      expect(record.due).toBe(addDays(day, days));
      practice = put(practice, record);
    }
    day = practice.get('opening:e5-qh5')?.due as string;
    const done = afterLesson(practice, pick('recall'), true, at(day));
    expect(done.due).toBeNull();
    expect(returnText(done, day)).toBe('أتقنته.');
    const slip = afterLesson(put(practice, done), pick('recall'), false, at(day));
    expect(slip).toMatchObject({ streak: 0, due: addDays(day, 1), clean: false, stage: 2 });
  });

  it('حالة كل افتتاحية: جديدة، تتعلمها، أتقنتها، وكم خط حان وقته', () => {
    const today = '2027-01-10';
    const record = (id: string, due: string | null): PracticeRecord => ({
      key: practiceKey('opening', id), kind: 'opening', streak: due ? 1 : 4, due, last: '2027-01-02', at: '2027-01-02T10:00:00.000Z', clean: true, level: null, stage: 2,
    });
    const of = (...records: PracticeRecord[]) => new Map(records.map((one) => [one.key, one]));
    const text = (practice: Map<string, PracticeRecord>, opening = e5) => progressText(opening, progressOf(opening, practice, today));
    expect(text(of())).toBe('جديدة، 4 خطوط');
    expect(text(of(record('e5-qh5', '2027-01-20')))).toBe('تتعلمها: 1 من 4 خطوط');
    expect(text(of(record('e5-qh5', '2027-01-10'), record('e5-ng5', '2027-01-03')))).toBe('تتعلمها: 2 من 4 خطوط. حان وقت خطين');
    expect(text(of(...e5.lines.map(({ id }) => record(id, null))))).toBe('أتقنتها');
    expect(text(of(record('e5-qh5', null)), italian)).toBe('جديدة، 8 خطوط');
  });

  it('التالي: ما حان وقته، ثم الجديد بترتيبه، ثم يتنوع', () => {
    const today = '2027-01-10';
    const record = (id: string, due: string | null): [string, PracticeRecord] => [
      practiceKey('opening', id),
      { key: practiceKey('opening', id), kind: 'opening', streak: 1, due, last: '2027-01-02', at: '', clean: true, level: null, stage: 2 },
    ];
    expect(pickLine(e5, new Map(), today)).toMatchObject({ line: { id: 'e5-qh5' }, mode: 'learn' });
    expect(pickLine(e5, new Map([record('e5-qh5', '2027-01-20')]), today)).toMatchObject({ line: { id: 'e5-quiet' }, mode: 'learn' });
    const due = new Map([record('e5-qh5', '2027-01-09'), record('e5-ng5', '2027-01-05')]);
    expect(pickLine(e5, due, today)).toMatchObject({ line: { id: 'e5-ng5' }, mode: 'recall' });
    expect(pickLine(e5, due, today, { skip: 'e5-ng5' })).toMatchObject({ line: { id: 'e5-qh5' } });
    const all = new Map(e5.lines.map(({ id }) => record(id, '2027-02-01')));
    const seen = new Set([0, 0.3, 0.6, 0.99].map((chance) => pickLine(e5, all, today, { chance }).line.id));
    expect(seen.size).toBe(4);
  });
});

describe('في المراجعة', () => {
  it('مباراة المستخدم أ: خرج عن الخط في نقلته 2 بالحصان', () => {
    expect(USER_A.playerColor).toBe('b');
    expect(reviewOpening(USER_A.moves, 'b')).toEqual({
      line: 'e5-qh5',
      says: ['الافتتاحية: الرد على e4.', 'خرجت عن الخط في نقلتك 2: الحصان إلى f6، والخط الحصان إلى c6.', 'نقلتك تنلعب، بس يروح فيها بيدق.'].map((text) => ({ text, focus: [] })),
    });
  });
  it('الخصم خرج، أو مشينا على الخط، أو خرجت بنقلة زينة', () => {
    const line = uciOf('italian-bc5');
    const said = (moves: string[]) => reviewOpening(moves, 'w')?.says.map(({ text }) => text).join(' ');
    expect(said([...line.slice(0, 5), 'h7h6', 'd2d3'])).toBe('الافتتاحية: الإيطالية. أنا خرجت عن الخط في نقلتي 3: البيدق إلى h6.');
    expect(said(line)).toBe('الافتتاحية: الإيطالية. ومشينا على الخط.');
    expect(said([...line, 'a7a6'])).toBe('الافتتاحية: الإيطالية. ومشينا على الخط.');
    expect(said([...line.slice(0, 6), 'd2d3', 'g8f6'])).toContain('ونقلتك زينة.');
  });
  it('ليست من الثلاث، أو بلون ثانٍ: لا شيء', () => {
    expect(openingOf(['c2c4', 'e7e5'], 'w')).toBeNull();
    expect(openingOf(['e2e4', 'e7e5', 'b1c3'], 'w')).toBeNull();
    expect(openingOf(['d2d4', 'g8f6'], 'b')).toBeNull();
    expect(openingOf(uciOf('italian-bc5'), 'w')?.line.id).toBe('italian-bc5');
    expect(openingOf(uciOf('italian-bc5'), 'b')?.opening.id).toBe('e5');
    expect(openingOf([], 'w')).toBeNull();
  });
});

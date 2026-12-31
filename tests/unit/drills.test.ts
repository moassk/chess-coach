import { beforeAll, describe, expect, it } from 'vitest';
import { collectDrills, newDrillsOf, type MistakesOfGame } from '../../src/coach/drills/collect';
import { isDoubtful, judgeAnswer, judgeDeeper, type DrillVerdict } from '../../src/coach/drills/judge';
import { gameMistakes, HOPELESS, positionKey, type GameMistake } from '../../src/coach/drills/mistakes';
import { reviewGame, type RealReview } from '../../src/coach/gameReview';
import type { GameRecord } from '../../src/data/records';
import { replay } from '../../src/engine/replay';
import { Scene } from '../../src/engine/scene';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { cp, linesOf as written } from '../coach/lines';
import { loadStockfish } from '../engine/stockfish';
import { linesOf, LONG_BLACK, LONG_WHITE, USER_A, USER_B, USER_C } from '../games';

/** مراجعة المباراة أثقل ما هنا، فتُحسب مرة. */
const reviews = new Map<GameRecord, RealReview>();
const reviewOf = (game: GameRecord): RealReview => {
  const known = reviews.get(game) ?? reviewGame(game.moves, linesOf(game), game.playerColor);
  reviews.set(game, known);
  return known;
};
const mistakesOf = (game: GameRecord) => gameMistakes(game.moves, linesOf(game), game.playerColor);
const at = (game: GameRecord, name: string) => {
  const played = replay(game.moves);
  const ply = played.findIndex((move, i) => move.color === game.playerColor && `${Math.floor(i / 2) + 1}.${move.san}` === name);
  const { fenBefore: fen, uci } = played[ply] as (typeof played)[number];
  return { ply, fen, uci, before: linesOf(game)[ply] ?? [], mistake: mistakesOf(game).find((one) => one.ply === ply) };
};

describe('من الخطأ إلى التمرين', () => {
  it('«خطأ» و«خطأ كبير» و«فرصة ضائعة» لي وحدي، باللونين', () => {
    for (const game of [USER_A, USER_B, USER_C, LONG_WHITE, LONG_BLACK]) {
      const { moves } = reviewOf(game);
      const expected = moves.flatMap(({ side, label }, ply) =>
        side === game.playerColor && ['mistake', 'blunder', 'miss'].includes(label) ? [ply] : [],
      );
      expect(mistakesOf(game).map(({ ply }) => ply)).toEqual(expected);
      expect(expected.length).toBeGreaterThan(2);
    }
  }, 60_000);

  it('شرط الوضوح: سبب مثبت، أو كش مات، أو 10% عن الثاني. والموقف الضايع لا', () => {
    const all = [USER_A, USER_B, USER_C, LONG_WHITE, LONG_BLACK].flatMap((game) => {
      const { moves } = reviewOf(game);
      return mistakesOf(game).map((mistake) => ({ ...mistake, chance: moves[mistake.ply]?.chanceBefore ?? 0 }));
    });
    for (const { fit, chance, kind, chanceBefore, chanceAfter, loss } of all) {
      expect(chanceBefore).toBe(chance);
      expect(chanceBefore - chanceAfter).toBeCloseTo(loss, 5);
      if (chance < HOPELESS) expect(fit).toBe('hopeless');
      else if (kind) expect(fit).toBe('ok');
    }
    expect(all.some(({ fit }) => fit === 'unclear')).toBe(true);
  }, 60_000);

  it('مباراة ج: 30.Rc7 جوابه Rc8 كش مات، و44.Kg3 يتجنب الجمود', () => {
    const mate = at(USER_C, '30.Rc7');
    expect(mate.mistake).toMatchObject({ kind: 'missed-mate', fit: 'ok' });
    const answer = (uci: string) => judgeAnswer({ ...mate, uci, after: null, played: ['c1c7'] });
    expect(answer('c1c8')).toBe('right');
    // نقلة فائزة وليست كش المات
    expect(answer('d6c8')).toBe('wrong');

    const draw = at(USER_C, '44.Kg3');
    expect(draw.mistake).toMatchObject({ kind: 'stalemated', fit: 'ok' });
    const best = draw.before[0]?.pv[0] ?? '';
    expect(judgeAnswer({ ...draw, uci: best, after: null, played: ['f2g3'] })).toBe('right');
    expect(judgeAnswer({ ...draw, uci: 'f2g3', after: null, played: [] })).toBe('wrong');
    expect(new Scene(draw.fen).after(best)?.isStalemate).toBe(false);
  });

  it('الموقف نفسه بعدّاد نقلات مختلف مفتاحه واحد، وبدور أو تبييت مختلف اثنان', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 20';
    expect(positionKey(fen)).toBe(positionKey('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 7 31'));
    expect(positionKey(fen)).not.toBe(positionKey(fen.replace(' w ', ' b ')));
    expect(positionKey(fen)).not.toBe(positionKey(fen.replace('KQkq', 'KQ')));
  });
});

describe('جمع التمارين', () => {
  const mistake = (key: string, loss: number, change: Partial<GameMistake> = {}): GameMistake => ({
    ply: 4,
    label: 'blunder',
    kind: 'hung-piece',
    loss,
    chanceBefore: 60,
    chanceAfter: 60 - loss,
    key,
    fit: 'ok',
    ...change,
  });
  const game = (id: string, day: number, ...mistakes: GameMistake[]): MistakesOfGame => ({
    id,
    startedAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`,
    playerColor: 'w',
    mistakes,
  });
  const games = [
    game('أ', 1, mistake('س', 20), mistake('ص', 50)),
    game('ب', 2, mistake('س', 35, { kind: 'missed-mate', ply: 8 }), mistake('ع', 99, { fit: 'unclear' })),
  ];
  it('موقف مكرر تمرين واحد: بأكبر خسارة وسببها، ومصادره الأحدث أولًا', () => {
    expect(collectDrills(games)).toEqual([
      { key: 'ص', kind: 'hung-piece', loss: 50, sources: [{ gameId: 'أ', ply: 4 }] },
      { key: 'س', kind: 'missed-mate', loss: 35, sources: [{ gameId: 'ب', ply: 8 }, { gameId: 'أ', ply: 4 }] },
    ]);
  });
  it('الجديد من مباراة: ما ليس له مصدر ثانٍ', () => {
    const drills = collectDrills(games);
    expect(newDrillsOf(drills, 'أ')).toBe(1);
    expect(newDrillsOf(drills, 'ب')).toBe(0);
  });
  it('حُذفت مباراة: يروح ما ليس له مصدر آخر وحده', () => {
    expect(collectDrills(games.slice(1)).map(({ key }) => key)).toEqual(['س']);
    expect(collectDrills([])).toEqual([]);
  });
});

describe('الحكم على الجواب', () => {
  let engine: UciEngine;
  beforeAll(async () => {
    engine = await loadStockfish();
  }, 60_000);

  it.each([
    ['بالأبيض', USER_B, '11.Ne4'],
    ['بالأسود', USER_A, '8.g5'],
  ])('كل النقلات القانونية %s: الصح أقل من 5%% عن الأفضل، ونقلة المباراة غلط', async (_, game, name) => {
    const { fen, uci: played, before } = at(game, name);
    const seen = new Set<DrillVerdict>();
    for (const uci of new Scene(fen).replies()) {
      const next = new Scene(fen).after(uci) as Scene;
      const after = await engine.probe(next.fen);
      const verdict = judgeAnswer({ fen, uci, before, after, played: [played] });
      seen.add(verdict);
      if (uci === before[0]?.pv[0]) expect(verdict).toBe('right');
      if (uci === played) expect(verdict).toBe('wrong');
    }
    expect([...seen].sort()).toEqual(['right', 'wrong']);
  }, 180_000);

  it.each(['w', 'b'] as const)('حساب ثانٍ لفرق بين 5%% و15%% وحده، والحكم من الأعمق، ودور %s', (turn) => {
    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const [open, best, mine, reply] =
      turn === 'w'
        ? [START, 'e2e4', 'a2a4', 'e7e5']
        : ['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'e7e5', 'a7a5', 'd2d4'];
    const before = written([cp(100), `${best} ${reply === 'd2d4' ? 'g1f3' : 'e7e5'}`]);
    const answered = (value: number, played: string[] = []) => ({ fen: open, uci: mine, before, after: written([cp(value), reply]), played });
    // 100 تعني 59%. فرق 3% و8% و20%
    expect(isDoubtful(answered(-65))).toBe(false);
    expect(judgeAnswer(answered(-10))).toBe('wrong');
    expect(isDoubtful(answered(-10))).toBe(true);
    expect(isDoubtful(answered(130))).toBe(false);
    expect(isDoubtful(answered(-10, [mine]))).toBe(false);
    const deeper = (afterBest: number, afterMine: number) =>
      judgeDeeper(answered(-10), written([cp(-afterBest), reply === 'd2d4' ? 'g1f3' : 'e7e5']), written([cp(-afterMine), reply]));
    expect(deeper(60, 40)).toBe('right');
    expect(deeper(100, 20)).toBe('wrong');
    expect(judgeDeeper(answered(-10), [], written([cp(0), reply]))).toBe('wrong');
  });

  it('كش مات في نقلة هو المطلوب: لا حساب ثانٍ', () => {
    const mate: PositionLines = [{ score: { mate: 1 }, pv: ['a1a8'] }];
    const input = { fen: '6k1/5ppp/8/8/8/8/5PPP/R3R1K1 w - - 0 30', uci: 'a1a7', before: mate, after: written([cp(-700), 'g7g6']), played: [] };
    expect(judgeAnswer(input)).toBe('wrong');
    expect(isDoubtful(input)).toBe(false);
  });

  const fen = '6k1/5ppp/8/8/8/8/5PPP/R3R1K1 w - - 0 30';
  const mateLines: PositionLines = [
    { score: { mate: 1 }, pv: ['a1a8'] },
    { score: { mate: 1 }, pv: ['e1e8'] },
  ];
  it('كش مات في نقلة: أي كش مات صحيح، وغيره غلط ولو كان فائزًا', () => {
    const answer = (uci: string) => judgeAnswer({ fen, uci, before: mateLines, after: written([cp(-900), 'g7g6']), played: [] });
    expect([answer('a1a8'), answer('e1e8'), answer('a1a7')]).toEqual(['right', 'right', 'wrong']);
  });

  it('ثاني أفضل المحفوظ يكفي بلا محرك، وغيره ينتظره ولا يُحسب عليك', () => {
    const open = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const before = written([cp(30), 'e2e4 e7e5'], [cp(20), 'd2d4 d7d5']);
    const answer = (uci: string, after: PositionLines | null = null) => judgeAnswer({ fen: open, uci, before, after, played: [] });
    expect(answer('d2d4')).toBe('right');
    expect(answer('g2g4')).toBe('unknown');
    expect(answer('g2g4', [])).toBe('unknown');
    expect(answer('g2g4', written([cp(150), 'd7d5']))).toBe('wrong');
    expect(answer('c2c4', written([cp(-10), 'e7e5']))).toBe('right');
    const worse = written([cp(30), 'e2e4 e7e5'], [cp(-200), 'd2d4 d7d5']);
    expect(judgeAnswer({ fen: open, uci: 'd2d4', before: worse, after: null, played: [] })).toBe('wrong');
  });
});

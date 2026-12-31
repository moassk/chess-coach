import { describe, expect, it } from 'vitest';
import { collectDrills } from '../../src/coach/drills/collect';
import { Analyses } from '../../src/data/analyses';
import { readBackup, writeBackup } from '../../src/data/backup';
import type { AnalysisDatabase } from '../../src/data/database';
import { DrillBook } from '../../src/data/drillBook';
import { LocalData } from '../../src/data/localData';
import { playerRating, pointsAt, startingTest } from '../../src/data/playerRating';
import {
  DEFAULT_CHOICES,
  isCounted,
  isVoided,
  ownMoveCount,
  PLAY_MODES,
  type AnalysisRecord,
  type GameRecord,
} from '../../src/data/records';
import { GameAnalyzer } from '../../src/engine/analyzer';
import { otherColor } from '../../src/engine/game';
import { ANALYSIS_ENGINE } from '../../src/engine/stockfish/lines';
import { DRAWN, linesOf, UNFINISHED, USER_A, USER_B, voided, WON } from '../games';
import { measured } from '../placement';

const COLORS = ['w', 'b'] as const;
const rated = (game: GameRecord, day: number): GameRecord => ({
  ...game,
  id: `r${day}`,
  mode: 'rated',
  startedAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`,
});

describe('متى تُلغى', () => {
  it.each(COLORS)('استسلام ونقلاتك أقل من 4، في كل وضع، ودورك %s', (playerColor) => {
    const offset = playerColor === 'w' ? 1 : 0;
    for (const mode of PLAY_MODES) {
      for (let count = 0; count <= 12; count += 1) {
        const moves = WON.moves.slice(0, count);
        const game = { ...WON, mode, playerColor, moves, outcome: { winner: otherColor(playerColor), reason: 'resignation' } } as GameRecord;
        const own = Math.floor((count + offset) / 2);
        expect(ownMoveCount(moves, playerColor)).toBe(own);
        expect([isVoided(game), isCounted(game)]).toEqual([own < 4, own >= 4]);
      }
    }
  });

  it.each(COLORS)('كش المات والتعادل يُحسبان مهما قصرت، والناقصة والمتروكة لا هذي ولا هذي: %s', (playerColor) => {
    const mate = { ...WON, playerColor, moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], outcome: { winner: 'b', reason: 'checkmate' } } as GameRecord;
    const draw = { ...DRAWN, playerColor, moves: ['e2e4'], outcome: { winner: null, reason: 'repetition' } } as GameRecord;
    for (const game of [mate, draw]) expect([isVoided(game), isCounted(game)]).toEqual([false, true]);
    const open = { ...UNFINISHED, playerColor, moves: ['e2e4'] };
    for (const game of [open, { ...open, abandoned: true as const }]) {
      expect([isVoided(game), isCounted(game)]).toEqual([false, false]);
    }
  });
});

describe.each(COLORS)('لا تدخل في شيء، ودورك %s', (playerColor) => {
  const cancelled = rated(voided(1, { playerColor }), 1);
  const lost = rated(playerColor === 'w' ? USER_B : USER_A, 5);

  it('النقاط وعدد المصنفات كأنها لم تكن، وأول مصنفة بعدها رقمها 1', () => {
    const [without, withIt] = [playerRating([lost], []), playerRating([cancelled, lost], [])];
    expect(withIt).toEqual(without);
    expect(withIt.steps.has(cancelled.id)).toBe(false);
    expect(withIt.steps.get(lost.id)?.n).toBe(1);
    expect(playerRating([cancelled], [])).toMatchObject({ points: 700, ratedGames: 0 });
    // ولا «نقاطك وقتها»
    const free: GameRecord = { ...WON, startedAt: '2026-12-09T10:00:00.000Z' };
    expect(pointsAt(free, [cancelled], [])).toBeNull();
  });

  it('اختبار بعدها هو الذي يحدد البداية: لم تبدأ المصنفات بعد', () => {
    const test = measured('t', '2026-12-03T10:00:00.000Z', 1000);
    expect(startingTest([cancelled, lost], [test])?.id).toBe('t');
    expect(startingTest([rated(lost, 2)], [test])).toBeNull();
  });

  it('شاشة النهاية لا تعرضها، وتبقى في السجل وفي النسخة الاحتياطية بلا حقل جديد', async () => {
    const saved = { games: [lost, rated(cancelled, 8)], placements: [], drills: [], practice: [] };
    const data = new LocalData({ readAll: async () => ({ ...saved, choices: null }), write: async () => undefined });
    await data.load();
    expect(data.snapshot.lastFinished?.id).toBe(lost.id);
    expect(data.snapshot.games).toHaveLength(2);
    expect(data.snapshot.unfinished.rated).toBeNull();
    const text = writeBackup({ ...saved, choices: DEFAULT_CHOICES }, new Date());
    expect(readBackup(text).games).toEqual(saved.games);
  });

  it('لا تبدّل اللون: الجديدة بلون الملغاة نفسه، والمحسوبة تبدّله', async () => {
    const open = async (games: GameRecord[]) => {
      const data = new LocalData({
        readAll: async () => ({ games, placements: [], drills: [], practice: [], choices: null }),
        write: async () => undefined,
      });
      await data.load();
      return data.nextColor('rated');
    };
    // قبلها مباراة باللون الثاني، فدورك هذا اللون
    const before = rated({ ...lost, playerColor: otherColor(playerColor), outcome: { winner: null, reason: 'stalemate' } }, 1);
    expect(await open([before])).toBe(playerColor);
    expect(await open([before, rated(cancelled, 2), rated(cancelled, 3)])).toBe(playerColor);
    expect(await open([before, rated(cancelled, 2), rated(lost, 3)])).toBe(otherColor(playerColor));
  });

  it('لا تمارين منها ولا من تحليل قديم محفوظ لها، ولا تنتظر «حلّلها»', async () => {
    const lines = linesOf(playerColor === 'w' ? USER_B : USER_A);
    // تحليل محفوظ من قبل هذه القاعدة، بكل مواقفها
    const stored = new Map<string, AnalysisRecord>(
      [lost, cancelled].map(({ id, moves }) => [id, { id, engine: ANALYSIS_ENGINE, lines: lines.slice(0, moves.length + 1) }]),
    );
    const database: AnalysisDatabase = {
      readAnalysis: async (id) => stored.get(id) ?? null,
      writeAnalysis: async (record) => void stored.set(record.id, record),
    };
    const analyzer = new GameAnalyzer(async () => {
      throw new Error('لا محرك هنا');
    });
    const waiting = rated(voided(2, { playerColor }), 2);
    const games = [cancelled, waiting, lost];
    const data = new LocalData({
      readAll: async () => ({ games, placements: [], drills: [], practice: [], choices: null }),
      write: async () => undefined,
    });
    await data.load();
    const book = new DrillBook(data, new Analyses(database, analyzer, () => true), () => '2026-12-30');
    book.watch();
    await book.collected();
    expect(book.shelf.games.map(({ id }) => id)).toEqual([lost.id]);
    expect(book.shelf.waiting).toEqual([]);
    expect(book.shelf.drills).toEqual(collectDrills(book.shelf.games));
    expect(book.shelf.drills.length).toBeGreaterThan(0);
  });
});

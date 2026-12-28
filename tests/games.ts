import type { CoachId } from '../src/coach/coaches';
import type { AnalysisRecord, GameRecord } from '../src/data/records';
import { sampleGame } from '../src/data/sampleGame';
import { otherColor, type Color } from '../src/engine/game';
import { ANALYSIS_ENGINE, type PositionLines } from '../src/engine/stockfish/lines';
import analyses from './fixtures/analyses.json' with { type: 'json' };

const SAMPLE = sampleGame.moves.map((move) => move.uci);
const STALEMATE =
  'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6';

/** أول 66 نقلة من مباراة طويلة بين Maia وMaia، ولم تنتهِ. الأبيض يلعب بعد كل عدد زوجي. */
export const LONG_GAME = (
  'd2d4 g8f6 c1g5 e7e5 d4e5 f8b4 c2c3 b4c5 g5f6 g7f6 b2b4 c5b6 f2f4 f6e5 f4e5 d8h4 g2g3 h4e4 g1f3 ' +
  'e8g8 b1d2 e4d5 d2b3 d5d1 e1d1 d7d6 e5d6 c7d6 e2e3 f8e8 f1c4 b8c6 h1e1 d6d5 c4d5 b6e3 e1e3 e8e3 ' +
  'f3g5 c8g4 d1d2 e3e2 d2d3 a8e8 h2h3 e2e3 d3c4 g4e6 b3d4 e6d5 c4d5 e3c3 d4f5 e8d8 d5e4 d8e8 e4f4 ' +
  'e8e5 f5d6 h7h6 g5f7 e5h5 a1e1 h5h3 e1e8 g8g7 d6b7 c3g3 f4f5 g3f3 f5e6 c6d4 e6e7 f3f7 e7d8 d4e6 ' +
  'e8e6 h6h5 b7d6 f7f8 e6e8 f8f6 e8e7 g7g6 d6f7 f6f7 b4b5 f7e7 d8e7 h3e3 e7d6 h5h4 d6c6 h4h3 c6c5 ' +
  'e3e5 c5c6 h3h2 c6d6 g6f6 b5b6 h2h1q b6a7 e5e6 d6c5 e6e5 c5b6 e5e8 b6a6 e8a8 a6b6 f6e7 a2a4 ' +
  'h1b1 b6c5 a8a7 c5c6 a7a4 c6d5 b1d1 d5c5 d1d3 c5c6 a4a6 c6c5 d3d6 c5b5 d6d7 b5a6 d7d6 a6b5 e7d7'
).split(' ');

function record(number: number, change: Partial<GameRecord>): GameRecord {
  const startedAt = new Date(Date.UTC(2026, 11, 1, 9, number)).toISOString();
  return {
    id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    startedAt,
    savedAt: startedAt,
    mode: 'free',
    coachId: 'abu-saleh',
    strength: 700,
    playerColor: 'w',
    moves: SAMPLE,
    outcome: { winner: 'w', reason: 'checkmate' },
    ...change,
  };
}

/** مباراة المثال كاملة، 39 نقلة وتنتهي بمات من الأبيض. */
export const WON = record(1, { playerColor: 'w', strength: 900 });
export const LOST = record(1, { playerColor: 'b', coachId: 'noura', strength: 1300 });
export const DRAWN = record(1, {
  moves: STALEMATE.split(' '),
  outcome: { winner: null, reason: 'stalemate' },
});
/** لم تنتهِ بعد، والدور للأبيض. */
export const UNFINISHED = record(99, { moves: SAMPLE.slice(0, 20), outcome: null });

/** 40 نقلة من مباراة بين Maia وMaia، وآخرها كش مات من الأبيض. لقياس زمن التحليل. */
export const FORTY_MOVES = (
  'e2e4 d7d5 b1c3 c7c6 e4d5 c6d5 g1f3 e7e6 d2d4 b8c6 f1b5 e6e5 d4e5 a7a6 b5a4 c8d7 c3d5 b7b5 c1g5 ' +
  'f7f6 d5f6 g7f6 a4b3 f6g5 d1e2 a6a5 e2b5 g5g4 f3d2 c6e5 b5e5 f8e7 e5h8 e7f6 h8g8 e8e7 e1c1 d8g8 ' +
  'd2e4 a5a4 e4c5 a4b3 c5d7 b3a2 d1e1 e7d8 d7f6 a2a1q c1d2 g8g6 e1a1 g6f6 a1a8 d8c7 a8a7 c7d6 ' +
  'a7a6 d6e7 a6a7 e7d6 h1e1 g4g3 a7a6 d6d7 a6f6 g3h2 e1h1 d7c7 h1h2 h7h6 f6h6 c7b7 h2h3 b7a7 h3g3 ' +
  'a7b7 g3g7 b7b8 h6h8'
).split(' ');

/** المباريات التي لها تحليل محفوظ من المحرك الحقيقي في tests/fixtures/analyses.json. */
export const GAME_LINES = { sample: SAMPLE, stalemate: STALEMATE.split(' ') };

/** مباراة ناقصة فيها هذا العدد من النقلات الكاملة، والدور للأبيض. */
export const longGame = (count: number) =>
  record(98, { strength: 1000, moves: LONG_GAME.slice(0, count * 2), outcome: null });

/** مباريات مختلفة الطول واللون والمدرب والقوة والنهاية. كلها صحيحة. */
export function manyGames(count: number): GameRecord[] {
  return Array.from({ length: count }, (_, i) => {
    const playerColor: Color = i % 2 === 0 ? 'w' : 'b';
    const coachId: CoachId = i % 3 === 0 ? 'noura' : 'abu-saleh';
    const base = { playerColor, coachId, strength: 600 + (i % 11) * 100 };
    if (i % 10 === 0) return record(i, base);
    if (i % 10 === 5) return record(i, { ...base, moves: DRAWN.moves, outcome: DRAWN.outcome });
    const moves = SAMPLE.slice(0, 5 + i);
    return record(i, {
      ...base,
      moves,
      outcome: { winner: otherColor(playerColor), reason: 'resignation' },
    });
  });
}

/** تحليل المحرك الحقيقي لمباراة من GAME_LINES، بترتيب المواقف. */
export function linesOf({ moves }: Pick<GameRecord, 'moves'>): PositionLines[] {
  const name = (['sample', 'stalemate'] as const).find(
    (candidate) => GAME_LINES[candidate].join() === moves.join(),
  );
  if (!name) throw new Error('لا يوجد تحليل لهذه المباراة. راجع tests/fixtures/makeAnalyses.test.ts');
  return analyses[name] as PositionLines[];
}

/** سجلات التحليل كما يحفظها التطبيق. */
export const analysesOf = (games: readonly GameRecord[] = []): AnalysisRecord[] =>
  games.map((game) => ({ id: game.id, engine: ANALYSIS_ENGINE, lines: linesOf(game) }));

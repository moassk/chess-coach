import type { CoachId } from '../src/coach/coaches';
import type { AnalysisRecord, GameRecord } from '../src/data/records';
import { sampleGame } from '../src/data/sampleGame';
import { otherColor, type Color } from '../src/engine/game';
import { SPEED_GAME } from '../src/engine/speed';
import { ANALYSIS_ENGINE, type PositionLines } from '../src/engine/stockfish/lines';
import { USER_MOVES } from './userGames';
import analyses from './fixtures/analyses.json' with { type: 'json' };

const SAMPLE = sampleGame.moves.map((move) => move.uci);
const STALEMATE =
  'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6';

/**
 * مباراتان بين Maia وMaia، انتهت كل واحدة على الرقعة، وفيهما أطول جمل الشرح:
 * الأولى للأبيض («تبادل خاسر» و«فاتك مكسب» وقطعة مكشوفة)، والثانية للأسود (أطول «فاتك مكسب»).
 */
const LONG_TEXTS_WHITE = (
  'e2e4 e7e5 g1f3 f8c5 d2d4 e5d4 f1b5 d4d3 e1g1 d8f6 c2d3 c7c6 d3d4 c5d6 b5a4 g8e7 f1e1 b7b5 a4b3 ' +
  'b8a6 c1g5 f6g6 e4e5 d6b4 g5e7 b4e7 d4d5 e7b4 d5c6 d7c6 f3d4 c8g4 b1c3 a8d8 d4c6 g4d1 e5e6 d8d6 ' +
  'c3d1 d6c6 e6e7 c6e6 e1e6 f7e6 b3e6 g6e6 a1c1 e6e7 c1c8 e8f7 c8h8 e7e1'
).split(' ');
const LONG_TEXTS_BLACK = (
  'e2e4 e7e5 d2d4 e5d4 d1d4 b8c6 d4c3 g8f6 f1c4 f6e4 c3f3 d8e7 b1c3 e4c3 c4e2 c3e4 e2c4 c6d4 c1g5 ' +
  'e4g5 e1f1 d4c2 f3f7 g5f7 c4f7 e8f7 a1d1 c2b4 d1d4 b4c2 d4f4 f7e8 f4f8 h8f8 g1f3 f8f3 g2f3 e7e1 ' +
  'f1g2 c2e3 f2e3 e1e2 g2g1 e2f3 b2b4 f3e3 g1g2 d7d5 g2f1 e3f3 f1g1 c8h3 a2a4 h3g2 b4b5 f3f1'
).split(' ');

/** تبادل وزيرين عادي في الافتتاح: 9.Bc4 Qxd1+ والقلعة تقدر ترد. ثم استسلم الأبيض. */
const TRADE_MOVES =
  'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6 d2d4 d7d6 d4e5 c6e5 f3e5 d6e5 c1g5 h7h6 g5f6 g7f6 f1c4 d8d1 a1d1 c8e6'.split(
    ' ',
  );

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
export const LONG_WHITE = record(1, {
  playerColor: 'w',
  moves: LONG_TEXTS_WHITE,
  outcome: { winner: 'b', reason: 'checkmate' },
});
export const LONG_BLACK = record(1, {
  playerColor: 'b',
  moves: LONG_TEXTS_BLACK,
  outcome: { winner: 'b', reason: 'checkmate' },
});
export const TRADED = record(1, {
  playerColor: 'w',
  moves: TRADE_MOVES,
  outcome: { winner: 'b', reason: 'resignation' },
});
/** مباريات المستخدم الثلاث. قوة الخصم غير معروفة، و700 هي قوته التلقائية عند نقاطه. */
export const USER_A = record(1, {
  playerColor: 'b',
  moves: USER_MOVES.userA,
  outcome: { winner: 'w', reason: 'resignation' },
});
export const USER_B = record(1, {
  playerColor: 'w',
  moves: USER_MOVES.userB,
  outcome: { winner: 'b', reason: 'resignation' },
});
export const USER_C = record(1, {
  playerColor: 'w',
  moves: USER_MOVES.userC,
  outcome: { winner: null, reason: 'stalemate' },
});
/** استسلام قبل نقلتك الرابعة: ملغاة. n رقمها، وown كم نقلة لعبتها أنت. */
export const voided = (n: number, change: Partial<GameRecord> = {}, own = 3): GameRecord => {
  const { playerColor = 'w' } = change;
  return record(n, {
    playerColor,
    moves: SAMPLE.slice(0, playerColor === 'w' ? own * 2 - 1 : own * 2),
    outcome: { winner: otherColor(playerColor), reason: 'resignation' },
    ...change,
  });
};
/** لم تنتهِ بعد، والدور للأبيض. */
export const UNFINISHED = record(99, { moves: SAMPLE.slice(0, 20), outcome: null });

/** مباراة صفحة القياس: 40 نقلة، وآخرها كش مات من الأبيض. */
export const FORTY_MOVES = [...SPEED_GAME];

/** المباريات التي لها تحليل محفوظ من المحرك الحقيقي في tests/fixtures/analyses.json. */
export const GAME_LINES = {
  sample: SAMPLE,
  stalemate: STALEMATE.split(' '),
  longTextsWhite: LONG_TEXTS_WHITE,
  longTextsBlack: LONG_TEXTS_BLACK,
  trade: TRADE_MOVES,
  ...USER_MOVES,
};

/** مباراة ناقصة فيها هذا العدد من النقلات الكاملة، والدور للأبيض. */
export const longGame = (count: number) =>
  record(98, { strength: 1000, moves: LONG_GAME.slice(0, count * 2), outcome: null });

/** مباريات مختلفة الطول واللون والمدرب والقوة والنهاية. كلها صحيحة، ولا واحدة ملغاة: أقصرها 4 نقلات لك. */
export function manyGames(count: number): GameRecord[] {
  return Array.from({ length: count }, (_, i) => {
    const playerColor: Color = i % 2 === 0 ? 'w' : 'b';
    const coachId: CoachId = i % 3 === 0 ? 'noura' : 'abu-saleh';
    const base = { playerColor, coachId, strength: 600 + (i % 11) * 100 };
    if (i % 10 === 0) return record(i, base);
    if (i % 10 === 5) return record(i, { ...base, moves: DRAWN.moves, outcome: DRAWN.outcome });
    const moves = SAMPLE.slice(0, 7 + i);
    return record(i, {
      ...base,
      moves,
      outcome: { winner: otherColor(playerColor), reason: 'resignation' },
    });
  });
}

/** تحليل المحرك الحقيقي لمباراة من GAME_LINES، بترتيب المواقف. */
export function linesOf({ moves }: Pick<GameRecord, 'moves'>): PositionLines[] {
  const name = (Object.keys(GAME_LINES) as (keyof typeof GAME_LINES)[]).find(
    (candidate) => GAME_LINES[candidate].join() === moves.join(),
  );
  if (!name) throw new Error('لا يوجد تحليل لهذه المباراة. راجع tests/fixtures/makeAnalyses.test.ts');
  return (analyses as unknown as Record<string, PositionLines[]>)[name] as PositionLines[];
}

/** سجلات التحليل كما يحفظها التطبيق. */
export const analysesOf = (games: readonly GameRecord[] = []): AnalysisRecord[] =>
  games.map((game) => ({ id: game.id, engine: ANALYSIS_ENGINE, lines: linesOf(game) }));

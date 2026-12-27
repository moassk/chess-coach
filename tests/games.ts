import type { CoachId } from '../src/coach/coaches';
import type { GameRecord } from '../src/data/records';
import { sampleGame } from '../src/data/sampleGame';
import { otherColor, type Color } from '../src/engine/game';

const SAMPLE = sampleGame.moves.map((move) => move.uci);
const STALEMATE =
  'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6';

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

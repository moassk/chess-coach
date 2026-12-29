import { ratingOf, startingRating, UNKNOWN_POINTS, type RatedResult, type Rating } from '../coach/rating';
import type { GameRecord } from './records';

/** المصنفات المنتهية ونتيجة كل واحدة لك. الناقصة لا تُحسب إلى أن تنتهي. */
function ratedResults(games: readonly GameRecord[]): RatedResult[] {
  return games.flatMap(({ mode, outcome, playerColor, id, startedAt, strength }) => {
    if (mode !== 'rated' || !outcome) return [];
    const score = outcome.winner === null ? 0.5 : outcome.winner === playerColor ? 1 : 0;
    return [{ id, startedAt, strength, score }];
  });
}

/** نقاط اللاعب من سجلاته. المصدر الوحيد لها في التطبيق. */
export const playerRating = (games: readonly GameRecord[]): Rating =>
  ratingOf(startingRating(UNKNOWN_POINTS, false), ratedResults(games));

/** الرقم مؤقت وجنبه «؟» لين تكمل 10 مباريات مصنفة. */
export const RATED_GAMES_TO_SETTLE = 10;

export function ratedGamesLeft(ratedGames: number): number {
  return Math.max(0, RATED_GAMES_TO_SETTLE - ratedGames);
}

export function pointsText(points: number, ratedGames: number): string {
  return ratedGamesLeft(ratedGames) > 0 ? `${points}؟` : String(points);
}

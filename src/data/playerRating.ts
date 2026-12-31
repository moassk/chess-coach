import {
  ratingOf,
  startingPoints,
  startingRating,
  UNKNOWN_POINTS,
  type RatedResult,
  type Rating,
} from '../coach/rating';
import { isCounted, isVoided, type GameRecord, type PlacementRecord } from './records';

/** المصنفات المنتهية ونتيجة كل واحدة لك. الناقصة لا تُحسب إلى أن تنتهي، والملغاة لا تُحسب أبدًا. */
function ratedResults(games: readonly GameRecord[]): RatedResult[] {
  return games.flatMap((game) => {
    const { mode, outcome, playerColor, id, startedAt, strength } = game;
    if (mode !== 'rated' || !outcome || !isCounted(game)) return [];
    const score = outcome.winner === null ? 0.5 : outcome.winner === playerColor ? 1 : 0;
    return [{ id, startedAt, strength, score }];
  });
}

/** وقت بداية أول مصنفة. بعدها لا يغيّر الاختبار شيئًا في النقاط. */
const firstRatedAt = (games: readonly GameRecord[]): string | null =>
  games.reduce<string | null>(
    (first, game) =>
      game.mode === 'rated' && !isVoided(game) && (first === null || game.startedAt < first) ? game.startedAt : first,
    null,
  );

const firstBy = <T>(items: readonly T[], time: (item: T) => string | undefined, until: string | null) =>
  items
    .flatMap((item) => ({ item, at: time(item) ?? '' }))
    .filter(({ at }) => at !== '' && (until === null || at <= until))
    .sort((a, b) => a.at.localeCompare(b.at))[0]?.item;

/** الاختبار الذي حدد رقم البداية: أول اختبار انتهى قبل أول مصنفة. ما بعده يقارنك بنفسك فقط. */
export const startingTest = (
  games: readonly GameRecord[],
  placements: readonly PlacementRecord[],
): PlacementRecord | null =>
  firstBy(placements, ({ result }) => result?.finishedAt, firstRatedAt(games)) ?? null;

/**
 * نقاطك لما بدأت مباراة: من المصنفات والاختبارات التي قبلها وحدها. null: ما كان لك رقم وقتها.
 */
export function pointsAt(
  { startedAt, mode }: Pick<GameRecord, 'startedAt' | 'mode'>,
  games: readonly GameRecord[],
  placements: readonly PlacementRecord[],
): number | null {
  const played = games.filter((game) => game.mode === 'rated' && isCounted(game) && game.startedAt < startedAt);
  const tests = placements.filter((test) => test.startedAt < startedAt).map((test) =>
    (test.result?.finishedAt ?? '') > startedAt ? { ...test, result: null } : test,
  );
  const hasPoints = mode === 'rated' || played.length > 0 || tests.some(({ result }) => result !== null);
  return hasPoints ? playerRating(played, tests).points : null;
}

/**
 * نقاط اللاعب من سجلاته. المصدر الوحيد لها في التطبيق.
 * من اختار رقمه وترك الاختبار ناقصًا يبدأ من اختياره.
 */
export function playerRating(
  games: readonly GameRecord[],
  placements: readonly PlacementRecord[],
): Rating {
  const test = startingTest(games, placements);
  const begun = test ?? firstBy(placements, ({ startedAt }) => startedAt, firstRatedAt(games));
  const start = startingPoints(begun?.chosen ?? UNKNOWN_POINTS, test?.result ?? null);
  return ratingOf(startingRating(start, test !== null), ratedResults(games));
}

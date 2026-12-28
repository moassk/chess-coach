import { countText } from './countText';
import type { AnalyzedMove } from './moves';

export type ReviewView = 'key' | 'all';

/** أقرب نقلة في القائمة لرقم معيّن، عشان التبديل بين العرضين ما يضيّع مكانك. */
export function closestMove<Move extends AnalyzedMove>(moves: readonly Move[], n: number): Move {
  const [first, ...rest] = moves;
  if (!first) throw new Error('قائمة النقلات فارغة');
  return rest.reduce(
    (best, move) => (Math.abs(move.n - n) < Math.abs(best.n - n) ? move : best),
    first,
  );
}

/** «أهم 5 لحظات»، بعددها الحقيقي. */
export const momentsText = (count: number): string =>
  `أهم ${countText(count, { one: 'لحظة', two: 'لحظتين', few: 'لحظات', many: 'لحظة' })}`;

/** أول وآخر رقم في جدول الكمبيوتر: 8 نقلات حول النقلة الحالية. */
export function tableWindow(n: number, total: number, size = 8): [first: number, last: number] {
  const first = Math.max(1, Math.min(n - size / 2, total - size + 1));
  return [first, Math.min(total, first + size - 1)];
}

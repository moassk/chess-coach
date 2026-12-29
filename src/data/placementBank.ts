import type { PlacementItem } from '../coach/placement/item';

/** بنك المواقف ملف كبير، فلا ينزل إلا مع الاختبار. */
export const loadPlacementBank = (): Promise<PlacementItem[]> =>
  import('../coach/placement/bank.json').then(({ default: bank }) => bank as PlacementItem[]);

interface CountForms {
  one: string;
  two: string;
  /** بعد 3 إلى 10 */
  few: string;
  /** بعد 11 وأكثر */
  many: string;
}

/** العدد مع اسمه بالعربي: «نقلتين»، «5 نقلات»، «50 نقلة». */
export function countText(count: number, { one, two, few, many }: CountForms): string {
  if (count === 1) return one;
  if (count === 2) return two;
  const lastTwo = count % 100;
  return `${count} ${lastTwo >= 3 && lastTwo <= 10 ? few : many}`;
}

export function gameCountText(count: number): string {
  if (count === 0) return 'ولا مباراة';
  return countText(count, { one: 'مباراة وحدة', two: 'مباراتين', few: 'مباريات', many: 'مباراة' });
}

/** «مرة»، «مرتين»، «3 مرات». */
export const timesText = (count: number): string =>
  countText(count, { one: 'مرة', two: 'مرتين', few: 'مرات', many: 'مرة' });

/** «نقلة وحدة»، «نقلتين»، «3 نقلات». */
export const movesText = (count: number): string =>
  countText(count, { one: 'نقلة وحدة', two: 'نقلتين', few: 'نقلات', many: 'نقلة' });

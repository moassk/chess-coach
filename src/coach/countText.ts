/** العدد مع اسمه بالعربي: «مباراة وحدة»، «مباراتين»، «5 مباريات»، «50 مباراة». */
export function gameCountText(count: number): string {
  if (count === 0) return 'ولا مباراة';
  if (count === 1) return 'مباراة وحدة';
  if (count === 2) return 'مباراتين';
  const lastTwo = count % 100;
  return lastTwo >= 3 && lastTwo <= 10 ? `${count} مباريات` : `${count} مباراة`;
}

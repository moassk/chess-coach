/** العدّاد الموحّد: «3 من 8». */
export function counter(current: number, total: number): string {
  return `${current} من ${total}`;
}

/** النسبة، أو شرطة إذا ما فيه نقلات تنحسب. */
export function percent(value: number | null): string {
  return value === null ? '-' : `${value}%`;
}

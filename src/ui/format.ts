/** العدّاد الموحّد: «3 من 8». */
export function counter(current: number, total: number): string {
  return `${current} من ${total}`;
}

/** النسبة، أو شرطة إذا ما فيه نقلات تنحسب. */
export function percent(value: number | null): string {
  return value === null ? '-' : `${value}%`;
}

const DATE = new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' });
const DATE_WITH_YEAR = new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** «28 ديسمبر»، ومعه السنة إذا كانت غير سنة now. */
export function dateText(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const format = date.getFullYear() === now.getFullYear() ? DATE : DATE_WITH_YEAR;
  return format.format(date);
}

import type { Page } from '@playwright/test';

/** «العبها» إذا كان التأكيد شغالًا. */
const confirm = (page: Page) => page.getByRole('button', { name: 'العبها', exact: true }).click();
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);

/** بالضغطتين. */
export async function tapMove(page: Page, uci: string): Promise<void> {
  await square(page, uci.slice(0, 2)).click();
  await square(page, uci.slice(2, 4)).click();
  await confirm(page);
}

/** بالسحب. */
export async function dragMove(page: Page, uci: string): Promise<void> {
  const [from, to] = await Promise.all([uci.slice(0, 2), uci.slice(2, 4)].map((name) => square(page, name).boundingBox()));
  if (!from || !to) throw new Error(`لا توجد رقعة لـ${uci}`);
  const middle = ({ x, y, width, height }: typeof from) => [x + width / 2, y + height / 2] as const;
  await page.mouse.move(...middle(from));
  await page.mouse.down();
  await page.mouse.move(...middle(to), { steps: 5 });
  await page.mouse.up();
  await confirm(page);
}

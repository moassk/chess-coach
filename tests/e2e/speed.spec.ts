import type { Page } from '@playwright/test';
import { SPEED_GAME } from '../../src/engine/speed';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { WON } from '../games';
import { readDatabase } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

const LINES: PositionLines[] = Array.from({ length: SPEED_GAME.length + 1 }, () => [
  { score: { cp: 0 }, pv: ['e2e4'] },
]);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('صفحة القياس', () => {
  test.use({ storageState: savedState({ welcomed: true }, [WON]) });

  test('الأرقام كلها على الشاشة بدون تمرير، والمباريات المحفوظة كما هي', async ({ page }, info) => {
    await setOpponent(page, { replies: Array(150).fill('e7e5'), analysis: LINES });
    const errors = watchErrors(page);
    await openScreen(page, '/speed');
    await button(page, 'ابدأ القياس').click();
    await expect(page.getByText('انتهى القياس. صوّر الشاشة.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 })).toHaveText([
      `التحليل وحده، ${LINES.length} موقف`,
      'رد الخصم ثم التحليل، 20 موقف',
      'قياس القوة، 13 قوة لكل نقلة، 10 نقلات',
    ]);
    await expect(page.locator('.speed dd')).toHaveCount(13);
    await expect(page.locator('.speed dd').nth(3)).toHaveText(`0 من ${LINES.length}`);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    // الأزرار على خط البطاقات نفسه، لا على حافة الشاشة
    const card = await page.locator('.speed dl').first().boundingBox();
    const actions = await button(page, 'نسخ الأرقام').boundingBox();
    expect(actions && actions.x + actions.width).toBeCloseTo(card ? card.x + card.width : 0, 0);
    await page.screenshot({ path: `screenshots/${info.project.name}/speed-done.png` });
    expect(await readDatabase(page)).toEqual([WON]);
    expect(errors).toEqual([]);
  });

  test('الخروج من الصفحة أثناء القياس يلغي أرقامه، والفشل له رسالة', async ({ page }) => {
    // يقف في نص القياس: ما فيه جواب بعد عاشر موقف
    await setOpponent(page, { analysis: LINES.slice(0, 10) });
    await openScreen(page, '/speed');
    await button(page, 'ابدأ القياس').click();
    await expect(page.getByText(`يقيس الموقف 11 من ${LINES.length + 30}`)).toBeVisible();
    await expect(button(page, 'قِس مرة ثانية')).toBeDisabled();

    await setOpponent(page, { analysis: LINES, replies: Array(150).fill('e7e5'), analysisFailures: 1 });
    await openScreen(page, '/speed');
    await button(page, 'ابدأ القياس').click();
    await expect(page.getByText('ما اشتغل المحركان. تأكد من النت وقِس مرة ثانية.')).toBeVisible();
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    });
    await button(page, 'قِس مرة ثانية').click();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.getByText(/طلعت من الصفحة أثناء القياس/)).toBeVisible();
  });
});

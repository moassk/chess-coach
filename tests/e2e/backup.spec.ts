import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import type { GameRecord } from '../../src/data/records';
import { manyGames, UNFINISHED } from '../games';
import { readDatabase } from './database';
import { expect, savedState, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, RESUME } from './inspect';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const picker = (page: Page) => page.locator('input[type="file"]');
const byId = (a: GameRecord, b: GameRecord) => a.id.localeCompare(b.id);

const FIFTY = [...manyGames(50), UNFINISHED];
const CHOICES = {
  coachId: 'noura' as const,
  strengths: { noura: 1200 },
  settings: { coachStops: 2, confirmMove: false, coordinates: false },
  welcomed: true,
};

/** المشاركة غير متاحة في متصفحات الاختبار، فينزل الملف عاديًا. */
async function downloadBackup(page: Page): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'تنزيل').click()]);
  expect(download.suggestedFilename()).toMatch(/^chess-coach-\d{4}-\d{2}-\d{2}\.json$/);
  return readFile(await download.path(), 'utf8');
}

const choose = (page: Page, text: string) =>
  picker(page).setInputFiles({
    name: 'نسخة.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  });

test.describe('50 مباراة', () => {
  test.use({ storageState: savedState(CHOICES, FIFTY) });

  test('تنزيل، ثم مسح التقدم، ثم اختيار: يرجع كل شي نفسه بالضبط', async ({ page }, info) => {
    await openScreen(page, '/settings');
    const before = await readDatabase(page);
    expect(before).toHaveLength(51);
    const text = await downloadBackup(page);
    await expect(page.getByText('طلعت نسخة فيها 51 مباراة')).toBeVisible();

    await button(page, 'امسح التقدم وابدأ من جديد').click();
    await page.waitForTimeout(450);
    await button(page, 'متأكد؟').click();
    await expect.poll(async () => (await readDatabase(page)).length).toBe(0);

    await openScreen(page, '/settings');
    await choose(page, text);
    await expect(page.getByText('رجعت 51 مباراة')).toBeVisible();
    await page.screenshot({ path: `screenshots/${info.project.name}/backup-restored.png` });
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await expect.poll(async () => (await readDatabase(page)).length).toBe(51);
    expect((await readDatabase(page)).sort(byId)).toEqual([...before].sort(byId));

    // الاختيارات رجعت، وكل شي باقٍ بعد التحديث، ومعه المباراة الناقصة
    await openScreen(page, '/');
    await expect(page.getByRole('button', { name: RESUME.free })).toBeVisible();
    await openScreen(page, '/train');
    await expect(page.getByText('1200 يدوي')).toBeVisible();
    await openScreen(page, '/settings');
    await expect(page.getByRole('combobox', { name: 'توقفات المدرب' })).toHaveValue('2');
  });
});

test.describe('جهاز فيه مباريات', () => {
  const [first, second, third] = manyGames(3) as [GameRecord, GameRecord, GameRecord];
  test.use({ storageState: savedState({ welcomed: true }, [second, third]) });

  test('يضيف الناقص ولا يحذف الموجود، ونفس الملف مرتين لا يكرر', async ({ page }) => {
    await openScreen(page, '/settings');
    const saved = JSON.parse(await downloadBackup(page));
    const file = JSON.stringify({ ...saved, games: [first, second] });
    await choose(page, file);
    await expect(
      page.getByText('رجعت مباراة وحدة، ومباراة وحدة موجودة من قبل'),
    ).toBeVisible();
    await expect.poll(async () => (await readDatabase(page)).length).toBe(3);
    await choose(page, file);
    await expect(page.getByText('رجعت ولا مباراة، ومباراتين موجودة من قبل')).toBeVisible();
    expect(await readDatabase(page)).toHaveLength(3);
  });

  test('ملف تالف: رسالة واضحة، ولا يتغير شي، والملف السليم بعده يعمل', async ({ page }, info) => {
    await openScreen(page, '/settings');
    const good = await downloadBackup(page);
    const before = await readDatabase(page);
    const message = page.getByText('الملف تالف أو مو من هذا التطبيق. ما تغيّر شي عندك.');
    for (const bad of [good.slice(0, -30), 'صورة مو ملف', good.replace('e2e4', 'e2e5')]) {
      await choose(page, bad);
      await expect(message).toBeVisible();
      expect(await readDatabase(page)).toEqual(before);
    }
    await page.screenshot({ path: `screenshots/${info.project.name}/backup-damaged.png` });
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    const newer = good.replace(/"version":\d+/, '"version":999');
    expect(newer).not.toBe(good);
    await choose(page, newer);
    await expect(page.getByText('الملف من نسخة أحدث. حدّث التطبيق ثم جرّب.')).toBeVisible();
    await choose(page, good);
    await expect(page.getByText('رجعت ولا مباراة، ومباراتين موجودة من قبل')).toBeVisible();
  });
});

test('على الجوال: ورقة المشاركة بالملف كاملًا، وإلغاؤها لا يقول تم', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as { shared: string[]; cancel: boolean };
    state.shared = [];
    state.cancel = true;
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      query.includes('coarse') ? { ...original(query), matches: true } : original(query);
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'share', {
      value: async ({ files }: { files: File[] }) => {
        if (state.cancel) throw new DOMException('ألغاها', 'AbortError');
        state.shared.push(`${files[0]?.name}|${await files[0]?.text()}`);
      },
    });
  });
  await openScreen(page, '/settings');
  await button(page, 'تنزيل').click();
  await expect(page.getByText('ملف تحفظه عندك وترجّعه متى تبي')).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { cancel: boolean }).cancel = false;
  });
  await button(page, 'تنزيل').click();
  await expect(page.getByText('طلعت نسخة فيها ولا مباراة')).toBeVisible();
  const [shared] = await page.evaluate(() => (window as unknown as { shared: string[] }).shared);
  expect(shared).toMatch(/^chess-coach-[\d-]+\.json\|\{"app":"chess-coach","version":5,/);
});

test('زر «اختيار» يفتح منتقي الملفات', async ({ page }) => {
  await openScreen(page, '/settings');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    button(page, 'اختيار').click(),
  ]);
  expect(chooser.isMultiple()).toBe(false);
});

import type { Page } from '@playwright/test';
import type { GameRecord } from '../../src/data/records';
import { readDatabase } from './database';
import { longGame } from '../games';
import { expect, maiaRequests, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, watchErrors } from './inspect';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);
const board = (page: Page) => page.locator('.board');
const fenOf = async (page: Page) => (await board(page).getAttribute('data-fen'))?.split(' ')[0];
const home = (page: Page) => page.getByRole('heading', { name: 'نقاطك' });
const myTurn = (page: Page) => expect(page.getByText('دورك')).toBeVisible();

async function tapMove(page: Page, uci: string) {
  await square(page, uci.slice(0, 2)).click();
  await square(page, uci.slice(2, 4)).click();
}

const QUICK = {
  settings: { coachStops: 4, confirmMove: false, coordinates: true },
  welcomed: true,
};
const GAME: GameRecord = {
  id: 'game-1',
  startedAt: '2026-12-27T10:00:00.000Z',
  savedAt: '2026-12-27T10:05:00.000Z',
  mode: 'free',
  coachId: 'noura',
  strength: 1100,
  playerColor: 'b',
  moves: ['e2e4', 'c7c5', 'g1f3'],
  outcome: null,
};

test.describe('أول تشغيل', () => {
  test.use({ storageState: savedState(null) });

  test('أول دخول تظهر مرة وحدة، والاختبار ينتظر الخطوة 7', async ({ page }) => {
    await openScreen(page, '/');
    await expect(page.getByRole('heading', { name: /العب شطرنج/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /اعرف مستواي/ })).toBeDisabled();
    // إغلاقها بدون اختيار لا يُحسب دخولًا
    await page.reload();
    await page.getByRole('button', { name: /العب حر الآن/ }).click();
    await expect(board(page)).toBeVisible();

    await button(page, 'خروج').click();
    await expect(home(page)).toBeVisible();
    for (const path of ['/', '/welcome']) {
      await openScreen(page, path);
      await expect(home(page)).toBeVisible();
    }
  });
});

test.describe('أول مرة من رابط مباشر', () => {
  test.use({ storageState: savedState(null) });

  test('بعد أول نقلة ما تظهر أول دخول، وقبلها تظهر', async ({ page }) => {
    await openScreen(page, '/play/free');
    await button(page, 'خروج').click();
    await expect(page.getByRole('heading', { name: /العب شطرنج/ })).toBeVisible();

    await openScreen(page, '/play/free');
    await tapMove(page, 'e2e4');
    await button(page, 'العبها').click();
    await expect.poll(async () => (await readDatabase(page)).length).toBe(1);
    for (const path of ['/', '/welcome']) {
      await openScreen(page, path);
      await expect(home(page)).toBeVisible();
      await expect(page.getByRole('button', { name: /^كمّل مباراتك/ })).toBeVisible();
    }
  });
});

test.describe('المباراة', () => {
  test.use({ storageState: savedState(QUICK) });

  test('تنحفظ بعد كل نقلة، وتحديث الصفحة يرجع لنفس الموقف', async ({ page }, info) => {
    const errors = watchErrors(page);
    await setOpponent(page, { replies: ['e7e5'] });
    await openScreen(page, '/play/free');
    expect(await readDatabase(page)).toEqual([]);
    await tapMove(page, 'e2e4');
    // قبل رد الخصم: نقلة اللاعب مكتوبة
    await expect.poll(async () => (await readDatabase(page))[0]?.moves).toEqual(['e2e4']);
    await myTurn(page);
    await expect.poll(async () => (await readDatabase(page))[0]?.moves).toEqual(['e2e4', 'e7e5']);
    const [record] = await readDatabase(page);
    expect(record).toMatchObject({
      mode: 'free',
      coachId: 'abu-saleh',
      strength: 700,
      playerColor: 'w',
      outcome: null,
    });
    expect(record?.id).toMatch(/^[0-9a-f-]{32,36}$/);

    const fen = await fenOf(page);
    await page.reload();
    await myTurn(page);
    expect(await fenOf(page)).toBe(fen);
    // آخر نقلة معلّمة، والمعرّف نفسه بعد الإكمال
    await expect(square(page, 'e5')).toHaveClass(/square--last/);
    await tapMove(page, 'g1f3');
    await expect.poll(async () => (await readDatabase(page))[0]?.moves.length).toBe(3);
    const after = await readDatabase(page);
    expect(after).toHaveLength(1);
    expect(after[0]?.id).toBe(record?.id);
    expect(after[0]?.startedAt).toBe(record?.startedAt);

    // الخروج بدون سؤال، لأنها محفوظة
    await button(page, 'خروج').click();
    const resume = page.getByRole('button', { name: /^كمّل مباراتك/ });
    await expect(resume).toContainText('ضد أبو صالح، نقلتين');
    await expect(resume).toHaveClass(/choice--primary/);
    await page.screenshot({ path: `screenshots/${info.project.name}/save-resume.png` });
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    expect(errors).toEqual([]);
  });

  test('إغلاق في نفس لحظة النقلة: ما تضيع', async ({ page }) => {
    await openScreen(page, '/play/free');
    await square(page, 'e2').click();
    // النقلة والتحديث في أمر واحد داخل الصفحة، بدون أي انتظار بينهما
    await Promise.all([
      page.waitForEvent('load'),
      square(page, 'e4').evaluate((element) => {
        (element as HTMLElement).click();
        window.location.reload();
      }),
    ]);
    await expect(board(page)).toBeVisible();
    expect(await fenOf(page)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  });

  test('النهاية تنحفظ بسببها، والجديدة بالأسود حتى بعد التحديث', async ({ page }) => {
    await setOpponent(page, { replies: ['e7e5', 'd8h4'] });
    await openScreen(page, '/play/free');
    await tapMove(page, 'f2f3');
    await myTurn(page);
    await tapMove(page, 'g2g4');
    await expect(page.getByText('خسرت بكش مات')).toBeVisible();
    await expect
      .poll(async () => (await readDatabase(page))[0]?.outcome)
      .toEqual({ winner: 'b', reason: 'checkmate' });

    // ردود الخصم الوهمي تبدأ من جديد مع كل صفحة
    await setOpponent(page, { replies: ['d2d4'] });
    await openScreen(page, '/');
    await expect(page.getByRole('button', { name: /^لعب حر/ })).toBeVisible();
    await page.getByRole('button', { name: /^لعب حر/ }).click();
    await expect(page.locator('.square-file').first()).toHaveText('h');
    // مباراتان منفصلتان بعد أول نقلة
    await expect.poll(async () => (await readDatabase(page)).length).toBe(2);
  });
});

test.describe('مباراة ناقصة محفوظة', () => {
  test.use({ storageState: savedState({ ...QUICK, coachId: 'abu-saleh' }, [GAME]) });

  test('ترجع بمدربها وقوتها ولونها، لا بالاختيارات الحالية', async ({ page }) => {
    await openScreen(page, '/');
    await expect(page.getByRole('button', { name: /^كمّل مباراتك/ })).toContainText('ضد نورة');
    await page.getByRole('button', { name: /^كمّل مباراتك/ }).click();
    await expect(page.locator('.opponent')).toContainText('نورة');
    await expect(page.locator('.opponent')).toContainText('1100');
    await expect(page.locator('.square-file').first()).toHaveText('h');
    expect(await fenOf(page)).toBe('rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R');
    await myTurn(page);
  });

  test('إذا كان الدور للخصم وقت الإغلاق، يكمل تفكيره', async ({ page }) => {
    await setOpponent(page, { replies: ['d2d4'] });
    await openScreen(page, '/play/free');
    await tapMove(page, 'd7d6');
    await page.reload();
    await myTurn(page);
    expect(await fenOf(page)).toBe('rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R');
  });

  test('امسح التقدم يمسح القاعدة ويرجع لأول دخول', async ({ page }) => {
    await openScreen(page, '/settings');
    await button(page, 'امسح التقدم وابدأ من جديد').click();
    await page.waitForTimeout(450);
    expect(await readDatabase(page)).toHaveLength(1);
    await button(page, 'متأكد؟').click();
    await expect(page.getByRole('heading', { name: /العب شطرنج/ })).toBeVisible();
    await expect.poll(async () => (await readDatabase(page)).length).toBe(0);
    await openScreen(page, '/');
    await expect(page.getByRole('heading', { name: /العب شطرنج/ })).toBeVisible();
  });
});

test('الاختيارات تبقى بعد التحديث: المدرب والقوة والإعدادات', async ({ page }) => {
  await openScreen(page, '/coaches');
  await button(page, 'اخترها').click();
  await page.getByRole('slider').nth(1).fill('1200');
  await openScreen(page, '/settings');
  await page.getByRole('switch', { name: 'الأرقام والحروف' }).click();
  await page.getByRole('combobox', { name: 'توقفات المدرب' }).selectOption('مرتين');
  await openScreen(page, '/settings');
  await expect(page.getByRole('switch', { name: 'الأرقام والحروف' })).not.toBeChecked();
  await expect(page.getByRole('combobox', { name: 'توقفات المدرب' })).toHaveValue('2');
  await openScreen(page, '/');
  await expect(page.getByText('نورة')).toBeVisible();
  await expect(page.getByText('1200 يدوي')).toBeVisible();
});

test('الإعدادات: «الحفظ» على هذا الجهاز فقط', async ({ page }) => {
  await openScreen(page, '/settings');
  await expect(page.getByText('على هذا الجهاز فقط')).toBeVisible();
  await expect(page.getByText(/^محفوظ$|المزامنة/)).toHaveCount(0);
});

test.describe('القوة المعروضة', () => {
  // مباراة بقوة 1000، محفوظة قبل دالة القوة
  test.use({ storageState: savedState(QUICK, [longGame(5)]) });

  test('Maia يأخذ التقييم المحسوب، والشاشة والمحفوظ بالقوة المعروضة', async ({ page }) => {
    await setOpponent(page, { replies: ['f6e5'] });
    await openScreen(page, '/play/free');
    await expect(page.locator('.opponent')).toContainText('1000');
    await tapMove(page, 'b2b4');
    await myTurn(page);
    const inputs = (await maiaRequests(page)).flatMap((request) =>
      request.type === 'evaluate' ? [request.input] : [],
    );
    expect(inputs).toHaveLength(1);
    // 1000 تصير 945، ونقاط اللاعب 700 تصير 672
    expect(inputs[0]).toMatchObject({ eloSelf: 945, eloOppo: 672 });

    await expect(page.locator('.opponent')).toContainText('1000');
    await expect(page.locator('main')).not.toContainText(/945|672|Lichess/);
    await expect.poll(async () => (await readDatabase(page))[0]?.moves.length).toBe(12);
    expect((await readDatabase(page))[0]?.strength).toBe(1000);
  });
});

test('طلب التخزين الدائم مع أول نقلة', async ({ page }) => {
  await page.addInitScript(() => {
    const counter = window as unknown as { asked: number };
    counter.asked = 0;
    // على النوع لا على navigator.storage نفسه: WebKit يعيد إنشاء الكائن بعد تنظيف الذاكرة ويضيع ما عُلّق عليه
    Object.defineProperty(StorageManager.prototype, 'persist', {
      value: async () => {
        counter.asked += 1;
        return true;
      },
    });
  });
  const asked = () => page.evaluate(() => (window as unknown as { asked: number }).asked);
  await openScreen(page, '/play/free');
  expect(await asked()).toBe(0);
  await tapMove(page, 'e2e4');
  await button(page, 'العبها').click();
  await expect.poll(asked).toBe(1);
});

/** يعطّل الكتابة في القاعدة إلى أن يُستدعى window.repairDisk. */
async function breakDisk(page: Page) {
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('القرص ممتلئ', 'QuotaExceededError');
    };
    Object.assign(window, { repairDisk: () => (IDBObjectStore.prototype.put = original) });
  });
}
const repairDisk = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { repairDisk: () => void }).repairDisk();
  });

test.describe('فشل الحفظ', () => {
  test.use({ storageState: savedState(QUICK) });

  test('رسالة تحت الرقعة، والخروج يسأل، وتختفي لما يرجع الحفظ', async ({ page }, info) => {
    await breakDisk(page);
    await setOpponent(page, { replies: ['e7e5'] });
    await openScreen(page, '/play/free');
    await tapMove(page, 'e2e4');
    await myTurn(page);
    const warning = page.getByText('ما قدرنا نحفظ على جهازك');
    await expect(warning).toBeVisible();
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/save-failed.png` });

    await button(page, 'خروج').click();
    await expect(button(page, 'متأكد؟')).toBeVisible();
    // المحاولة التلقائية كل 5 ثوان
    await repairDisk(page);
    await expect(warning).toHaveCount(0, { timeout: 8000 });
    expect((await readDatabase(page))[0]?.moves).toEqual(['e2e4', 'e7e5']);
  });

  test('قاعدة لا تفتح أبدًا: التطبيق يعمل والرسالة في الرئيسية والإعدادات', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { value: undefined });
    });
    await openScreen(page, '/');
    await expect(page.getByRole('heading', { name: /العب شطرنج/ })).toBeVisible();
    await page.getByRole('button', { name: /العب حر الآن/ }).click();
    await button(page, 'خروج').click();
    await expect(page.getByText('ما قدرنا نحفظ على جهازك')).toBeVisible();
    await button(page, 'الإعدادات').click();
    await expect(page.getByText('ما يعمل الآن')).toBeVisible();
  });
});

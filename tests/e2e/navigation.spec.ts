import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { openScreen } from './inspect';
import { screenPath } from './urls';

const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).click();
/** ينتظر الرابط، لأن الرجوع (history.back) في WebKit يصير بعد لحظة. */
const expectPath = (page: Page, path: string) =>
  expect.poll(() => screenPath(page.url())).toBe(path);

test('أول دخول يفتح اللعب الحر، والاختبار ينتظر الخطوة 7', async ({ page }) => {
  await openScreen(page, '/welcome');
  await press(page, /العب حر الآن/);
  await expectPath(page, '/play/free');
  await page.goBack();
  await expect(page.getByRole('button', { name: /اعرف مستواي/ })).toBeDisabled();
});

test('كل شاشة لعب لها عنوانها، و«خروج» يرجع للرئيسية', async ({ page }) => {
  for (const [path, title] of [
    ['/play/training', 'تدريب: حماية القطع'],
    ['/play/free', 'لعب حر'],
    ['/play/rated', 'مصنفة'],
    ['/test', 'اختبار المستوى'],
  ] as const) {
    await openScreen(page, path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await press(page, 'خروج');
    await expectPath(page, '/');
    // نشوف الرئيسية فعلًا قبل الرابط التالي: WebKit يتعثّر أحيانًا إذا انفتح رابط في نفس اللحظة
    await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
  }
});

test('الرئيسية: الحر هو الأساسي والتدريب والمصنفة معطّلان، والمدربين والإعدادات', async ({
  page,
}) => {
  await openScreen(page, '/');
  const free = page.getByRole('button', { name: /^لعب حر/ });
  await expect(free).toHaveClass(/choice--primary/);
  await expect(page.locator('.choice--primary')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^تدريب/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /^مصنفة/ })).toBeDisabled();
  await free.click();
  await expectPath(page, '/play/free');
  await press(page, 'خروج');
  await press(page, 'غيّر');
  await expectPath(page, '/coaches');
  await press(page, 'رجوع');
  await press(page, 'الإعدادات');
  await expectPath(page, '/settings');
  await press(page, 'رجوع');
  await expectPath(page, '/');
});

test('التدريب: «ليش؟» و«وش أسوي؟»، والإعدادات ترجع لنفس الحالة', async ({ page }) => {
  await openScreen(page, '/play/training');
  await expect(page.getByText('لعبت البيدق لسبب. وش أهدد الحين؟')).toBeVisible();
  await expect(page.locator('.square--focus')).toHaveCount(0);

  await press(page, 'ليش؟');
  await expect(page.getByText('وين تحطه عشان يكون آمن؟')).toBeVisible();
  await expect(page.locator('.square--focus')).toHaveAttribute('data-square', 'c4');

  await press(page, 'وش أسوي؟');
  await expect(page.getByText('أي قطعة نايمة؟', { exact: true })).toBeVisible();
  await press(page, 'الإعدادات');
  await press(page, 'رجوع');
  await expect(page.getByText('أي قطعة نايمة؟', { exact: true })).toBeVisible();
});

test('المصنفة لها جملتها الخاصة', async ({ page }) => {
  await openScreen(page, '/play/rated');
  await expect(
    page.getByText('المدرب ساكت، والنتيجة تغيّر نقاطك.'),
  ).toBeVisible();
});

test('نهاية المباراة تفتح التحليل ولعبة جديدة', async ({ page }) => {
  await openScreen(page, '/result');
  await press(page, 'لعبة جديدة');
  await expectPath(page, '/play/free');
  await page.goBack();
  await press(page, 'حلّل المباراة');
  await expectPath(page, '/review');
  await press(page, 'خروج');
  await expectPath(page, '/');
});

test('نسخ المباراة يشتغل حتى بدون Clipboard API، مثل http من الواي فاي', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    document.addEventListener('copy', () => {
      document.title = (document.activeElement as HTMLTextAreaElement).value;
    });
  });
  await openScreen(page, '/result');
  await press(page, 'نسخ المباراة');
  await expect(page.getByRole('button', { name: 'تم النسخ' })).toBeVisible();
  expect(await page.title()).toContain('39. Re8# 1-0');
  await expect(page.getByRole('button', { name: 'نسخ المباراة' })).toBeVisible();
});

test('شريط القوة: يدوي، ثم تلقائي، ونفس الرقم في كل الشاشات', async ({ page }) => {
  await openScreen(page, '/');
  const slider = page.getByRole('slider', { name: 'قوته' });
  await slider.fill('900');
  await expect(page.getByText('900 يدوي')).toBeVisible();

  await press(page, /^لعب حر/);
  await expect(page.locator('.opponent')).toContainText('900');
  await press(page, 'خروج');
  await press(page, 'غيّر');
  await expect(page.getByText('900 يدوي')).toBeVisible();
  await expect(page.getByText('700 تلقائي')).toBeVisible();

  await page.getByRole('slider').first().fill('700');
  await expect(page.getByText('700 تلقائي')).toHaveCount(2);
});

test('اختيار نورة يظهر في الرئيسية واللعب الحر', async ({ page }) => {
  await openScreen(page, '/coaches');
  await press(page, 'اخترها');
  await expect(page.getByText('مدربتك الحين')).toBeVisible();
  await expect(page.getByRole('button', { name: 'اختره', exact: true })).toBeVisible();
  await press(page, 'رجوع');
  await expect(page.getByRole('slider', { name: 'قوتها' })).toBeVisible();
  await press(page, /^لعب حر/);
  await expect(page.locator('.opponent')).toContainText('نورة');
});

test('الإعدادات: المفاتيح وعدد التوقفات، والأرقام والحروف تختفي من الرقعة', async ({ page }) => {
  await openScreen(page, '/');
  await press(page, 'الإعدادات');
  const coordinates = page.getByRole('switch', { name: 'الأرقام والحروف' });
  await expect(coordinates).toBeChecked();
  await coordinates.click();
  await expect(coordinates).not.toBeChecked();
  const confirm = page.getByRole('switch', { name: 'أكّد النقلة قبل اللعب' });
  await confirm.click();
  await expect(confirm).not.toBeChecked();
  await page.getByRole('combobox', { name: 'توقفات المدرب' }).selectOption('مرتين');

  await press(page, 'رجوع');
  await press(page, /^لعب حر/);
  await expect(page.locator('.square-rank, .square-file')).toHaveCount(0);
  await expect(page.locator('.square')).toHaveCount(64);
});

test('التحليل: التبديل بين «أهم 5 لحظات» و«كل النقلات» يحفظ مكانك', async ({ page }) => {
  await openScreen(page, '/review');
  await expect(page.getByRole('heading', { name: 'فرصة ضائعة' })).toBeVisible();
  await expect(page.locator('.arrow')).toHaveCount(2);

  await press(page, 'كل النقلات 39');
  await expect(page).toHaveURL(/view=all&move=20/);
  await press(page, 'التالي');
  await press(page, 'التالي');
  await expect(page).toHaveURL(/move=22/);
  await expect(page.getByText('الحصان إلى f5')).toBeVisible();
  // النقلة 22 ما لها شرح مكتوب، فما نعرض شرحًا
  await expect(page.locator('.verdict p')).toHaveText('');

  await press(page, 'أهم 5 لحظات');
  await expect(page).toHaveURL(/view=key&move=21/);
});

test('أول نقلة وآخر نقلة: السابق والتالي يتوقفون', async ({ page }) => {
  await openScreen(page, '/review?view=all&move=1');
  await expect(page.getByRole('button', { name: 'السابق' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'التالي' })).toBeEnabled();
  await openScreen(page, '/review?view=all&move=39');
  await expect(page.getByRole('button', { name: 'التالي' })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'أفضل نقلة' })).toBeVisible();
  // النقلة الملعوبة هي الأفضل، فالسهم واحد
  await expect(page.locator('.arrow')).toHaveCount(1);
});

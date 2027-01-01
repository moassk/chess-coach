import { expect, type Page } from '@playwright/test';
import type { PlayMode } from '../../src/data/records';
import { SITE } from './urls';

/** نصوص أصغر من 14 مسموحة: أرقام الرقعة، ورموز التصنيف، وأرقام الخطوات كما في الصورة. */
const SMALL_TEXT_ALLOWED = '.square-rank, .square-file, .badge, .step-number';
/** أزرار أقصر من 44 مسموحة: صفوف قائمة النقلات على الكمبيوتر، 30 كما في الصورتين 18 و19. للماوس فقط. */
const SHORT_BUTTONS_ALLOWED = '.review-table button, .moves-table button';

export interface LayoutProblems {
  horizontalScroll: string[];
  clippedText: string[];
  shortButtons: string[];
  smallText: string[];
  textOverBoard: string[];
}

/** يفحص الصفحة المعروضة ويرجّع كل مشكلة بنصها، عشان الفشل يكون مفهوم. */
export function inspectLayout(page: Page): Promise<LayoutProblems> {
  return page.evaluate(([smallTextAllowed, shortButtonsAllowed]) => {
    const problems: LayoutProblems = {
      horizontalScroll: [],
      clippedText: [],
      shortButtons: [],
      smallText: [],
      textOverBoard: [],
    };
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) {
      problems.horizontalScroll.push(`${root.scrollWidth} > ${root.clientWidth}`);
    }

    for (const control of document.querySelectorAll('button, select, input, a')) {
      const { height, width } = control.getBoundingClientRect();
      if (width > 0 && height < 43.9 && !(innerWidth >= 1000 && control.matches(shortButtonsAllowed))) {
        problems.shortButtons.push(`${control.textContent || control.id}: ${height}`);
      }
    }

    const TOLERANCE = 1;
    const outside = (inner: DOMRect, outer: DOMRect) =>
      inner.left < outer.left - TOLERANCE ||
      inner.right > outer.right + TOLERANCE ||
      inner.top < outer.top - TOLERANCE ||
      inner.bottom > outer.bottom + TOLERANCE;

    const board = document.querySelector('.board')?.getBoundingClientRect();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      const text = node.textContent?.trim();
      if (!parent || !text || parent.closest('script, style, option')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 || getComputedStyle(parent).clipPath !== 'none') continue;

      // داخل شريط يتمرر أفقيًا، المهم هو الجزء الظاهر من النص فقط
      let scrollsSideways = false;
      let left = rect.left;
      let right = rect.right;
      for (let box: Element | null = parent; box; box = box.parentElement) {
        const style = getComputedStyle(box);
        const frame = box.getBoundingClientRect();
        if (['auto', 'scroll'].includes(style.overflowX) && box.scrollWidth > box.clientWidth) {
          scrollsSideways = true;
          left = Math.max(left, frame.left);
          right = Math.min(right, frame.right);
        }
        const cuts = style.overflowX === 'hidden' || style.overflowY === 'hidden';
        const scrollsDown = ['auto', 'scroll'].includes(style.overflowY);
        if ((box.matches('button') || (cuts && !scrollsDown)) && outside(rect, frame)) {
          problems.clippedText.push(`${text} خارج ${box.className || box.tagName}`);
        }
      }
      if (!scrollsSideways && (rect.left < -TOLERANCE || rect.right > innerWidth + TOLERANCE)) {
        problems.clippedText.push(`${text} خارج الشاشة`);
      }
      const size = parseFloat(getComputedStyle(parent).fontSize);
      if (size < 14 && !parent.closest(smallTextAllowed)) {
        problems.smallText.push(`${text}: ${size}`);
      }
      if (
        board &&
        !parent.closest('.board') &&
        left < right &&
        left < board.right - TOLERANCE &&
        right > board.left + TOLERANCE &&
        rect.top < board.bottom - TOLERANCE &&
        rect.bottom > board.top + TOLERANCE
      ) {
        problems.textOverBoard.push(text);
      }
    }
    return problems;
  }, [SMALL_TEXT_ALLOWED, SHORT_BUTTONS_ALLOWED] as const);
}

export const NO_PROBLEMS: LayoutProblems = {
  horizontalScroll: [],
  clippedText: [],
  shortButtons: [],
  smallText: [],
  textOverBoard: [],
};

/** يجمع كل خطأ أو طلب يطلع من الجهاز. يُستدعى قبل فتح الصفحة. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('requestfailed', (request) =>
    errors.push(`فشل الطلب: ${request.url()} (${request.failure()?.errorText})`),
  );
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') {
      errors.push(`طلب من الإنترنت: ${url.href}`);
    }
  });
  return errors;
}

/** كل خط طلبته الشاشة وصل. المتصفح يطلبه بعد أول رسم، فننتظر إطارين قبل أن نسأل. */
export async function fontsReady(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    await document.fonts.ready;
  });
}

/** تحديث الصفحة، وخطها كامل قبله وبعده. بدونه يلغي المتصفح تحميله، ويحسبه watchErrors طلبًا فاشلًا. */
export async function reloadScreen(page: Page): Promise<void> {
  await fontsReady(page);
  await page.reload();
  await page.locator('main').waitFor();
  await fontsReady(page);
}

/** يفتح شاشة بمسارها («/result») على نسخة البناء، أو على موقع ثاني. */
export async function openScreen(page: Page, path: string, site = SITE): Promise<void> {
  // خط الشاشة السابقة: تركها قبل أن يكتمل يلغي تحميله
  await fontsReady(page);
  await page.goto(`${site}${path}`);
  await page.locator('main').waitFor();
  await fontsReady(page);
}

/** كم تزيد الصفحة عن الشاشة، أو ما داخل .fit عنها: تتمرر وحدها على الجوال. صفر أو أقل: بلا تمرير. */
export const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const fit = document.querySelector('.fit');
    const inside = fit ? fit.scrollHeight - fit.clientHeight : 0;
    return Math.max(document.documentElement.scrollHeight - innerHeight, inside);
  });

/** مفتاح «المدرب ساكت» في /train. */
export const quietSwitch = (page: Page) => page.getByRole('switch', { name: 'المدرب ساكت' });

/** نص زر الإكمال لكل وضع، في الرئيسية وفي شاشة الخانة. «كمّل التدريب» ليس الهادي. */
export const RESUME: Record<PlayMode, RegExp> = {
  training: /^كمّل التدريب(?! الهادي)/,
  free: /^كمّل التدريب الهادي/,
  rated: /^كمّل مصنفتك/,
};

/** من الرئيسية إلى مباراة جديدة، بالأزرار التي يضغطها اللاعب. */
export async function startGame(page: Page, mode: PlayMode): Promise<void> {
  if (mode === 'rated') {
    await page.getByRole('button', { name: /^مصنّف/ }).click();
    await page.getByRole('button', { name: /^ابدأ المصنفة/ }).click();
    return;
  }
  await page.getByRole('button', { name: /^تدريب/ }).click();
  await setQuiet(page, mode === 'free');
  await page.getByRole('button', { name: /^مباراة تدريب/ }).click();
}

export async function setQuiet(page: Page, on: boolean): Promise<void> {
  const quiet = quietSwitch(page);
  await expect(quiet).toBeVisible();
  if ((await quiet.getAttribute('aria-checked')) !== String(on)) await quiet.click();
  await expect(quiet).toBeChecked({ checked: on });
}

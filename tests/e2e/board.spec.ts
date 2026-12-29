import bank from '../../src/coach/placement/bank.json' with { type: 'json' };
import { placement } from '../placement';
import { expect, savedState, test } from './fixtures';
import { openScreen } from './inspect';
import { DEV_SITE, SITE } from './urls';

const WITH_BOARD = [
  ['/play/free', SITE],
  ['/play/training', SITE],
  ['/dev/review', DEV_SITE],
  ['/test', SITE],
] as const;

/** أول موقف في الاختبار دوره للأبيض، فالرقعة غير مقلوبة. */
const white = bank.find(({ fen }) => fen.split(' ')[1] === 'w');
test.use({
  storageState: savedState({ welcomed: true }, [], [], {
    placements: [placement({ items: [white?.id ?? ''], answers: [] })],
  }),
});

for (const [path, site] of WITH_BOARD) {
  test(`الرقعة في ${path}: ltr، وa1 أسفل اليسار وداكن`, async ({ page }) => {
    await openScreen(page, path, site);
    const board = page.locator('.board');
    await expect(board).toHaveCSS('direction', 'ltr');

    const frame = await board.boundingBox();
    const a1 = await board.locator('[data-square="a1"]').boundingBox();
    const h1 = await board.locator('[data-square="h1"]').boundingBox();
    if (!frame || !a1 || !h1) throw new Error('الرقعة غير ظاهرة');
    expect(frame.width).toBeCloseTo(frame.height, 0);
    expect(a1.x).toBeCloseTo(frame.x, 0);
    expect(a1.y + a1.height).toBeCloseTo(frame.y + frame.height, 0);
    expect(h1.x + h1.width).toBeCloseTo(frame.x + frame.width, 0);

    const colors = await board.evaluate((element) => {
      const read = (name: string) =>
        getComputedStyle(element.querySelector(`[data-square="${name}"]`) as Element)
          .backgroundColor;
      const token = (name: string) => {
        const probe = document.createElement('i');
        probe.style.color = `var(${name})`;
        element.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      };
      return {
        a1: read('a1'),
        h1: read('h1'),
        dark: token('--board-dark'),
        light: token('--board-light'),
      };
    });
    expect(colors.a1).toBe(colors.dark);
    expect(colors.h1).toBe(colors.light);
  });
}

test('الضغط المزدوج على الرقعة ما يكبّر الصفحة', async ({ page }) => {
  // رقعة للعرض فقط، ورقعة اللعب: السحب عليها لا يمرر أيضًا
  await openScreen(page, '/dev/review', DEV_SITE);
  await expect(page.locator('.board')).toHaveCSS('touch-action', 'manipulation');
  await openScreen(page, '/play/training');
  await expect(page.locator('.board')).toHaveCSS('touch-action', 'none');
});

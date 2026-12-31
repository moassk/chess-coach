import type { Page } from '@playwright/test';
import type { GameRecord, PlayMode } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { analysesOf, longGame, manyGames, UNFINISHED, USER_B, WON } from '../games';
import { playMove, THREAT_MOVES, trainingGame } from '../training';
import { readDatabase, readStore } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import {
  inspectLayout,
  NO_PROBLEMS,
  openScreen,
  overflow,
  quietSwitch,
  reloadScreen,
  RESUME,
  setQuiet,
  watchErrors,
} from './inspect';
import { screenPath } from './urls';

/** خانات الرئيسية الثلاث وشاشاتها، و«المدرب ساكت». */
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const fenOf = (page: Page) => page.locator('.board').getAttribute('data-fen');
const fenAfter = ({ moves }: GameRecord) => new Game(moves).position.fen;
const expectPath = (page: Page, path: string) => expect.poll(() => screenPath(page.url())).toBe(path);
const fine = async (page: Page) => {
  expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
};

/** ناقصة في كل وضع. الهادي آخر ما لُعب. */
const TALKING = { ...trainingGame(THREAT_MOVES), savedAt: '2026-12-02T09:00:00.000Z' };
const QUIET: GameRecord = { ...longGame(5), coachId: 'noura', savedAt: '2026-12-03T09:00:00.000Z' };
const RATED: GameRecord = { ...UNFINISHED, id: 'open-rated', mode: 'rated', coachId: 'noura', strength: 1100 };
const OPEN: Record<PlayMode, GameRecord> = { training: TALKING, free: QUIET, rated: RATED };

test('الرئيسية: ثلاث خانات بترتيبها، وفوقها النقاط والمهارات، ولا شيء مما انتقل', async ({ page }) => {
  await openScreen(page, '/');
  await expect(page.locator('.home-slots button')).toHaveText([/^تدريب/, /^ألغاز/, /^مصنّف/]);
  await expect(button(page, /^تدريب/)).toHaveClass(/choice--primary/);
  for (const name of ['مبارياتي', 'الإعدادات']) await expect(button(page, name)).toBeVisible();
  await expect(page.locator('.home-points')).toBeVisible();
  await expect(page.locator('.skill')).toHaveCount(3);
  for (const moved of ['غيّر', 'اعرف مستواي', 'درّبني على غلطاتي']) await expect(button(page, moved)).toHaveCount(0);
  await expect(page.getByRole('slider')).toHaveCount(0);
  await fine(page);
});

test('كل خانة تفتح شاشتها، و«خروج» يرجع', async ({ page }) => {
  await openScreen(page, '/');
  for (const [name, path, title] of [
    [/^تدريب/, '/train', 'تدريب'],
    [/^ألغاز/, '/puzzles', 'ألغاز'],
    [/^مصنّف/, '/rated', 'مصنّف'],
  ] as const) {
    await button(page, name).click();
    await expectPath(page, path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await fine(page);
    await button(page, 'خروج').click();
    await expectPath(page, '/');
  }
  // الافتتاحيات من «تدريب»، وترجع له
  await button(page, /^تدريب/).click();
  await button(page, /^تعلّم الافتتاحيات/).click();
  await expectPath(page, '/openings');
  await button(page, 'خروج').click();
  await expectPath(page, '/train');
});

for (const mode of ['training', 'free', 'rated'] as const) {
  test.describe(`ناقصة: ${mode}`, () => {
    const game = OPEN[mode];
    test.use({ storageState: savedState({ welcomed: true }, [game]) });
    test('«كمّل…» على زر خانتها يفتحها مباشرة، واسم الخانة جنبه يفتح شاشتها', async ({ page }) => {
      await setOpponent(page, {});
      await openScreen(page, '/');
      const slot = mode === 'rated' ? /^مصنّف/ : /^تدريب/;
      await expect(page.locator('.home-slot')).toHaveCount(1);
      await expect(page.locator('.choice--primary')).toHaveCount(1);
      await fine(page);
      await button(page, slot).click();
      await expectPath(page, mode === 'rated' ? '/rated' : '/train');
      await expect(button(page, RESUME[mode])).toBeVisible();
      await button(page, 'خروج').click();
      await button(page, RESUME[mode]).click();
      await expectPath(page, `/play/${mode}`);
      await expect.poll(() => fenOf(page)).toBe(fenAfter(game));
      expect(await readDatabase(page)).toEqual([game]);
    });
  });
}

test.describe('ناقصة من كل نوع', () => {
  test.use({ storageState: savedState({ welcomed: true, coachId: 'noura' }, [TALKING, QUIET, RATED]) });

  test('الرئيسية تكمل آخر واحدة لعبتها، و«تدريب» تعرض الاثنتين مهما كان المفتاح، ولا تضيع واحدة', async ({ page }) => {
    await setOpponent(page, {});
    await openScreen(page, '/');
    await expect(button(page, RESUME.free)).toBeVisible();
    await expect(button(page, RESUME.training)).toHaveCount(0);
    await expect(button(page, RESUME.rated)).toBeVisible();
    await fine(page);
    await button(page, /^تدريب/).click();
    for (const quiet of [false, true]) {
      await setQuiet(page, quiet);
      await expect(button(page, RESUME.training)).toContainText('ضد أبو صالح، 4 نقلات');
      await expect(button(page, RESUME.free)).toContainText('ضد نورة، 5 نقلات');
      await expect(button(page, /^مباراة تدريب/)).toHaveCount(0);
      await expect(page.locator('.choice--primary')).toHaveText(quiet ? RESUME.free : RESUME.training);
      await fine(page);
    }
    for (const mode of ['training', 'free'] as const) {
      await openScreen(page, '/train');
      await button(page, RESUME[mode]).click();
      await expectPath(page, `/play/${mode}`);
      await expect.poll(() => fenOf(page)).toBe(fenAfter(OPEN[mode]));
    }
    const byId = (all: GameRecord[]) => [...all].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(await readDatabase(page))).toEqual(byId([TALKING, QUIET, RATED]));
  });
});

test.describe('ناقصة هادية والمفتاح طافي', () => {
  test.use({ storageState: savedState({ welcomed: true }, [QUIET]) });
  test('«مباراة تدريب» تبدأ مع المدرب، والهادية تبقى', async ({ page }) => {
    await setOpponent(page, {});
    await openScreen(page, '/train');
    await expect(button(page, RESUME.free)).toBeVisible();
    await button(page, /^مباراة تدريب/).click();
    await expect(page.locator('.speech')).toBeVisible();
    await playMove(page, 'e2e4');
    await expect.poll(async () => (await readDatabase(page)).length).toBe(2);
    expect((await readDatabase(page)).find(({ id }) => id === QUIET.id)).toEqual(QUIET);
  });
});

test.describe('«المدرب ساكت»', () => {
  test.use({ storageState: savedState({ welcomed: true, coachId: 'noura', strengths: { noura: 900, 'abu-saleh': 1200 } }) });

  test('ينحفظ، والهادي مع المدرب المختار، والمتكلم أبو صالح والشاشة تقول ذلك', async ({ page }) => {
    const errors = watchErrors(page);
    await setOpponent(page, {});
    await openScreen(page, '/train');
    const note = page.locator('.train-note');
    await expect(quietSwitch(page)).not.toBeChecked();
    await expect(note).toContainText('أبو صالح وحده، وقوته 1200');
    await fine(page);
    await button(page, /^مباراة تدريب/).click();
    await expect(page.locator('.coach-talk .play-name')).toHaveText('أبو صالح1200');
    await button(page, 'خروج').click();

    await openScreen(page, '/train');
    await setQuiet(page, true);
    await expect(note).toHaveCount(0);
    await fine(page);
    await expect
      .poll(async () => (await readStore(page, 'choices'))[0])
      .toMatchObject({ coachQuiet: true, coachId: 'noura' });
    await reloadScreen(page);
    await expect(quietSwitch(page)).toBeChecked();
    await button(page, /^مباراة تدريب/).click();
    await expectPath(page, '/play/free');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('تدريب هادي');
    await expect(page.locator('.opponent')).toContainText('نورة900');
    await expect(page.locator('.speech')).toHaveCount(0);
    for (const help of ['ليش؟', 'وش أسوي؟', 'تراجع']) await expect(button(page, help)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

for (const [name, playerColor] of [['بالأبيض', 'w'], ['بالأسود', 'b']] as const) {
  test.describe(`مباراة قديمة بوضع free، ${name}`, () => {
    const old: GameRecord = { ...WON, playerColor };
    test.use({ storageState: savedState({ welcomed: true }, [old], analysesOf([old])) });
    test('اسمها «تدريب هادي»، ومراجعتها باقية، ونقاطك كما هي، ولا أثر لـ«لعب حر»', async ({ page }) => {
      await openScreen(page, '/result');
      await expect(page.locator('.result-title')).toContainText('39 نقلة، تدريب هادي');
      await button(page, 'حلّل المباراة').click();
      await page.locator('.talk').waitFor();
      for (const path of ['/', '/train', '/puzzles', '/rated', '/games', '/play/free', '/settings', '/coaches', '/result']) {
        await openScreen(page, path);
        await expect(page.locator('main')).not.toContainText(/لعب حر|العب حر|اللعب الحر/);
      }
      await openScreen(page, '/');
      await expect(page.locator('.home-points')).toHaveText('700؟');
      expect(await readDatabase(page)).toEqual([old]);
    });
  });
}

test.describe('أول دخول', () => {
  test.use({ storageState: savedState(null) });
  test('لا يذكر «لعب حر»، و«العب الآن» يبدأ مباراة هادية', async ({ page }) => {
    await openScreen(page, '/');
    await expect(page.locator('main')).not.toContainText('حر ');
    await button(page, /^العب الآن/).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('تدريب هادي');
  });
});

test('«ألغاز»: ثلاثة تبويبات، والتبويب يبقى بعد التحديث، وغير الجاهز يقول «قريب»', async ({ page }) => {
  await openScreen(page, '/puzzles');
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  await expect(page.getByRole('tab')).toHaveText(['متدرجة', 'غلطاتي', 'كمّل الفوز']);
  await expect(tab('متدرجة')).toHaveAttribute('aria-selected', 'true');
  await tab('غلطاتي').click();
  await expect(page.getByRole('tabpanel')).toContainText('تطلع من مبارياتك بعد ما تلعب');
  await reloadScreen(page);
  await expect(tab('غلطاتي')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.soon')).toHaveCount(0);
  await fine(page);
  await openScreen(page, '/puzzles?tab=غير-موجود');
  await expect(tab('متدرجة')).toHaveAttribute('aria-selected', 'true');
});

test.describe('«مصنّف»', () => {
  const rated = manyGames(10).map((game): GameRecord => ({ ...game, mode: 'rated' }));
  test.use({ storageState: savedState({ welcomed: true, coachId: 'noura', strengths: { noura: 1500 } }, rated) });
  test('الخصم المختار بقوة أقرب 100 لنقاطك، لا باليدوية، وهي نفسها في المباراة', async ({ page }) => {
    await openScreen(page, '/');
    const points = Number(await page.locator('.home-points').textContent());
    const strength = String(Math.max(600, Math.round(points / 100) * 100));
    await button(page, /^مصنّف/).click();
    await expect(page.locator('.rated-opponent')).toContainText('نورة');
    await expect(page.locator('.rated-strength')).toHaveText(strength);
    await fine(page);
    await button(page, /^ابدأ المصنفة/).click();
    await expect(page.locator('.opponent')).toContainText(`نورة${strength}`);
  });

  test.describe('ناقصة', () => {
    test.use({ storageState: savedState({ welcomed: true }, [RATED]) });
    test('خصمها هي وقوته، و«كمّل مصنفتك» بدل البدء', async ({ page }) => {
      await openScreen(page, '/rated');
      await expect(page.locator('.rated-opponent')).toContainText('نورة');
      await expect(page.locator('.rated-strength')).toHaveText('1100');
      await expect(button(page, /^ابدأ المصنفة/)).toHaveCount(0);
      await expect(button(page, RESUME.rated)).toBeVisible();
    });
  });
});

test.describe('فشل الحفظ', () => {
  test.use({ storageState: savedState({ welcomed: true, coachId: 'noura' }, [TALKING, QUIET, RATED, USER_B]) });
  test('التنبيه يظهر في الرئيسية والشاشات الثلاث، بلا تمرير', async ({ page }) => {
    await page.addInitScript(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('القرص ممتلئ', 'QuotaExceededError');
      };
    });
    await openScreen(page, '/train');
    await quietSwitch(page).click();
    await setQuiet(page, false);
    const warning = page.getByText('ما قدرنا نحفظ على جهازك');
    await expect(warning).toBeVisible();
    await fine(page);
    await button(page, 'خروج').click();
    await expect(warning).toBeVisible();
    await fine(page);
    for (const slot of [/^ألغاز/, /^مصنّف/]) {
      await button(page, slot).click();
      await expect(warning).toBeVisible();
      await fine(page);
      await button(page, 'خروج').click();
    }
  });
});

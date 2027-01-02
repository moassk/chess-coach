import type { Page } from '@playwright/test';
import { ANSWER_AFTER_MS } from '../../src/coach/trainer';
import type { GameRecord } from '../../src/data/records';
import { analysesOf, longGame, USER_B } from '../games';
import {
  MATE_MOVES,
  MATE_SCRIPT,
  playMove,
  QUIET_MOVES,
  QUIET_SCRIPT,
  THREAT_MOVES,
  THREAT_SCRIPT,
  trainingGame,
} from '../training';
import { readDatabase } from './database';
import { expect, savedState, setOpponent, test } from './fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, RESUME, startGame, watchErrors } from './inspect';
import { screenPath } from './urls';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);
const focused = (page: Page) => page.locator('.square--focus');
const says = (page: Page) => page.locator('.speech-text');
/** السطر الثاني من كلامه: على الجوال تحت الرقعة، وعلى الكمبيوتر في مكان الكلام */
const more = (page: Page) => page.locator('.speech-more:visible, .player-row-note:visible');
const fenOf = (page: Page) => page.locator('.board').getAttribute('data-fen');
const savedTraining = async (page: Page): Promise<GameRecord | undefined> =>
  (await readDatabase(page)).find(({ mode }) => mode === 'training');

/** يقرأ السؤال ثم يضغط. الضغطة التي تصل مع السؤال نفسه لا تُحسب */
async function answer(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(ANSWER_AFTER_MS);
  await square(page, name).click();
}

/** مباراة ناقصة قبل 5.d3 في الصورة 01. */
async function openThreat(page: Page): Promise<void> {
  await setOpponent(page, THREAT_SCRIPT);
  await openScreen(page, '/play/training');
}

test.describe('تهديد كش مات', () => {
  test.use({ storageState: savedState({ welcomed: true }, [trainingGame(MATE_MOVES)]) });

  test('يسأل عن ملكك، والجواب على مربع المات، ونقلة ما توقفه ترجع', async ({ page }, info) => {
    const errors = watchErrors(page);
    // الرد يُطلب مع النقلة التي رجعت أيضًا
    await setOpponent(page, { ...MATE_SCRIPT, replies: ['f8c5', 'h4e7', 'h4e7'] });
    await openScreen(page, '/play/training');
    const board = await page.locator('.board').boundingBox();
    await playMove(page, 'b1d2');
    await expect(says(page)).toHaveText('انتبه لملكك. من وين أهدد بكش مات؟');
    await expect(more(page)).toHaveText('اضغط القطعة أو المربع');
    await expect(focused(page)).toHaveCount(0);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/training-mate.png` });

    await answer(page, 'e8');
    await expect(says(page)).toHaveText('مو من هنا. دوّر كش لي ما لملكك منه مهرب.');
    await square(page, 'f2').click();
    await expect(says(page)).toHaveText('صح عليك. من هنا أهدد بكش مات.');
    await expect(focused(page)).toHaveAttribute('data-square', 'f2');
    await button(page, 'ليش؟').click();
    await expect(says(page)).toHaveText('لو تركتني: الوزير إلى f2، كش مات.');
    await expect(focused(page)).toHaveCount(2);

    await playMove(page, 'a2a3');
    await expect(says(page)).toHaveText('كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f2.');
    await expect(more(page)).toHaveText('جرّب غيرها.');
    await playMove(page, 'g2g3');
    await expect.poll(async () => (await savedTraining(page))?.moves.length).toBe(8);
    expect((await savedTraining(page))?.training).toEqual({
      stops: [
        { kind: 'threat', n: 4, returned: [] },
        { kind: 'loss', n: 4, returned: ['a2a3'] },
      ],
      questions: [{ n: 4, right: true, wrongTaps: 1 }],
    });
    expect(await page.locator('.board').boundingBox()).toEqual(board);
    expect(errors).toEqual([]);
  });

  test('«وش أسوي؟»: أول سؤال هو المات، ومعه الخطوات', async ({ page }) => {
    await setOpponent(page, MATE_SCRIPT);
    await openScreen(page, '/play/training');
    await playMove(page, 'b1d2');
    await expect(says(page)).toHaveText(/كش مات/);
    await button(page, 'وش أسوي؟').click();
    await expect(page.locator('.step--current')).toContainText('فيه تهديد عليّ؟');
    await expect(says(page)).toHaveText('انتبه لملكك. من وين أهدد بكش مات؟');
    await button(page, 'ليش؟').click();
    await expect(says(page)).toHaveText('الوزير إلى f2، كش مات لو تركتني. وقّفه قبل أي خطة.');
  });
});

test.describe('المباراة', () => {
  test.use({ storageState: savedState({ welcomed: true }, [trainingGame(THREAT_MOVES)]) });

  test('سؤال التهديد: غلطة ثم الجواب الصحيح، والرقعة لا تتحرك', async ({ page }, info) => {
    const errors = watchErrors(page);
    await openThreat(page);
    await expect(says(page)).toHaveText('رجعنا نكمل. طالع الرقعة قبل ما تلعب.');
    const board = await page.locator('.board').boundingBox();
    const still = async () => expect(await page.locator('.board').boundingBox()).toEqual(board);

    await playMove(page, 'd2d3');
    await expect(says(page)).toHaveText('لعبت البيدق لسبب. وش أهدد الحين؟');
    await expect(more(page)).toHaveText('اضغط القطعة المهددة');
    await expect(focused(page)).toHaveCount(0);
    await still();

    // الضغطة جواب، ولا تختار قطعة
    await answer(page, 'f3');
    await expect(says(page)).toHaveText('مو هذي. شوف بيدقي على b5، وش يضرب؟');
    await expect(page.locator('.square--selected, .square--target')).toHaveCount(0);
    await square(page, 'c4').click();
    await expect(says(page)).toHaveText('صح عليك. بيدقي على b5 يهدد فيلك على c4.');
    await expect(more(page)).toHaveText('وين تحطه عشان يكون آمن؟');
    await expect(focused(page)).toHaveAttribute('data-square', 'c4');
    await still();
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/training-right.png` });

    await expect
      .poll(async () => (await savedTraining(page))?.training)
      .toEqual({
        stops: [{ kind: 'threat', n: 6, returned: [] }],
        questions: [{ n: 6, right: true, wrongTaps: 1 }],
      });

    // والآن الضغطة نقلة من جديد
    await playMove(page, 'c4b3');
    await expect(focused(page)).toHaveCount(0);
    await expect(says(page)).toHaveText(/زين/);
    await still();
    expect(errors).toEqual([]);
  });

  test('«ليش؟» يشرح ويلوّن، والإعدادات ترجع للحالة نفسها', async ({ page }) => {
    await openThreat(page);
    await playMove(page, 'd2d3');
    await expect(says(page)).toHaveText(/وش أهدد/);
    await button(page, 'ليش؟').click();
    await expect(says(page)).toHaveText(
      'بيدقي على b5 يهدد فيلك على c4. إذا تركته، تخسر فيل وتاخذ بيدق.',
    );
    await expect(focused(page)).toHaveAttribute('data-square', 'c4');
    await button(page, 'الإعدادات').click();
    await button(page, 'رجوع').click();
    await expect(says(page)).toHaveText(/^بيدقي على b5 يهدد/);
    await expect(focused(page)).toHaveAttribute('data-square', 'c4');
  });

  test('نقلة تخسّرك: يعرض العقاب ويرجّعها، وإذا كررتها تُلعب', async ({ page }, info) => {
    await setOpponent(page, { ...THREAT_SCRIPT, replies: ['c6e5', 'c6e5'] });
    await openScreen(page, '/play/training');
    const before = await fenOf(page);
    await playMove(page, 'f3e5');
    await expect(says(page)).toHaveText(/حصانك على e5/);
    await expect(focused(page)).toHaveAttribute('data-square', 'e5');
    // أثناء العرض لا يعمل شيء
    await expect(button(page, 'تراجع')).toBeDisabled();
    // العقاب ظاهر: حصانه في مكان حصانك
    await expect(square(page, 'e5').locator('.piece')).toHaveCount(1);
    await expect.poll(() => fenOf(page)).toContain('/4n3/');
    await page.screenshot({ path: `screenshots/${info.project.name}/training-punished.png` });
    await expect(more(page)).toHaveText('جرّب غيرها.');
    expect(await fenOf(page)).toBe(before);
    await expect(focused(page)).toHaveCount(0);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    expect((await savedTraining(page))?.training?.stops).toEqual([
      { kind: 'loss', n: 5, returned: ['f3e5'] },
    ]);

    // «ليش؟» يعيد السبب ويلوّن
    await button(page, 'ليش؟').click();
    await expect(focused(page)).toHaveAttribute('data-square', 'e5');

    await playMove(page, 'f3e5');
    await expect(square(page, 'e5')).toHaveClass(/square--last/);
    await expect.poll(async () => (await savedTraining(page))?.moves.length).toBe(10);
    expect((await savedTraining(page))?.training?.stops).toHaveLength(1);
  });

  test('إغلاق الصفحة وسؤال التهديد مفتوح: يرجع مفتوحًا، والجواب يُحسب', async ({ page }) => {
    await openThreat(page);
    await playMove(page, 'd2d3');
    await expect(says(page)).toHaveText(/وش أهدد الحين/);
    await expect.poll(async () => (await savedTraining(page))?.training?.stops.length).toBe(1);
    await page.reload();
    await expect(says(page)).toHaveText('لعبت البيدق لسبب. وش أهدد الحين؟');
    await expect(square(page, 'b5')).toHaveClass(/square--last/);
    await answer(page, 'c4');
    await expect(says(page)).toHaveText(/^صح عليك/);
    await expect
      .poll(async () => (await savedTraining(page))?.training)
      .toEqual({
        stops: [{ kind: 'threat', n: 6, returned: [] }],
        questions: [{ n: 6, right: true, wrongTaps: 0 }],
      });
    // مجاوَب: لا يسأل مرة ثانية
    await page.reload();
    await expect(says(page)).toHaveText('رجعنا نكمل. طالع الرقعة قبل ما تلعب.');
    await page.waitForTimeout(300);
    await expect(says(page)).toHaveText('رجعنا نكمل. طالع الرقعة قبل ما تلعب.');
  });

  test('إغلاق الصفحة أثناء عرض العقاب: يكمل من قبل النقلة الخاسرة', async ({ page }) => {
    await setOpponent(page, { ...THREAT_SCRIPT, replies: ['c6e5', 'c6e5'] });
    await openScreen(page, '/play/training');
    const before = await fenOf(page);
    await playMove(page, 'f3e5');
    await expect(says(page)).toHaveText(/حصانك على e5/);
    await expect.poll(async () => (await savedTraining(page))?.training?.stops.length).toBe(1);
    await page.reload();
    await expect(says(page)).toHaveText('رجعنا نكمل. طالع الرقعة قبل ما تلعب.');
    expect(await fenOf(page)).toBe(before);
    const saved = await savedTraining(page);
    expect(saved?.moves).toEqual(THREAT_MOVES);
    expect(saved?.training?.stops).toEqual([{ kind: 'loss', n: 5, returned: ['f3e5'] }]);
    // المكررة تُلعب، كما لو لم تُغلق
    await playMove(page, 'f3e5');
    await expect.poll(async () => (await savedTraining(page))?.moves.length).toBe(10);
  });

  test('إغلاق الصفحة قبل أن يقرر المدرب: يوقفها بعد الفتح', async ({ page }) => {
    await setOpponent(page, { ...THREAT_SCRIPT, replies: ['c6e5', 'c6e5'] });
    await openScreen(page, '/play/training');
    await playMove(page, 'f3e5');
    await expect.poll(async () => (await savedTraining(page))?.moves.length).toBe(9);
    await page.reload();
    await expect(says(page)).toHaveText(/حصانك على e5/);
    await expect(more(page)).toHaveText('جرّب غيرها.');
    expect((await savedTraining(page))?.moves).toEqual(THREAT_MOVES);
  });

  test('«تراجع» يرجّع نقلتك ورده', async ({ page }) => {
    await openThreat(page);
    const before = await fenOf(page);
    await playMove(page, 'd2d3');
    await expect(says(page)).toHaveText(/وش أهدد/);
    await button(page, 'تراجع').click();
    expect(await fenOf(page)).toBe(before);
    await expect(says(page)).toHaveText('رجعنا نقلة. خذ وقتك.');
    // ونقلة ثانية إلى الوراء
    await button(page, 'تراجع').click();
    await expect.poll(async () => (await savedTraining(page))?.moves.length).toBe(6);
  });

  test('«خروج» يسأل: تكملها بعدين من الرئيسية', async ({ page }, info) => {
    await openThreat(page);
    await playMove(page, 'd2d3');
    await expect(says(page)).toHaveText(/وش أهدد/);
    const board = await page.locator('.board').boundingBox();
    await button(page, 'خروج').click();
    await expect(button(page, 'أنهيها')).toBeVisible();
    expect(await page.locator('.board').boundingBox()).toEqual(board);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await page.screenshot({ path: `screenshots/${info.project.name}/training-leave.png` });
    // ضغطة ثانية على «خروج» ترجع للعب
    await button(page, 'خروج').click();
    await expect(button(page, 'أنهيها')).toHaveCount(0);

    await button(page, 'خروج').click();
    await button(page, 'أكمّلها بعدين').click();
    const resume = page.getByRole('button', { name: RESUME.training });
    await expect(resume).toContainText('ضد أبو صالح، 5 نقلات');
    await resume.click();
    // خرج والسؤال مفتوح، فيرجع مفتوحًا
    await expect(says(page)).toHaveText('لعبت البيدق لسبب. وش أهدد الحين؟');
    await expect(square(page, 'b5')).toHaveClass(/square--last/);
  });

  test('«أنهيها»: النتيجة بوضع التدريب، و«لعبة جديدة» تدريب', async ({ page }) => {
    await openScreen(page, '/play/training');
    await button(page, 'خروج').click();
    await button(page, 'أنهيها').click();
    await expect(page.locator('.play-slot')).toContainText('تدريب');
    await expect(says(page)).toHaveText('انتهت المباراة. نراجعها في التحليل.');
    await button(page, 'شوف النتيجة').click();
    await expect(page.locator('.result-title')).toContainText('4 نقلات، تدريب');
    await button(page, 'لعبة جديدة').click();
    await expect.poll(() => screenPath(page.url())).toBe('/play/training');
    // عكس لون التدريب السابق: أنت بالأسود، والرقعة مقلوبة
    await expect(page.locator('.square').first()).toHaveAttribute('data-square', 'h1');
  });
});

test.describe('«وش أسوي؟» بلا تهديد', () => {
  test.use({ storageState: savedState({ welcomed: true }, [trainingGame(QUIET_MOVES)]) });
  const step = (page: Page) => page.locator('.step--current');

  test('الأسئلة الأربعة إلى الجواب، والرقعة لا تتحرك', async ({ page }, info) => {
    const errors = watchErrors(page);
    await setOpponent(page, QUIET_SCRIPT);
    await openScreen(page, '/play/training');
    const board = await page.locator('.board').boundingBox();
    const still = async () => expect(await page.locator('.board').boundingBox()).toEqual(board);
    await button(page, 'وش أسوي؟').click();
    await expect(says(page)).toHaveText('ما فيه تهديد عليك. أي قطعة تقدر تحسّن مكانها؟');
    await expect(step(page)).toContainText('جاوب على الرقعة');
    await still();

    await square(page, 'd1').click();
    await expect(says(page)).toHaveText('ما لقيت لها مكان أحسن الحين. شوف غيرها.');
    await square(page, 'f1').click();
    await expect(says(page)).toHaveText(/^صح\. قلعتك على f1 نايمة/);
    await expect(square(page, 'f1')).toHaveClass(/square--selected/);
    await expect(step(page)).toContainText('وين أحسن مكان لها؟');
    await still();
    await page.screenshot({ path: `screenshots/${info.project.name}/training-think-4.png` });
    await square(page, 'e1').click();
    await expect(says(page)).toHaveText(/^زين\. من e1/);
    expect(await inspectLayout(page)).toEqual(NO_PROBLEMS);
    await still();

    // لا يلعبها عنك. تلعبها أنت، وتختفي الأسئلة
    expect((await savedTraining(page))?.moves).toHaveLength(18);
    await playMove(page, 'f1e1');
    await expect(page.locator('.steps')).toHaveCount(0);
    await expect.poll(async () => (await savedTraining(page))?.moves.length).toBe(19);
    // لا تُحسب من التوقفات
    expect((await savedTraining(page))?.training).toEqual({ stops: [], questions: [] });
    expect(errors).toEqual([]);
  });

  test('ضغطة ثانية تقفلها', async ({ page }) => {
    await setOpponent(page, QUIET_SCRIPT);
    await openScreen(page, '/play/training');
    await button(page, 'وش أسوي؟').click();
    await expect(step(page)).toBeVisible();
    await button(page, 'وش أسوي؟').click();
    await expect(page.locator('.steps')).toHaveCount(0);
    await expect(says(page)).toHaveText('دورك.');
    await square(page, 'f1').click();
    await expect(square(page, 'e1')).toHaveClass(/square--target/);
  });
});

test.describe('«وش أسوي؟» وعليك تهديد', () => {
  test.use({ storageState: savedState({ welcomed: true }, [trainingGame(THREAT_MOVES)]) });
  test('تقف عند السؤال الأول، والجواب يُحسب على سؤال المدرب', async ({ page }) => {
    await openThreat(page);
    await playMove(page, 'd2d3');
    await expect(says(page)).toHaveText(/وش أهدد الحين/);
    await button(page, 'وش أسوي؟').click();
    await expect(says(page)).toHaveText('قبل الخطة، فيه قطعة لك مهددة. وينها؟');
    await square(page, 'c4').click();
    await expect(says(page)).toHaveText(/^صح عليك\. بيدقي على b5 يهدد فيلك على c4/);
    await expect(focused(page)).toHaveAttribute('data-square', 'c4');
    await expect
      .poll(async () => (await savedTraining(page))?.training?.questions)
      .toEqual([{ n: 6, right: true, wrongTaps: 0 }]);
  });
});

test.describe('مباراة لكل وضع', () => {
  test.use({
    storageState: savedState({ welcomed: true }, [longGame(5), trainingGame(THREAT_MOVES)]),
  });
  test('كل زر يكمل مباراته، والتدريب هو الأساسي', async ({ page }) => {
    await openScreen(page, '/');
    await page.getByRole('button', { name: /^تدريب/ }).click();
    const training = page.getByRole('button', { name: RESUME.training });
    await expect(training).toHaveClass(/choice--primary/);
    await expect(page.locator('.choice--primary')).toHaveCount(1);
    await page.getByRole('button', { name: RESUME.free }).click();
    const free = await fenOf(page);
    await expect(page.locator('.speech')).toHaveCount(0);
    // الرجوع بزر المتصفح لا يخلط المباراتين
    await page.goBack();
    await training.click();
    await expect(says(page)).toBeVisible();
    expect(await fenOf(page)).not.toBe(free);
    await button(page, 'خروج').click();
    await button(page, 'أكمّلها بعدين').click();
    await page.getByRole('button', { name: /^تدريب/ }).click();
    await page.getByRole('button', { name: RESUME.free }).click();
    await expect.poll(() => fenOf(page)).toBe(free);
  });
});

test.describe('أول مباراة', () => {
  test('ترحيب، و«ليش؟» قبل أول نقلة، و«خروج» بلا سؤال', async ({ page }) => {
    await openScreen(page, '/');
    await startGame(page, 'training');
    await expect(says(page)).toHaveText('ابدأ أنت. خذ وقتك في كل نقلة.');
    await expect(button(page, 'تراجع')).toBeDisabled();
    await button(page, 'ليش؟').click();
    await expect(says(page)).toHaveText('العب أول نقلة، وبعدها أقول لك ليش لعبت.');
    await button(page, 'خروج').click();
    await expect(page.getByRole('heading', { name: 'نقاطك' })).toBeVisible();
    expect(await readDatabase(page)).toEqual([]);
  });
});

test.describe('مع نورة', () => {
  test.use({ storageState: savedState({ welcomed: true, coachId: 'noura' }) });
  test('التدريب مع أبو صالح دائمًا', async ({ page }) => {
    await openScreen(page, '/play/training');
    await expect(page.locator('.play-name').first()).toContainText('أبو صالح');
  });
});

test.describe('مكان الكلام', () => {
  test('على 390×844 أعلى الرقعة 194 دائمًا، كما في الصورة 02', async ({ page, viewport }) => {
    test.skip(viewport?.height !== 844, 'مقاس الصورة فقط');
    await openScreen(page, '/play/training');
    expect((await page.locator('.board').boundingBox())?.y).toBe(194);
  });
});

test.describe('التدريب الهادي ساكت', () => {
  // المباراة ب للمستخدم إلى قبل 11.Ne4، وهي نقلة يوقفها المدرب في التدريب
  const [analysis] = analysesOf([USER_B]);
  const game: GameRecord = { ...USER_B, moves: USER_B.moves.slice(0, 20), outcome: null };
  test.use({ storageState: savedState({ welcomed: true }, [game]) });

  test('نقلة تخسّر قطعة: لا كلام ولا توقف ولا لون، والرد يظهر', async ({ page }) => {
    const errors = watchErrors(page);
    await setOpponent(page, {
      replies: USER_B.moves.slice(21, 22),
      ...(analysis ? { analysis: analysis.lines } : {}),
    });
    await openScreen(page, '/play/free');
    const texts = () => page.locator('main').innerText();
    const before = await texts();
    await playMove(page, 'c3e4');
    await expect(page.locator('.moves-table')).toContainText('dxe4');
    await expect(page.getByText('دورك')).toBeVisible();
    // ما تغيّر في الشاشة هو النقلات وحدها
    const words = (text: string) => text.replace(/[^\u0600-\u06ff\s]/g, '').split(/\s+/).filter(Boolean);
    expect(words(await texts())).toEqual(words(before));
    await expect(page.locator('.speech, .square--focus, .badge')).toHaveCount(0);
    await expect(button(page, 'ليش؟')).toHaveCount(0);
    expect((await readDatabase(page)).find(({ id }) => id === game.id)?.training).toBeUndefined();
    expect(errors).toEqual([]);
  });
});

import { expect, test, type Page } from '@playwright/test';
import type { Side } from '../../src/coach/moves';
import { mateThreats, threatenedPieces } from '../../src/coach/threats';
import { ANSWER_AFTER_MS } from '../../src/coach/trainer';
import type { GameRecord } from '../../src/data/records';
import { parseFen } from '../../src/engine/fen';
import { seededRandom } from '../../src/engine/pick';
import { replay } from '../../src/engine/replay';
import { legalMoves } from '../../src/engine/rules';
import { Scene } from '../../src/engine/scene';
import { readDatabase } from '../e2e/database';
import { savedState } from '../e2e/fixtures';
import { inspectLayout, NO_PROBLEMS, openScreen, reloadScreen, RESUME, watchErrors } from '../e2e/inspect';
import { loadStockfish } from '../engine/stockfish';
import { WON } from '../games';
import { trainingGame } from '../training';
import { readReview } from './review';
import { browseWhileThinking, drawAndBrowse } from './table';
import { wrongWords } from './words';

/** مباراة تدريب كاملة على الشاشة، ضد Maia الحقيقي ومعه Stockfish الحقيقي مدربًا. */
const QUICK = {
  settings: { coachStops: 4, coachStyle: 'chatty' as const, confirmMove: false, coordinates: true },
  // قريب من لاعب آلي يخطئ، فالمباراة تطول وفيها توقفات من النوعين
  strengths: { 'abu-saleh': 1000 },
  welcomed: true,
};
const LIMIT = QUICK.settings.coachStops;
/** لاعب يخطئ: أفضل نقلة أغلب الوقت، وعشوائية في الباقي. */
const RANDOM_MOVES = 0.25;

/** كم مرة رد الخصم. */
const turnsOf = ({ moves, playerColor }: GameRecord) => Math.floor((moves.length + (playerColor === 'b' ? 1 : 0)) / 2);

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);
const fenOf = async (page: Page) => (await page.locator('.board').getAttribute('data-fen')) ?? '';
const said = async (page: Page) => (await page.locator('.speech-text').textContent()) ?? '';
const ended = (page: Page) => button(page, 'شوف النتيجة');
/** «ليش؟» يعمل، ومعطّل، أو غير موجود (null). بلا انتظار، لأن نهاية المباراة تخفيه */
const whyWorks = (page: Page): Promise<boolean | null> =>
  page.evaluate(() => {
    const why = [...document.querySelectorAll('button')].find((one) => one.textContent === 'ليش؟');
    return why ? !why.disabled : null;
  });

/** دور اللاعب، أو انتهت المباراة. أثناء عرض العقاب «ليش؟» معطّل. */
async function settle(page: Page, player: Side): Promise<'turn' | 'over'> {
  let state: 'turn' | 'over' | null = null;
  await expect(async () => {
    if (await ended(page).isVisible()) state = 'over';
    else if ((await fenOf(page)).split(' ')[1] === player && (await whyWorks(page))) {
      state = 'turn';
    }
    expect(state).not.toBeNull();
  }).toPass({ timeout: 25_000, intervals: [20] });
  return state ?? 'over';
}

/** كش مات فاته أو جمود: توقف له حده، ولا يُحسب من توقفات الإعدادات */
const ALARM = /^(لحظة، عندك أقوى|انتبه، ملكي ما بقى)/;
const WRONG = /^مو (هذي|من هنا)/;
/** ينفي التهديد: ممنوع والمات موجود. */
const DENIES = /ما فيه تهديد|ما أهدد|ما لقيت تهديد|هادية/;

/** اللاعب الآلي: يلعب على الشاشة، ويجرّب في كل توقف الغلط والصح، ويسجل كل ما قيل. */
class Player {
  readonly heard: string[] = [];
  readonly wrong: string[] = [];
  readonly did: string[] = [];
  readonly #page: Page;
  readonly #side: Side;
  readonly #random: () => number;
  /** كل مباراة تبدأ بطريقة، فتُجرَّب الطرق كلها حتى إذا قلّت التوقفات */
  readonly #firstWay: number;

  readonly #current: () => Promise<GameRecord | undefined>;

  constructor(
    page: Page,
    side: Side,
    seed: number,
    /** سجل المباراة على الجهاز */
    current: () => Promise<GameRecord | undefined>,
  ) {
    this.#page = page;
    this.#current = current;
    this.#side = side;
    this.#random = seededRandom(seed);
    this.#firstWay = seed;
  }

  chance = (): number => this.#random();
  pick = <T>(items: readonly T[]): T => items[Math.floor(this.#random() * items.length)] as T;
  times = (what: string): number => this.did.filter((one) => one === what).length;

  /**
   * ما على الشاشة الآن: كل «قطعتك على مربع» كانت في مكانها بلونها في واحد من المواقف التي تتكلم عنها
   * الجملة: الآن، أو قبل نقلته، أو قبل نقلتك.
   */
  async listen(): Promise<string> {
    const text = await said(this.#page);
    this.heard.push(text);
    if (DENIES.test(text) && mateThreats(new Scene(await fenOf(this.#page))).length > 0) {
      this.wrong.push(`ينفي التهديد وفيه كش مات: ${text}`);
    }
    // «قلعتك على d8 تمسك عمود مفتوح»: مكان يقترحه في «وش أسوي؟»، و«جرّب غيرها» عن نقلة رجعت
    const isPlan = /تمسك عمود مفتوح/.test(text);
    const isBack = (await this.#page.locator('.speech-more').textContent()) === 'جرّب غيرها.';
    if (isPlan || isBack) return text;
    const played = replay((await this.#current())?.moves ?? []);
    const fens = [await fenOf(this.#page), ...played.slice(-2).map(({ fenBefore }) => fenBefore)];
    const wrong = wrongWords(text, fens, this.#side);
    if (wrong) this.wrong.push(wrong);
    return text;
  }

  async #tap(name: string): Promise<string> {
    await square(this.#page, name).click();
    return this.listen();
  }

  async #squaresOf(kind: 'mine' | 'his' | 'empty'): Promise<string[]> {
    return parseFen(await fenOf(this.#page))
      .filter(({ piece }) =>
        kind === 'empty' ? !piece : piece && (piece.white === (this.#side === 'w')) === (kind === 'mine'),
      )
      .map(({ name }) => name);
  }

  /** سؤال التهديد: غلط ثم صح، ثم صح مباشرة، ثم غلطتان، ثم «ليش؟»، وتتكرر. */
  async answerThreat(): Promise<void> {
    // يقرأ السؤال أولًا: الضغطة التي تصل معه لا تُحسب
    await this.#page.waitForTimeout(ANSWER_AFTER_MS);
    const scene = new Scene(await fenOf(this.#page));
    const mates = mateThreats(scene).flatMap(({ attacker, to }) => [attacker.square, to]);
    if (mates.length > 0) this.did.push('سؤال كش مات');
    // تهديد المات يسبق غيره، وجوابه قطعته أو مربعه
    const right =
      mates.length > 0 ? mates : threatenedPieces(scene).map(({ piece }) => piece.square);
    const others = (await this.#squaresOf('mine')).filter((name) => !right.includes(name));
    const way = (this.#firstWay + this.times('سؤال')) % 4;
    this.did.push('سؤال');
    if (way === 3) {
      await button(this.#page, 'ليش؟').click();
      this.did.push('ليش وسط السؤال');
    } else {
      if (way !== 1) {
        expect(await this.#tap(this.pick(others))).toMatch(WRONG);
        this.did.push('جواب غلط');
      }
      if (way === 2) expect(await this.#tap(this.pick(others))).not.toMatch(WRONG);
      // بعض المهددة كانت مهددة من قبل، فقد لا تكون هي الجواب
      for (const name of way === 2 ? [] : right) {
        if (/^صح عليك/.test(await this.#tap(name))) {
          this.did.push('جواب صح');
          break;
        }
        if (!(await this.isAsked())) break;
      }
    }
    // كش مات في نقلتين: جوابه نقلة تبدأه، ولا يعرفها هذا اللاعب من الرقعة
    if (/من وين أبدأ|تحاصر ملكك/.test(await said(this.#page))) {
      await button(this.#page, 'ليش؟').click();
      this.did.push('ليش وسط كش مات في نقلتين');
    }
    await expect.poll(() => this.isAsked()).toBe(false);
    await this.listen();
  }

  /** كش مات فاته مرتين: مرة «ورّني» ومرة «كمّل بنقلتي». */
  async choose(fen: string): Promise<void> {
    await this.listen();
    this.did.push('خيّره');
    if (this.times('خيّره') % 2 === 1) {
      await button(this.#page, 'ورّني').click();
      await expect.poll(() => fenOf(this.#page), { timeout: 8000 }).toBe(fen);
      await expect(button(this.#page, 'ليش؟')).toBeEnabled();
      this.did.push('ورّني');
    } else {
      await button(this.#page, 'كمّل بنقلتي').click();
      this.did.push('كمّل بنقلتي');
    }
  }

  isAsked = async (): Promise<boolean> =>
    /وش أهدد الحين|من وين أهدد|من وين أبدأ|^مو (هذي|من هنا)/.test(await said(this.#page));

  /** «وش أسوي؟» إلى الجواب، مرة بالضغط على الرقعة ومرة بـ«ليش؟». */
  async think(): Promise<void> {
    await button(this.#page, 'وش أسوي؟').click();
    await expect(this.#page.locator('.speech-text')).not.toHaveText('لحظة، أشوف الرقعة.');
    await this.listen();
    this.did.push('وش أسوي');
    const current = this.#page.locator('.step--current');
    if (!(await current.isVisible())) return;
    expect(await inspectLayout(this.#page)).toEqual(NO_PROBLEMS);
    const explains = this.times('وش أسوي') % 2 === 0;
    for (let taps = 0; taps < 12; taps += 1) {
      const step = (await current.textContent()) ?? '';
      if (!step.includes('جاوب على الرقعة')) return;
      if (explains) await button(this.#page, 'ليش؟').click();
      else {
        const kind = step.includes('أكل مجاني') ? 'his' : step.includes('أحسن مكان') ? 'empty' : 'mine';
        await this.#tap(this.pick(await this.#squaresOf(kind)));
      }
      await this.listen();
    }
    throw new Error('أسئلة «وش أسوي؟» لم تنتهِ');
  }

  async play(uci: string): Promise<void> {
    await square(this.#page, uci.slice(0, 2)).click();
    await square(this.#page, uci.slice(2, 4)).click();
    if (uci.length > 4) await button(this.#page, 'وزير').click();
  }
}

for (const [name, player, before] of [
  ['بالأبيض', 'w', []],
  ['بالأسود', 'b', [trainingGame(WON.moves, { outcome: WON.outcome })]],
] as const) {
  test.describe(`مباراة تدريب كاملة ${name}`, () => {
    test.use({ storageState: savedState(QUICK, [...before]) });

    test('كل الأزرار والتوقفات والإغلاق والرسم والتفرج، إلى آخر المباراة، ثم مراجعتها كاملة', async ({ page }, info) => {
      test.setTimeout(480_000);
      const errors = watchErrors(page);
      const engine = await loadStockfish();
      const isPhone = info.project.name === 'webkit';
      const seed = (player === 'w' ? 24 : 22) + (isPhone ? 10 : 0) + info.repeatEachIndex * 100;
      const current = async () =>
        (await readDatabase(page)).find(({ id }) => id !== before[0]?.id) as GameRecord;
      const bot = new Player(page, player, seed, current);
      await openScreen(page, '/play/training');
      let slowest = 0;
      /** النقلة التي رجعت للتو. أول مرة تُكرر، وبعدها يلعب الأفضل */
      let returned: string | null = null;
      /** كم دورًا، وفي كم منها قال غير «دورك» */
      let [turns, spoke, planned] = [0, 0, 0];

      for (let turn = 0; (await settle(page, player)) === 'turn'; turn += 1) {
        // التعليق يصل بعد رده بلحظة
        if (!returned) await page.waitForTimeout(500);
        const now = await bot.listen();
        if (!returned) {
          turns += 1;
          if (!/^(دورك|رجعنا نقلة)/.test(now)) spoke += 1;
          if (/خطتك|^موقفك متوازن|^حسّن أضعف/.test(now)) planned += 1;
        }
        if (await bot.isAsked()) {
          // أول سؤال: يغلق الصفحة وهو مفتوح
          if (bot.times('سؤال') === 0) {
            await expect.poll(async () => {
              const { stops = [], alerts = [] } = (await current()).training ?? {};
              return stops.length + alerts.length;
            }).toBeGreaterThan(0);
            // السؤال نفسه يرجع، على قطعة كان أو على ملكك
            const asked = await said(page);
            await reloadScreen(page);
            await expect(page.locator('.speech-text')).toHaveText(asked, { timeout: 15_000 });
            bot.did.push('إغلاق وسط سؤال');
          }
          await bot.answerThreat();
        }
        if (turn % 5 === 2) {
          await button(page, 'ليش؟').click();
          await page.waitForTimeout(100);
          await bot.listen();
          bot.did.push('ليش');
        }
        if (turn % 9 === 4) await bot.think();
        // ليس بعد نقلة رجعت للتو، لأن تكرارها يصير في موقف آخر
        if (!returned && turn >= [6, 15, Infinity][bot.times('تراجع')]!) {
          const { moves } = await current();
          await button(page, 'تراجع').click();
          await expect.poll(async () => (await current()).moves.length).toBe(moves.length - 2);
          bot.did.push('تراجع');
          await bot.listen();
        }
        if (turn >= 9 && bot.times('خروج ورجوع') === 0) {
          const fen = await fenOf(page);
          await button(page, 'خروج').click();
          await button(page, 'أكمّلها بعدين').click();
          await page.getByRole('button', { name: RESUME.training }).click();
          await expect.poll(() => fenOf(page)).toBe(fen);
          bot.did.push('خروج ورجوع');
        }
        if (await bot.isAsked()) await bot.answerThreat();
        // يرسم ويتفرج، ولا شيء من هذا يصل للمباراة
        // في «وش أسوي؟» على الجوال الخطوات مكان الزر
        if (turn % 3 === 1 && !returned && (await button(page, 'أسهم').isVisible())) {
          const { moves } = await current();
          if (await drawAndBrowse(page, moves, player, turn, bot.isAsked)) bot.did.push('رسم وتفرج');
          expect((await current()).moves).toEqual(moves);
          if (await bot.isAsked()) await bot.answerThreat();
        }

        const fen = await fenOf(page);
        const best = (await engine.probe(fen))?.[0]?.pv[0];
        const options = legalMoves(fen).filter((uci) => !/[rbn]$/.test(uci.slice(4)));
        const repeats = returned !== null && bot.times('نقلة رجعت') % 2 === 1;
        const uci: string =
          returned && repeats
            ? returned
            : best && (returned || bot.chance() > RANDOM_MOVES)
              ? best
              : bot.pick(options);
        const isRepeat = uci === returned;
        returned = null;
        await bot.play(uci);
        // السؤال وصل متأخرًا وسط النقلة: يجاوبه، ثم يلعب من جديد
        if ((await fenOf(page)) === fen) {
          await expect.poll(() => bot.isAsked()).toBe(true);
          await bot.answerThreat();
          await bot.play(uci);
        }
        const asked = Date.now();
        await page.locator(`.board:not([data-fen="${fen}"])`).waitFor();
        if (turn % 4 === 3) {
          const played = turnsOf(await current());
          const isAnswered = async () => {
            const now = await current();
            return now.outcome !== null || turnsOf(now) > played;
          };
          if (await browseWhileThinking(page, isAnswered)) bot.did.push('رد وهو يتفرج');
        }
        const isShowing = async () => (await whyWorks(page)) === false;
        const isChoosing = () => button(page, 'ورّني').isVisible();
        await expect(async () => {
          const isBack = (await fenOf(page)).split(' ')[1] === player;
          expect(isBack || (await ended(page).isVisible()) || (await isShowing()) || (await isChoosing())).toBe(true);
        }).toPass({ timeout: 25_000, intervals: [20] });
        // أول رد قد ينتظر تحميل المحركين
        if (turn > 1) slowest = Math.max(slowest, Date.now() - asked);
        if (await isChoosing()) {
          await bot.choose(fen);
          continue;
        }
        if ((await ended(page).count()) === 0 && (await isShowing())) {
          const isAlarm = ALARM.test(await said(page));
          expect(isRepeat, 'أرجع نقلة مكررة').toBe(false);
          // أول عقاب: يغلق الصفحة وهو معروض
          if (bot.times('نقلة رجعت') + bot.times('تنبيه رجّعها') === 0) {
            await reloadScreen(page);
            bot.did.push('إغلاق وسط العقاب');
          }
          await expect.poll(() => fenOf(page), { timeout: 5000 }).toBe(fen);
          await expect(button(page, 'ليش؟')).toBeEnabled();
          bot.did.push(isAlarm ? 'تنبيه رجّعها' : 'نقلة رجعت');
          returned = uci;
        }
      }

      await page.screenshot({ path: `screenshots/maia-training-${player}-${info.project.name}.png` });
      const { training, moves, outcome, mode, playerColor, coachId } = await current();
      expect({ mode, playerColor, coachId }).toEqual({
        mode: 'training',
        playerColor: player,
        coachId: 'abu-saleh',
      });
      const stops = training?.stops ?? [];
      const alerts = training?.alerts ?? [];
      console.log(
        info.project.name,
        name,
        `${outcome?.reason} بعد ${moves.length} نصف نقلة،`,
        `توقفات ${stops.map(({ kind, n }) => `${kind} ${n}`).join(' و')}،`,
        `تنبيهات ${alerts.map(({ kind, n }) => `${kind} ${n}`).join(' و') || 'لا شيء'}،`,
        `خطط ${(training?.plans ?? []).map(({ kind, from, to }) => `${kind} ${from}-${to ?? ''}`).join(' و') || 'لا شيء'}،`,
        `تكلم في ${spoke} من ${turns} دورًا، ومنها الخطة ${planned}،`,
        `جمل ${new Set(bot.heard).size}، أبطأ رد ${slowest}:`,
        [...new Set(bot.did)].map((what) => `${what} ${bot.times(what)}`).join('، '),
      );
      expect(outcome).not.toBeNull();
      expect(bot.wrong).toEqual([]);
      expect(stops.length).toBeLessThanOrEqual(LIMIT);
      expect(stops.flatMap((stop) => stop.returned)).toHaveLength(bot.times('نقلة رجعت'));
      // كل سؤال له جواب واحد
      const asks = [...stops.filter(({ kind }) => kind === 'threat'), ...alerts.filter(({ kind }) => kind === 'mate-threat')];
      const threats = asks.map(({ n }) => n).sort((a, b) => a - b);
      // الجمود خارج الحد
      expect(alerts.filter(({ kind }) => kind !== 'stalemate').length).toBeLessThanOrEqual(3);
      expect(training?.questions.map(({ n }) => n)).toEqual(threats);
      expect(slowest).toBeLessThan(3000);

      await ended(page).click();
      await expect(page.getByRole('table', { name: /مقارنة/ })).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('.result-title')).toContainText('تدريب');

      // ثم مراجعتها كاملة: أهم اللحظات، ثم كل نقلة بجهتيها و«ورّني وش يصير»
      const read = await readReview(page, await current());
      console.log(info.project.name, name, 'المراجعة:', JSON.stringify(read.seen));
      expect(read.wrong).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
}

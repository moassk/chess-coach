import { expect, type Page } from '@playwright/test';
import { openScreen, watchErrors } from '../e2e/inspect';
import { DEV_SITE } from '../e2e/urls';
import { test } from './persistent';

/** كم نقلة للاعب في كل مرة. */
const TURNS = 30;

/**
 * مباراة ضد Maia الحقيقي من ملفات المصدر، بدون شاشة: نقلات اللاعب عشوائية ثابتة، والمدرب ينتظر
 * تحليل Stockfish لكل نقلة. يرجع زمن ظهور كل رد، وكم مرة ظهر الرد قبل أن يقرر المدرب.
 */
function playInPage(page: Page, coached: boolean) {
  return page.evaluate(
    async ({ turns, coached }) => {
      const load = (path: string) => import(`/chess-coach/src/engine/${path}`);
      const { Match } = (await load('match.ts')) as typeof import('../../src/engine/match');
      const { MaiaOpponent } = (await load(
        'maia/opponent.ts',
      )) as typeof import('../../src/engine/maia/opponent');
      const { PriorityOpponent } = (await load(
        'priority.ts',
      )) as typeof import('../../src/engine/priority');
      const { GameAnalyzer } = (await load(
        'analyzer.ts',
      )) as typeof import('../../src/engine/analyzer');
      const { startStockfish } = (await load(
        'stockfish/client.ts',
      )) as typeof import('../../src/engine/stockfish/client');
      const { seededRandom } = (await load('pick.ts')) as typeof import('../../src/engine/pick');

      const analyzer = new GameAnalyzer(startStockfish);
      const maia = new MaiaOpponent(seededRandom(11));
      await maia.prepare(() => undefined);
      const opponent = new PriorityOpponent(maia, () => analyzer.hold());
      const random = seededRandom(7);
      const replies: number[] = [];
      let deciding = false;
      let late = 0;
      for (let game = 0; replies.length < turns; game += 1) {
        const referee = async (moves: readonly string[]) => {
          analyzer.follow(`g${game}`, moves);
          deciding = true;
          await analyzer.position(moves.length);
          deciding = false;
          return false;
        };
        const match = new Match({
          playerColor: 'w',
          strength: 700,
          playerPoints: 700,
          opponent,
          ...(coached ? { referee } : {}),
        });
        // التحليل يعمل في الحالتين، كما في اللعب
        match.subscribe(() => analyzer.follow(`g${game}`, match.view.moves));
        match.start();
        analyzer.follow(`g${game}`, []);
        while (!match.view.outcome && replies.length < turns) {
          const { legal } = match.view.position;
          // اللاعب يفكر قليلًا، فيلحق تحليل الموقف الحالي
          await new Promise((done) => setTimeout(done, 400));
          const asked = performance.now();
          match.play(legal[Math.floor(random() * legal.length)]?.uci as string);
          while (match.view.thinking) await new Promise((done) => setTimeout(done, 2));
          if (match.view.failed) throw new Error('الخصم فشل');
          if (match.view.outcome) break;
          replies.push(performance.now() - asked);
          if (deciding) late += 1;
        }
        match.abandon();
      }
      analyzer.leave();
      return { replies, late };
    },
    { turns: TURNS, coached },
  );
}

const summary = (times: readonly number[]) => {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (share: number) => Math.round(sorted[Math.ceil(sorted.length * share) - 1] ?? 0);
  return { half: at(0.5), most: at(0.9), slowest: at(1) };
};

test('المدرب لا يبطئ رد الخصم: مع Stockfish وبدونه', async ({ openBrowser }, info) => {
  test.setTimeout(120_000);
  const page = await openBrowser();
  const errors = watchErrors(page);
  await openScreen(page, '/', DEV_SITE);
  const alone = await playInPage(page, false);
  const coached = await playInPage(page, true);
  const [before, after] = [summary(alone.replies), summary(coached.replies)];
  console.log(info.project.name, 'بدون مدرب', before, 'مع المدرب', after, `تأخر ${coached.late} من ${TURNS}`);
  expect(coached.replies).toHaveLength(TURNS);
  // نقلات نفسها وردود نفسها، فالمقارنة بين الزمنين فقط
  expect(after.slowest).toBeLessThan(3000);
  expect(after.half - before.half).toBeLessThan(100);
  expect(coached.late).toBeLessThanOrEqual(TURNS / 10);
  expect(errors).toEqual([]);
});

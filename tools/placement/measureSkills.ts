/**
 * المتوقع من كل قوة في المهارات الثلاث، لـ src/coach/skillBaseline.ts:
 *   npm run placement:skills              60 مباراة من كل زوج في floor5
 *   npm run placement:skills -- --report  الخطوط من النتائج المحفوظة
 * إذا انقطع فأعد الأمر نفسه، ويكمل من آخر مباراة محفوظة.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { reviewGame } from '../../src/coach/gameReview';
import { gameSkills } from '../../src/coach/skills';
import { threatenedPieces } from '../../src/coach/threats';
import { replay } from '../../src/engine/replay';
import { Scene } from '../../src/engine/scene';
import { analyzeGame, loadStockfish } from '../../tests/engine/stockfish';
import type { GameResult } from '../strength/game';
import { skillReport, type SkillResult } from './skillStats';

const SOURCE = 'tools/strength/results/floor5.jsonl';
const OUT = 'tools/placement/results/skills.jsonl';
/** من آخر المباريات: أولها بُنيت عليها قوالب المدرب */
const FROM = 140;

type Engine = Awaited<ReturnType<typeof loadStockfish>>;

async function measure({ pair, game, a, b, aColor, moves }: GameResult, engine: Engine) {
  const played = moves.split(' ');
  const lines = await analyzeGame(played, engine);
  const steps = replay(played);
  return (['w', 'b'] as const).map((side): SkillResult => {
    // كم مرة كانت له قطعة مهددة في دوره، وكم مرة بقيت تُؤكل بخسارة بعد نقلته
    let threatened = 0;
    let missed = 0;
    for (const { color, fenBefore, fenAfter, uci } of steps) {
      if (color !== side) continue;
      const [threat] = threatenedPieces(new Scene(fenBefore));
      if (!threat) continue;
      threatened += 1;
      const now = threat.piece.square === uci.slice(0, 2) ? uci.slice(2, 4) : threat.piece.square;
      const after = new Scene(fenAfter);
      const stays = after.at(now)?.kind === threat.piece.kind;
      if (stays && after.exchange(now) >= 2) missed += 1;
    }
    return {
      pair,
      game,
      side,
      strength: (side === aColor ? a : b).strength,
      ...gameSkills(reviewGame(played, lines, side).mine),
      threatened,
      missed,
    };
  });
}

const readResults = (): SkillResult[] =>
  existsSync(OUT)
    ? readFileSync(OUT, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as SkillResult)
    : [];

async function main(): Promise<void> {
  const done = new Set(readResults().map(({ pair, game }) => `${pair}#${game}`));
  const jobs = readFileSync(SOURCE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as GameResult)
    .filter(({ pair, game }) => !pair.includes('700') && game >= FROM && !done.has(`${pair}#${game}`));
  if (!process.argv.includes('--report')) {
    console.log(`باقي ${jobs.length} مباراة`);
    const one = () =>
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(fileURLToPath(import.meta.url));
        worker.on('error', reject);
        worker.on('exit', () => resolve());
        worker.on('message', (results: SkillResult[] | null) => {
          if (results) {
            appendFileSync(OUT, results.map((result) => `${JSON.stringify(result)}\n`).join(''));
          }
          const next = jobs.shift();
          if (jobs.length % 50 === 0) console.log(`باقي ${jobs.length}`);
          if (next) worker.postMessage(next);
          else void worker.terminate();
        });
      });
    await Promise.all(Array.from({ length: availableParallelism() }, one));
  }
  console.log(skillReport(readResults()));
}

if (isMainThread) await main();
else {
  const engine = await loadStockfish();
  parentPort?.on('message', async (game: GameResult) => parentPort?.postMessage(await measure(game, engine)));
  parentPort?.postMessage(null);
}

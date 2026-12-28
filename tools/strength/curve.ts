/**
 * دقة كل قوة بمحرك التطبيق، لمنحنى «مستوى الأداء» (src/coach/performance.ts):
 *   npm run measure:curve              أول 40 مباراة من كل زوج في floor5، أي 200
 *   npm run measure:curve -- --report  الجدول من النتائج المحفوظة
 * إذا انقطع فأعد الأمر نفسه، ويكمل من آخر مباراة محفوظة.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { classifyGame } from '../../src/coach/classify';
import { isUndecided } from '../../src/coach/accuracy';
import { summarizeSide } from '../../src/coach/summary';
import { analyzeGame } from '../../tests/engine/stockfish';
import { curveReport, type AccuracyResult } from './curveStats';
import type { GameResult } from './game';

const GAMES_PER_PAIR = 40;
const PAIRS = [800, 1000, 1200, 1400, 1600].map((high) => `${high} ضد ${high - 200}`);
const SOURCE = 'tools/strength/results/floor5.jsonl';
const OUT = 'tools/strength/results/accuracy.jsonl';

const readLines = <T>(path: string): T[] =>
  existsSync(path)
    ? readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as T)
    : [];

async function measure({ pair, game, a, b, aColor, moves }: GameResult): Promise<AccuracyResult[]> {
  const played = moves.split(' ');
  const analyzed = classifyGame(played, await analyzeGame(played));
  return (['w', 'b'] as const).map((side) => ({
    pair,
    game,
    side,
    strength: (side === aColor ? a : b).strength,
    opponent: (side === aColor ? b : a).strength,
    accuracy: summarizeSide(analyzed, side).accuracy ?? 0,
    undecided: analyzed.filter((move) => move.side === side && isUndecided(move)).length,
  }));
}

async function main(): Promise<void> {
  const saved = readLines<AccuracyResult>(OUT);
  const done = new Set(saved.map(({ pair, game }) => `${pair}#${game}`));
  const jobs = readLines<GameResult>(SOURCE)
    .filter(({ pair, game }) => PAIRS.includes(pair) && game < GAMES_PER_PAIR)
    .filter(({ pair, game }) => !done.has(`${pair}#${game}`));
  if (!process.argv.includes('--report')) {
    console.log(`باقي ${jobs.length} مباراة`);
    const one = () =>
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(fileURLToPath(import.meta.url));
        worker.on('error', reject);
        worker.on('exit', () => resolve());
        worker.on('message', (results: AccuracyResult[] | null) => {
          if (results) {
            appendFileSync(OUT, results.map((result) => `${JSON.stringify(result)}\n`).join(''));
            if (jobs.length % 20 === 0) console.log(`باقي ${jobs.length}`);
          }
          const next = jobs.shift();
          if (next) worker.postMessage(next);
          else void worker.terminate();
        });
      });
    await Promise.all(Array.from({ length: availableParallelism() }, one));
  }
  console.log(curveReport(readLines<AccuracyResult>(OUT)));
}

if (isMainThread) await main();
else {
  parentPort?.on('message', async (game: GameResult) => parentPort?.postMessage(await measure(game)));
  parentPort?.postMessage(null);
}

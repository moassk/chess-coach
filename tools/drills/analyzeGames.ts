/**
 * يحلل 40 مباراة آلية لقياس التصنيف والتمارين: npm run drills:games
 * 8 من كل زوج في floor5، من 156 إلى 163، لم تُبنَ عليها قوالب.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { analyzeGame } from '../../tests/engine/stockfish';
import type { GameResult } from '../strength/game';
import { ANALYZED, readAnalyzed, type AnalyzedGame } from './games';

const [FROM, TO] = [156, 163];
const PAIRS = [800, 1000, 1200, 1400, 1600].map((high) => `${high} ضد ${high - 200}`);

async function main(): Promise<void> {
  const known = readAnalyzed();
  const jobs = readFileSync('tools/strength/results/floor5.jsonl', 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as GameResult)
    .filter(({ pair, game }) => PAIRS.includes(pair) && game >= FROM && game <= TO)
    .filter(({ pair, game }) => !known.some((one) => one.pair === pair && one.game === game));
  const done = [...known];
  const one = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(fileURLToPath(import.meta.url));
      worker.on('error', reject);
      worker.on('exit', () => resolve());
      worker.on('message', (result: AnalyzedGame | null) => {
        if (result) done.push(result);
        const next = jobs.shift();
        if (next) worker.postMessage(next);
        else void worker.terminate();
      });
    });
  await Promise.all(Array.from({ length: availableParallelism() }, one));
  done.sort((a, b) => a.pair.localeCompare(b.pair) || a.game - b.game);
  mkdirSync('node_modules/.drills', { recursive: true });
  writeFileSync(ANALYZED, JSON.stringify(done));
  console.log(`${done.length} مباراة، ${done.reduce((sum, { moves }) => sum + moves.length, 0)} نقلة`);
}

if (isMainThread) await main();
else {
  parentPort?.on('message', async ({ pair, game, moves }: GameResult) => {
    const played = moves.split(' ');
    const result: AnalyzedGame = { pair, game, moves: played, lines: await analyzeGame(played) };
    parentPort?.postMessage(result);
  });
  parentPort?.postMessage(null);
}

/**
 * يجرّب «اعرف مستواي» كاملًا على لاعبين آليين معروفة قوتهم: 8 مواقف ثم 20 نقلة ضد Maia، بكود التطبيق.
 *   npm run placement:level              180 للمعايرة، و180 جددًا للفحص
 *   npm run placement:level -- --report  الجدول من النتائج المحفوظة
 * إذا انقطع فأعد الأمر نفسه، ويكمل من آخر لاعب محفوظ.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import bank from '../../src/coach/placement/bank.json';
import { answerOf, type PlacementItem } from '../../src/coach/placement/item';
import { itemEvidence } from '../../src/coach/placement/level';
import { pickItems } from '../../src/coach/placement/pick';
import { autoStrength } from '../../src/coach/strength';
import { Game } from '../../src/engine/game';
import { moveEvidence, type LevelEvidence } from '../../src/engine/maia/levels';
import { opponentElos, pickMove, seededRandom } from '../../src/engine/pick';
import { loadMaia } from '../../tests/maia/node';
import { levelReport, type LevelResult } from './levelStats';

const OUT = 'tools/placement/results/level.jsonl';
const STRENGTHS = [600, 800, 1000, 1200, 1400, 1600];
const PLAYERS = 30;
/** بذور المعايرة والفحص مختلفة، فلا لاعب مشترك */
const SEEDS = { calibration: 710_000, test: 720_000 } as const;
/** كم يبعد اختيار اللاعب لرقمه عن قوته */
const CHOICE_ERROR = 250;
/** نقلات اللاعب في المباراة القصيرة */
const MOVES = 20;

type Job = Pick<LevelResult, 'set' | 'seed' | 'strength'>;

const sum = (evidence: readonly LevelEvidence[]) =>
  (evidence[0] ?? []).map((_, i) =>
    Number(evidence.reduce((total, one) => total + (one[i] ?? 0), 0).toFixed(3)),
  );

async function takeTest(job: Job, evaluate: Awaited<ReturnType<typeof loadMaia>>['evaluate']) {
  const { strength, seed } = job;
  const random = seededRandom(seed);
  const normal = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const opponent = autoStrength(strength + CHOICE_ERROR * normal);
  const items = pickItems(bank as PlacementItem[], [], random);
  const answers: boolean[] = [];
  for (const item of items) {
    const { moves } = await evaluate({ fen: item.fen, ...opponentElos(strength, strength) });
    answers.push(pickMove(moves, random) === answerOf(item));
  }

  const color = random() < 0.5 ? 'w' : 'b';
  const game = new Game([]);
  const played: LevelEvidence[] = [];
  while (!game.position.outcome && played.length < MOVES) {
    const { fen, turn } = game.position;
    const mine = turn === color;
    const elos = mine ? opponentElos(strength, opponent) : opponentElos(opponent, strength);
    const uci = pickMove((await evaluate({ fen, ...elos })).moves, random);
    if (mine) played.push(await moveEvidence(evaluate, { fen, uci }, opponent));
    game.play(uci);
  }
  const result: LevelResult = {
    ...job,
    opponent,
    items: items.map(({ id }) => id),
    answers,
    moves: played.length,
    fromItems: sum(items.map((item, i) => itemEvidence(item, answers[i] ?? false))),
    fromGame: sum(played),
  };
  return result;
}

const readResults = (): LevelResult[] =>
  existsSync(OUT)
    ? readFileSync(OUT, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as LevelResult)
    : [];

async function main(): Promise<void> {
  const done = new Set(readResults().map(({ seed }) => seed));
  const jobs = (['calibration', 'test'] as const).flatMap((set) =>
    Array.from({ length: PLAYERS * STRENGTHS.length }, (_, i): Job => {
      const strength = STRENGTHS[i % STRENGTHS.length] ?? 600;
      return { set, seed: SEEDS[set] + i, strength };
    }).filter(({ seed }) => !done.has(seed)),
  );
  if (!process.argv.includes('--report')) {
    console.log(`باقي ${jobs.length} لاعب`);
    const one = () =>
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(fileURLToPath(import.meta.url));
        worker.on('error', reject);
        worker.on('exit', () => resolve());
        worker.on('message', (result: LevelResult | null) => {
          if (result) appendFileSync(OUT, `${JSON.stringify(result)}\n`);
          const next = jobs.shift();
          if (jobs.length % 20 === 0) console.log(`باقي ${jobs.length}`);
          if (next) worker.postMessage(next);
          else void worker.terminate();
        });
      });
    await Promise.all(Array.from({ length: availableParallelism() }, one));
  }
  console.log(levelReport(readResults()));
}

if (isMainThread) await main();
else {
  const maia = await loadMaia();
  parentPort?.on('message', async (job: Job) => parentPort?.postMessage(await takeTest(job, maia.evaluate)));
  parentPort?.postMessage(null);
}

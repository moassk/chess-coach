/**
 * يبني بنك مواقف «اعرف مستواي» (src/coach/placement/bank.json) من مباريات floor5، مرة واحدة:
 *   npm run placement:bank              حوالي ربع ساعة
 *   npm run placement:bank -- --pick    يختار من جديد من مرشحي آخر تشغيل
 * 1. الرقعة تختار المواقف التي فيها السؤال، ومحرك التطبيق يعطي الجواب وثاني أفضل.
 * 2. Stockfish الكامل بعمق 18 يؤكد الجواب نفسه والفرق نفسه.
 * 3. Maia يعطي نسبة من يحله عند كل قوة، والأكثر تفريقًا بين القوى يدخل البنك.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import {
  answerGap,
  answerOf,
  CLEAR_GAP,
  isClear,
  skillAsked,
  type PlacementItem,
  type Skill,
} from '../../src/coach/placement/item';
import { LEVELS } from '../../src/engine/maia/levels';
import { opponentElos } from '../../src/engine/pick';
import { replay } from '../../src/engine/replay';
import { Scene } from '../../src/engine/scene';
import { loadFullStockfish, loadStockfish } from '../../tests/engine/stockfish';
import { loadMaia } from '../../tests/maia/node';
import type { GameResult } from '../strength/game';

const SOURCE = 'tools/strength/results/floor5.jsonl';
const OUT = 'src/coach/placement/bank.json';
/** كل ما اجتاز المراحل الثلاث، قبل الاختيار */
const CANDIDATES = 'node_modules/.strength-candidates.json';
/** ثلاثة وثلاثة واثنان في الاختبار، فالبنك 15 اختبارًا بلا تكرار */
const WANTED: Record<Skill, number> = { protect: 45, threats: 45, plan: 30 };
/** حماية القطع كثيرة، فتكفيها أول المباريات */
const GAMES: Record<Skill, number> = { protect: 25, threats: 200, plan: 80 };
const DEEP = { depth: 18, lines: 2 };
const FIRST_MOVE = 5;
/** الجواب عند 600 لا يكون أكيدًا ولا مستحيلًا */
const SOLVED_AT_600 = { least: 0.1, most: 0.85 };
/** الأقوى يحله أكثر بهذا على الأقل، وإلا فهو لا يقيس القوة */
const LEAST_RISE = 0.15;

type Stage = 'find' | 'confirm' | 'solve';
type Candidate = Omit<PlacementItem, 'solves'> & { game: string };

/** المرحلة 1: مواقف مباراة واحدة. */
async function find({ pair, game, moves }: GameResult, engine: Awaited<ReturnType<typeof loadStockfish>>) {
  const found: Candidate[] = [];
  const played = replay(moves.split(' '));
  for (const [ply, { fenAfter, uci }] of played.entries()) {
    const position = new Scene(fenAfter);
    const n = Number(fenAfter.split(' ')[5]);
    const skill = n < FIRST_MOVE ? null : skillAsked(position, n);
    if (!skill || game >= GAMES[skill]) continue;
    const lines = await engine.probe(fenAfter);
    if (!lines || !isClear(skill, fenAfter, lines)) continue;
    const id = `${pair.replace(' ضد ', '-')}-${game}-${ply + 1}`;
    found.push({ id, skill, fen: fenAfter, last: uci, lines, game: `${pair}#${game}` });
  }
  return found;
}

async function work(stage: Stage): Promise<void> {
  const done = (value: unknown) => parentPort?.postMessage(value);
  if (stage === 'find') {
    const engine = await loadStockfish();
    parentPort?.on('message', async (game: GameResult) => done(await find(game, engine)));
  } else if (stage === 'confirm') {
    const engine = await loadFullStockfish();
    parentPort?.on('message', async (item: Candidate) => {
      const lines = (await engine.probe(item.fen, DEEP)) ?? [];
      const agrees = lines[0]?.pv[0] === answerOf(item) && answerGap(lines) >= CLEAR_GAP;
      done(agrees ? [item] : []);
    });
  } else {
    const maia = await loadMaia();
    parentPort?.on('message', async (item: Candidate) => {
      const solves: number[] = [];
      for (const level of LEVELS) {
        const { moves } = await maia.evaluate({ fen: item.fen, ...opponentElos(level, level) });
        const { probability = 0 } = moves.find(({ uci }) => uci === answerOf(item)) ?? {};
        solves.push(Number(probability.toFixed(3)));
      }
      done([{ ...item, solves }]);
    });
  }
  done(null);
}

/** يوزّع المهام على الأنوية، ويرجّع النتائج بترتيب المهام. */
async function runAll<T>(stage: Stage, jobs: readonly unknown[]): Promise<T[]> {
  const results: T[][] = [];
  let next = 0;
  const one = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(fileURLToPath(import.meta.url), { workerData: stage });
      let current = -1;
      worker.on('error', reject);
      worker.on('exit', () => resolve());
      worker.on('message', (value: T[] | null) => {
        if (value) results[current] = value;
        current = next++;
        if (current < jobs.length) worker.postMessage(jobs[current]);
        else void worker.terminate();
        if (current > 0 && current % 100 === 0) console.log(`${stage}: ${current} من ${jobs.length}`);
      });
    });
  await Promise.all(Array.from({ length: availableParallelism() }, one));
  return results.flat();
}

/** كم يفرّق الموقف بين القوى: مجموع معلومات فيشر على القوى كلها. */
export function discrimination({ solves }: Pick<PlacementItem, 'solves'>): number {
  return solves.slice(1, -1).reduce((sum, p, i) => {
    const slope = (solves[i + 2] ?? p) - (solves[i] ?? p);
    return sum + slope ** 2 / Math.max(0.01, p * (1 - p));
  }, 0);
}

type Solved = PlacementItem & { game: string };

/** المراحل الثلاث. تأخذ كل الأنوية. */
async function solveAll(): Promise<Solved[]> {
  const games = readFileSync(SOURCE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as GameResult)
    .filter(({ pair }) => !pair.includes('700'));
  const found = await runAll<Candidate>('find', games);
  const count = (items: readonly { skill: Skill }[]) =>
    Object.keys(WANTED).map((skill) => `${skill} ${items.filter((item) => item.skill === skill).length}`).join('، ');
  console.log('مرشحة:', count(found));
  const confirmed = await runAll<Candidate>('confirm', found);
  console.log('أكدها Stockfish الكامل:', count(confirmed));
  const solved = await runAll<Solved>('solve', confirmed);
  writeFileSync(CANDIDATES, JSON.stringify(solved));
  return solved;
}

async function main(): Promise<void> {
  const solved = process.argv.includes('--pick')
    ? (JSON.parse(readFileSync(CANDIDATES, 'utf8')) as Solved[])
    : await solveAll();

  const bank: PlacementItem[] = [];
  /** الرقعة نفسها تتكرر في افتتاح مباراتين */
  const boards = new Set<string>();
  for (const [skill, wanted] of Object.entries(WANTED) as [Skill, number][]) {
    const used = new Set<string>();
    const best = solved
      .filter((item) => item.skill === skill)
      .filter(({ solves: [at600 = 0] }) => at600 >= SOLVED_AT_600.least && at600 <= SOLVED_AT_600.most)
      .filter(({ solves }) => (solves.at(-1) ?? 0) - (solves[0] ?? 0) >= LEAST_RISE)
      .sort((a, b) => discrimination(b) - discrimination(a) || a.id.localeCompare(b.id));
    for (const { game, ...item } of best) {
      // موقف واحد من كل مباراة لكل مهارة، حتى لا تتكرر الرقعة نفسها
      const board = item.fen.split(' ')[0] ?? '';
      if (used.has(game) || boards.has(board) || used.size >= wanted) continue;
      used.add(game);
      boards.add(board);
      bank.push(item);
    }
    console.log(`${skill}: ${used.size} من ${best.length}`);
  }
  writeFileSync(OUT, `[\n${bank.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`);
}

if (isMainThread) await main();
else await work(workerData as Stage);

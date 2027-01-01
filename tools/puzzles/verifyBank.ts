/**
 * يراجع 150 لغزًا من البنك بـStockfish الكامل: npm run tool -- puzzles/verifyBank [العدد]
 * في كل نقلة لي: هل الحل هو الأفضل عنده، وكم يسبق غيره. والبديل المقبول كش مات في نقلة فقط.
 */
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { readPuzzle, type Puzzle, type PuzzleRow } from '../../src/coach/puzzles/puzzle';
import { winChance } from '../../src/coach/winChance';
import { Game } from '../../src/engine/game';
import { loadFullStockfish } from '../../tests/engine/stockfish';

const DEEP = { depth: 20, lines: 2, nodes: 1_500_000 } as const;
/** فرق فرصة أقل من هذا: نقلتان متقاربتان */
const CLOSE = 5;

interface Checked {
  id: string;
  rating: number;
  theme: string;
  verdict: 'best' | 'close' | 'wrong';
  detail: string;
}

async function check(puzzle: Puzzle, engine: Awaited<ReturnType<typeof loadFullStockfish>>): Promise<Checked> {
  const { id, rating, theme, fen, moves } = puzzle;
  let [verdict, detail]: [Checked['verdict'], string] = ['best', ''];
  for (let ply = 0; ply < moves.length; ply += 2) {
    const uci = moves[ply] ?? '';
    const game = new Game(moves.slice(0, ply), fen);
    const after = new Game(moves.slice(0, ply + 1), fen).position;
    if (after.outcome?.reason === 'checkmate') continue;
    const lines = (await engine.probe(game.position.fen, DEEP)) ?? [];
    const [best, second] = lines;
    if (!best || best.pv[0] === uci) continue;
    const own = lines.find(({ pv }) => pv[0] === uci);
    // خارج أول نقلتين: نقيسها وحدها
    const [reply] = own ? [] : ((await engine.probe(after.fen, DEEP)) ?? []);
    const mine = own ? winChance(own.score) : reply ? 100 - winChance(reply.score) : 0;
    const gap = winChance(best.score) - mine;
    if (verdict !== 'wrong') verdict = gap < CLOSE ? 'close' : 'wrong';
    detail += ` ${ply / 2 + 1}: ${uci} والمحرك ${best.pv[0]} بفرق ${gap.toFixed(1)}% (${JSON.stringify(best.score)} ${JSON.stringify(second?.score)})`;
  }
  return { id, rating, theme, verdict, detail };
}

if (isMainThread) {
  const rows = JSON.parse(readFileSync('src/coach/puzzles/bank.json', 'utf8')) as PuzzleRow[];
  const count = Number(process.argv[2] ?? 150);
  // على مسافات متساوية، فتشمل كل المستويات والأنواع
  const sample = Array.from({ length: count }, (_, i) => rows[Math.floor(((i + 0.5) * rows.length) / count)] as PuzzleRow);
  const threads = Math.min(4, availableParallelism());
  const parts = Array.from({ length: threads }, (_, i) => sample.filter((__, at) => at % threads === i));
  const results = (
    await Promise.all(
      parts.map(
        (part) =>
          new Promise<Checked[]>((resolve, reject) => {
            const worker = new Worker(new URL(import.meta.url), { workerData: part });
            worker.once('message', resolve);
            worker.once('error', reject);
          }),
      ),
    )
  ).flat();
  const total = (verdict: string) => results.filter((one) => one.verdict === verdict).length;
  console.log(`راجعت ${results.length}: الحل هو الأفضل ${total('best')}، وقريب منه ${total('close')}، وغيره أقوى ${total('wrong')}.`);
  for (const { id, rating, theme, verdict, detail } of results) if (verdict !== 'best') console.log(verdict, id, rating, theme, detail);
  process.exit(0);
} else {
  const engine = await loadFullStockfish();
  const found: Checked[] = [];
  for (const row of workerData as PuzzleRow[]) found.push(await check(readPuzzle(row), engine));
  parentPort?.postMessage(found);
}

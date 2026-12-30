/**
 * كم خطأ يصير تمرينًا، وكم يُستبعد ولماذا، ومراجعة 30 منها بـStockfish الكامل: npm run drills:measure
 * على مباريات المستخدم الثلاث، و40 مباراة آلية (npm run drills:games) كل واحدة مرة لكل لون.
 */
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { hasMateInOne } from '../../src/coach/classify';
import { DEEPER_LIMIT, isDoubtful, judgeAnswer, judgeDeeper } from '../../src/coach/drills/judge';
import { gameMistakes, type GameMistake } from '../../src/coach/drills/mistakes';
import type { Side } from '../../src/coach/moves';
import { winChance } from '../../src/coach/winChance';
import { replay, sanOf } from '../../src/engine/replay';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { loadFullStockfish, loadStockfish } from '../../tests/engine/stockfish';
import { linesOf, USER_A, USER_B, USER_C } from '../../tests/games';
import { readAnalyzed } from './games';

interface Job {
  set: 'user' | 'auto';
  name: string;
  moves: readonly string[];
  lines: readonly PositionLines[];
  side: Side;
}
interface Found extends GameMistake {
  set: Job['set'];
  name: string;
  side: Side;
  fen: string;
  san: string;
  uci: string;
  before: PositionLines;
}
/** المحرك الأعمق، 6 نقلات */
const DEEP = { depth: 18, lines: 6 } as const;
const SAMPLE = 30;

function jobs(): Job[] {
  const user = [USER_A, USER_B, USER_C].map(
    (game, i): Job => ({ set: 'user', name: 'أبج'.charAt(i), moves: game.moves, lines: linesOf(game), side: game.playerColor }),
  );
  const auto = readAnalyzed().flatMap(({ pair, game, moves, lines }) =>
    (['w', 'b'] as const).map((side): Job => ({ set: 'auto', name: `${pair} رقم ${game}`, moves, lines, side })),
  );
  return [...user, ...auto];
}

function find({ set, name, moves, lines, side }: Job): Found[] {
  const played = replay(moves);
  return gameMistakes(moves, lines, side).map((mistake) => {
    const { fenBefore: fen, san, uci } = played[mistake.ply] as (typeof played)[number];
    return { ...mistake, set, name, side, fen, san, uci, before: lines[mistake.ply] ?? [] };
  });
}

let engines: Promise<[full: UciEngine, app: UciEngine]> | null = null;
const loadEngines = () => (engines ??= loadFullStockfish().then(async (full) => [full, await loadStockfish()]));

/** يقارن جواب التطبيق بالمحرك الأعمق، وحكمه على أفضل 6 نقلات عنده. */
async function check({ fen, uci, san, before, name, side, ply, kind }: Found): Promise<string> {
  const [full, app] = await loadEngines();
  const deep = await full.probe(fen, DEEP);
  const [first] = deep ?? [];
  if (!deep || !first) return 'لا جواب';
  const chance = winChance(first.score);
  const lossOf = (move: string) => {
    const line = deep.find(({ pv }) => pv[0] === move);
    return line ? chance - winChance(line.score) : null;
  };
  const answer = before[0]?.pv[0] ?? '';
  const verdicts: string[] = [];
  const unfair = { before: 0, after: 0 };
  const lenient = { before: 0, after: 0 };
  const times: number[] = [];
  let wrong = 0;
  for (const { pv } of deep) {
    const move = pv[0] as string;
    const next = replay([move], fen)[0]?.fenAfter ?? '';
    const answered = { fen, uci: move, before, after: await app.probe(next), played: [uci] };
    const quick = judgeAnswer(answered);
    let said = quick;
    if (isDoubtful(answered)) {
      const start = performance.now();
      const afterBest = await app.probe(replay([answer], fen)[0]?.fenAfter ?? '', DEEPER_LIMIT);
      said = judgeDeeper(answered, afterBest ?? [], (await app.probe(next, DEEPER_LIMIT)) ?? []);
      times.push(Math.round(performance.now() - start));
    }
    const loss = lossOf(move) ?? 0;
    const isUnfair = (one: string) => one === 'wrong' && loss < 1 && move !== uci && !hasMateInOne(fen, before);
    if (isUnfair(quick)) unfair.before += 1;
    if (isUnfair(said)) unfair.after += 1;
    if (quick === 'right' && loss >= 10) lenient.before += 1;
    if (said === 'right' && loss >= 10) lenient.after += 1;
    // قريب من الحد ليس خلافًا
    if ((said === 'right' && loss >= 10) || (said === 'wrong' && loss < 1 && move !== uci)) wrong += 1;
    verdicts.push(`${sanOf(fen, move)} ${loss.toFixed(0)}${quick === 'right' ? '✓' : '✗'}${said === quick ? '' : said === 'right' ? '←✓' : '←✗'}`);
  }
  const answerLoss = lossOf(answer);
  const playedLoss = lossOf(uci);
  const isRight = answerLoss !== null && answerLoss < 5;
  const isClear = playedLoss === null || playedLoss >= 5;
  return [
    `ظلم ${unfair.before}>${unfair.after} تساهل ${lenient.before}>${lenient.after} زمن ${times.join('+') || '-'}`,
    `${isRight ? 'صحيح' : 'خلاف'}|${isClear ? 'واضح' : 'غير واضح'}|${wrong}`,
    `${name}، ${side === 'w' ? 'أبيض' : 'أسود'}، ${Math.floor(ply / 2) + 1}`,
    `لعب ${san} (${playedLoss === null ? 'أبعد من 6' : playedLoss.toFixed(0)})، الجواب ${sanOf(fen, answer)} (${answerLoss?.toFixed(0) ?? 'أبعد من 6'})`,
    kind ?? 'فرق',
    verdicts.join('، '),
    fen,
  ].join(' | ');
}

/** قسمة على كل المعالجات. */
function spread<Out>(kind: string, parts: number[]): Promise<Out[]> {
  const left = [...parts];
  const out: Out[] = [];
  const one = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(fileURLToPath(import.meta.url), { workerData: kind });
      worker.on('error', reject);
      worker.on('exit', () => resolve());
      worker.on('message', (result: Out | null) => {
        if (result) out.push(result);
        const next = left.shift();
        if (next === undefined) void worker.terminate();
        else worker.postMessage(next);
      });
    });
  return Promise.all(Array.from({ length: Number(process.env.THREADS) || availableParallelism() }, one)).then(() => out);
}

const count = <T>(items: readonly T[], test: (item: T) => boolean) => items.filter(test).length;

async function main(): Promise<void> {
  const parts = await spread<Found[]>('find', [...jobs().keys()]);
  const found = parts.flat().sort((a, b) => a.name.localeCompare(b.name) || a.ply - b.ply || a.side.localeCompare(b.side));
  for (const set of ['user', 'auto'] as const) {
    const mine = found.filter((one) => one.set === set);
    const ok = mine.filter(({ fit }) => fit === 'ok');
    console.log(
      `${set}: ${mine.length} خطأ، تمرين ${ok.length} (مواقف مختلفة ${new Set(ok.map(({ key }) => key)).size})، ` +
        `فرصتك أقل من 5%: ${count(mine, ({ fit }) => fit === 'hopeless')}، جوابه غير واضح: ${count(mine, ({ fit }) => fit === 'unclear')}، ` +
        `بسبب مثبت ${count(ok, ({ kind }) => kind !== null)}`,
    );
  }
  const drills = found.filter(({ fit }) => fit === 'ok');
  const every = drills.length / SAMPLE;
  const picked = Array.from({ length: SAMPLE }, (_, i) => drills.indexOf(drills[Math.floor(i * every)] as Found));
  for (const line of (await spread<string>(`check:${JSON.stringify(picked.map((i) => drills[i]))}`, [...picked.keys()])).sort()) {
    console.log(line);
  }
}

if (isMainThread) await main();
else {
  const kind = String(workerData);
  const all = kind === 'find' ? jobs() : [];
  const picked = kind.startsWith('check:') ? (JSON.parse(kind.slice(6)) as Found[]) : [];
  parentPort?.on('message', async (i: number) => {
    parentPort?.postMessage(kind === 'find' ? find(all[i] as Job) : await check(picked[i] as Found));
  });
  parentPort?.postMessage(null);
}

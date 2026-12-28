/**
 * يقيس القوة بمباريات آلية بين Maia وMaia. على الكمبيوتر فقط، ولا يدخل الموقع.
 *   npm run measure -- calibrated              الترتيب، 200 مباراة لكل زوج
 *   npm run measure -- calibrated --games 10   عدد أقل
 *   npm run measure -- calibrated --report     الجدول من النتائج المحفوظة، بدون لعب
 *   npm run measure -- order --report          ما قيس قبل دالة القوة (وfloor لأثر الحد)
 * خيارات: --workers عدد الأنوية، و--out ملف النتائج.
 * إذا انقطع فأعد الأمر نفسه، ويكمل من آخر مباراة محفوظة.
 */
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { loadMaia } from '../../tests/maia/node';
import { playGame, type GameResult } from './game';
import { PLANS, type Pairing } from './plan';
import { reportText } from './report';
import { ResultStore } from './store';

interface Job {
  pairing: Pairing;
  game: number;
}

async function work(): Promise<void> {
  const maia = await loadMaia();
  parentPort?.on('message', async (job: Job) => {
    parentPort?.postMessage(await playGame(maia.evaluate, job.pairing, job.game));
  });
  parentPort?.postMessage(null);
}

/** يوزّع المباريات على الأنوية. كل خيط يطلب التالية لما يخلص. */
function playAll(jobs: Job[], workers: number, onResult: (result: GameResult) => void) {
  const one = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(fileURLToPath(import.meta.url));
      worker.on('error', reject);
      worker.on('exit', () => resolve());
      worker.on('message', (result: GameResult | null) => {
        if (result) onResult(result);
        const next = jobs.shift();
        if (next) worker.postMessage(next);
        else void worker.terminate();
      });
    });
  return Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, one));
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      games: { type: 'string', default: '200' },
      workers: { type: 'string', default: String(availableParallelism()) },
      out: { type: 'string' },
      report: { type: 'boolean', default: false },
    },
  });
  const name = positionals[0] ?? '';
  const plan = PLANS[name];
  const games = Number(values.games);
  const workers = Number(values.workers);
  if (!plan) throw new Error(`اختر قياسًا: ${Object.keys(PLANS).join(' أو ')}`);
  // زوجي حتى تتساوى الألوان
  if (!(games > 0 && games % 2 === 0)) throw new Error('عدد المباريات لازم يكون زوجيًا');
  if (!(workers >= 1)) throw new Error('عدد الأنوية غير صحيح');

  if (!values.report && plan.some(({ archived }) => archived)) {
    throw new Error(`«${name}» قيس قبل دالة القوة ولا يُعاد. أضف --report لجدوله`);
  }

  const store = new ResultStore(values.out ?? `tools/strength/results/${name}.jsonl`, plan);
  if (!values.report) {
    // مباراة من كل زوج بالدور، فالنتائج الناقصة متوازنة بين الأزواج
    const jobs = Array.from({ length: games }, (_, game) => game)
      .flatMap((game) => plan.map((pairing) => ({ pairing, game })))
      .filter(({ pairing, game }) => !store.has(pairing.id, game));
    const total = jobs.length;
    console.log(`باقي ${total} مباراة من ${games * plan.length}، على ${workers} أنوية`);
    const started = performance.now();
    let done = 0;
    await playAll(jobs, workers, (result) => {
      store.add(result);
      done += 1;
      if (done % 20 !== 0 && done !== total) return;
      const minutes = (performance.now() - started) / 60_000;
      const left = (minutes / done) * (total - done);
      console.log(`${done}/${total}، ${minutes.toFixed(1)} دقيقة، والباقي حوالي ${left.toFixed(1)}`);
    });
  }
  console.log(reportText(plan, (id) => store.of(id)));
}

await (isMainThread ? main() : work());

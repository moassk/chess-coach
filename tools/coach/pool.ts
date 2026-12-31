import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

/** يقسم الشغل على المعالجات. url ملف الأداة نفسه، وrun ما يعمله كل عامل، والنتائج بترتيب الأجزاء. */
export async function spread<In, Out>(url: string, run: (part: In) => Promise<Out>, main: (map: (parts: readonly In[]) => Promise<Out[]>) => Promise<void>): Promise<void> {
  if (!isMainThread) {
    parentPort?.on('message', async ({ i, part }: { i: number; part: In }) => {
      parentPort?.postMessage({ i, out: await run(part) });
    });
    parentPort?.postMessage(null);
    return;
  }
  void workerData;
  await main(async (parts) => {
    const out: Out[] = [];
    const left = [...parts.entries()];
    const one = () =>
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL(url));
        worker.on('error', reject);
        worker.on('exit', () => resolve());
        worker.on('message', (done: { i: number; out: Out } | null) => {
          if (done) out[done.i] = done.out;
          const next = left.shift();
          if (next) worker.postMessage({ i: next[0], part: next[1] });
          else void worker.terminate();
        });
      });
    await Promise.all(Array.from({ length: Math.min(parts.length, availableParallelism()) }, one));
    return out;
  });
}

/**
 * خطة نص الجيم: كم موقفًا خرجت له، وتوزيع أنواعها، ومراجعة 40 منها بـStockfish الكامل: npm run tool -- coach/plans
 * المواقف: نهاية الافتتاح في كل مباراة، ثم كل 5 نقلات بعدها إذا كان الموقف هاديًا.
 */
import { isCalm, moveNumber, openingEnd } from '../../src/coach/plan/calm';
import { findPlans, type Plan } from '../../src/coach/plan/find';
import { PLAN_WORDS, planText } from '../../src/coach/plan/words';
import { winChance } from '../../src/coach/winChance';
import { replay, sanOf } from '../../src/engine/replay';
import { Scene } from '../../src/engine/scene';
import { WIDE_LIMIT } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { loadFullStockfish, loadStockfish } from '../../tests/engine/stockfish';
import { jobs } from './jobs';
import { spread } from './pool';

interface Position {
  set: string;
  name: string;
  side: string;
  n: number;
  fen: string;
  first: boolean;
}
type Part = { find: Position } | { check: Position & { uci: string } };
type Found = Position & { plan: Plan | null; kinds: string[]; ms: number };

const engines: { lite?: Promise<UciEngine>; full?: Promise<UciEngine> } = {};

async function run(part: Part): Promise<unknown> {
  if ('find' in part) {
    const engine = await (engines.lite ??= loadStockfish());
    const start = performance.now();
    const plans = findPlans(new Scene(part.find.fen), (await engine.probe(part.find.fen, WIDE_LIMIT)) ?? []);
    return { ...part.find, plan: plans[0] ?? null, kinds: plans.map(({ goal }) => goal.kind), ms: performance.now() - start };
  }
  const engine = await (engines.full ??= loadFullStockfish());
  const { fen, uci } = part.check;
  const [best] = (await engine.probe(fen, { depth: 18, lines: 1 })) ?? [];
  if (!best || best.pv[0] === uci) return 0;
  const [after] = (await engine.probe(new Scene(fen).after(uci)?.fen ?? '', { depth: 17, lines: 1 })) ?? [];
  return winChance(best.score) - (100 - winChance(after?.score ?? { mate: 1 }));
}

const SAMPLE = Number(process.argv[2] ?? 40);

await spread<Part, unknown>(import.meta.url, run, async (map) => {
  const positions = jobs().flatMap(({ set, name, moves, side }): Position[] => {
    const end = openingEnd(moves, side);
    if (end === null) return [];
    const played = replay(moves);
    return played.flatMap(({ fenBefore: fen }, ply): Position[] => {
      if (ply < end || (ply - end) % 10 !== 0 || !isCalm(new Scene(fen))) return [];
      return [{ set, name, side, n: moveNumber(ply), fen, first: ply === end }];
    });
  });
  const found = (await map(positions.map((find) => ({ find })))) as Found[];
  const share = (all: Found[]) => `${all.filter(({ plan }) => plan).length} من ${all.length}`;
  console.log(`مباريات وصلت نهاية الافتتاح: ${positions.filter(({ first }) => first).length} من ${jobs().length}`);
  console.log(`خطة عند نهاية الافتتاح: ${share(found.filter(({ first }) => first))}، وبعدها: ${share(found.filter(({ first }) => !first))}`);
  console.log(`مباريات المستخدم: ${share(found.filter(({ set }) => set === 'user'))}`);
  const kinds = new Map<string, number>();
  for (const { plan } of found) if (plan) kinds.set(plan.goal.kind, (kinds.get(plan.goal.kind) ?? 0) + 1);
  console.log('الأنواع:', Object.fromEntries([...kinds].sort((a, b) => b[1] - a[1])));
  const times = found.map(({ ms }) => ms).sort((a, b) => a - b);
  console.log(`زمن التحليل: الوسيط ${times[times.length >> 1]?.toFixed(0)}، والأبطأ ${times.at(-1)?.toFixed(0)} مللي ثانية`);
  const planned = found.flatMap((one) => (one.plan ? [{ ...one, plan: one.plan }] : []));
  const step = Math.max(1, planned.length / SAMPLE);
  const picked = Array.from({ length: Math.min(SAMPLE, planned.length) }, (_, i) => planned[Math.floor(i * step)]!);
  const losses = (await map(picked.map((one) => ({ check: { ...one, uci: one.plan.uci } })))) as number[];
  const good = losses.filter((loss) => loss < 5).length;
  console.log(`ضمن 5% عند المحرك الكامل: ${good} من ${picked.length} (${((100 * good) / picked.length).toFixed(1)}%)`);
  for (const [i, { name, side, n, fen, plan }] of picked.entries()) {
    console.log(`${losses[i]?.toFixed(1)}% | ${name} ${side} ${n} | ${planText(plan.goal)} | ${PLAN_WORDS.line(plan.goal)} | ${sanOf(fen, plan.uci)} | ${fen}`);
  }
});

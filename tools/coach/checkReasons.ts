/**
 * يراجع 40 سببًا جديدًا بـStockfish الكامل، على 240 مباراة إضافية (coach/moreGames) ومعها الأربعون: npm run tool -- coach/checkReasons
 * الجديد: ما يعطيه losses.ts وحده، أي ما كان «بلا سبب» قبله.
 */
import { gameMistakes } from '../../src/coach/drills/mistakes';
import { explainMistake, reasonInLine } from '../../src/coach/explain';
import { factsOf, follow } from '../../src/coach/facts';
import type { MistakeReason } from '../../src/coach/findings';
import { lostPiece } from '../../src/coach/losses';
import { winChance } from '../../src/coach/winChance';
import { replay, sanOf } from '../../src/engine/replay';
import { Scene } from '../../src/engine/scene';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { loadFullStockfish } from '../../tests/engine/stockfish';
import { jobs, moreJobs, type Job } from './jobs';
import { spread } from './pool';

interface New { id: string; fen: string; uci: string; before: PositionLines; after: PositionLines; reason: MistakeReason; text: string }
type Part = { find: number } | { check: New };
const all = [...jobs().filter(({ set }) => set === 'auto'), ...moreJobs()];
let engine: Promise<UciEngine> | null = null;

function find(i: number): New[] {
  const { name, moves, lines, side } = all[i] as Job;
  const played = replay(moves);
  return gameMistakes(moves, lines, side).flatMap(({ ply, kind }): New[] => {
    const { fenBefore: fen, uci } = played[ply] as (typeof played)[number];
    const input = { fenBefore: fen, uci, before: lines[ply] ?? [], after: lines[ply + 1] ?? [] };
    const facts = factsOf(input);
    // ما أثبته خط المحرك كان له سبب من قبل: ليس جديدًا
    const reason = facts && !reasonInLine(facts) ? lostPiece(facts) : null;
    const said = explainMistake(input);
    if (!reason || !said || reason.kind !== kind) return [];
    return [{ id: `${name} ${side} ${Math.floor(ply / 2) + 1}`, fen, ...input, reason, text: said.text }];
  });
}

const san = (fen: string, pv: readonly string[]) => replay(pv, fen).map((move) => move.san).join(' ');

async function check({ id, fen, uci, reason, text, after: quick }: New): Promise<string> {
  const full = await (engine ??= loadFullStockfish());
  const scene = new Scene(fen);
  const next = scene.after(uci) as Scene;
  const best = ((await full.probe(fen, { depth: 18, lines: 1 })) ?? [])[0]!;
  const replies = (await full.probe(next.fen, { depth: 18, lines: 4 })) ?? [];
  const [strongest] = replies;
  const claimed = quick[0]?.pv[0] ?? '';
  const line = replies.find(({ pv }) => pv[0] === claimed);
  // الرد الذي نذكره قوي عند المحرك الكامل أيضًا، والنقلة خطأ فعلًا
  const close = !!line && !!strongest && winChance(strongest.score) - winChance(line.score) < 5;
  const drop = strongest ? winChance(best.score) - (100 - winChance(strongest.score)) : 0;
  const lost = 'lost' in reason ? reason.lost : null;
  const story = line && follow(next, line.pv, scene.turn, scene.balance(scene.turn));
  const isTaken = !lost || (story?.takenAt.has(lost.square) ?? false);
  const verdict = close && isTaken ? 'يؤكده' : 'راجعه';
  return `${verdict} | نزول ${drop.toFixed(0)}% | ${id} | ${reason.kind} | ${text} | لعب ${sanOf(fen, uci)} ثم ${line ? san(next.fen, line.pv) : `(غيره: ${san(next.fen, strongest?.pv ?? [])})`} | الأفضل ${san(fen, best.pv)} | ${fen}`;
}

const SAMPLE = Number(process.argv[2] ?? 40);
await spread<Part, New[] | string>(import.meta.url, async (part) => ('find' in part ? find(part.find) : check(part.check)), async (map) => {
  const found = ((await map([...all.keys()].map((i) => ({ find: i })))) as New[][]).flat();
  const kinds = new Map<string, number>();
  for (const { reason } of found) kinds.set(reason.kind, (kinds.get(reason.kind) ?? 0) + 1);
  console.log(`${all.length / 2} مباراة، أسباب جديدة ${found.length}:`, Object.fromEntries(kinds));
  const step = Math.max(1, found.length / SAMPLE);
  const picked = Array.from({ length: Math.min(SAMPLE, found.length) }, (_, i) => found[Math.floor(i * step)]!);
  const checked = (await map(picked.map((one) => ({ check: one })))) as string[];
  console.log(`يؤكدها المحرك الكامل: ${checked.filter((text) => text.startsWith('يؤكده')).length} من ${checked.length}`);
  for (const text of checked) console.log(text);
});

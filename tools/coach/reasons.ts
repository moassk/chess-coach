/**
 * كم خطأ له سبب مثبت، على مباريات المستخدم الثلاث و40 مباراة آلية، من التحليل المحفوظ بلا محرك:
 * npm run tool -- coach/reasons           العدد والأنواع
 * npm run tool -- coach/reasons none 40   أمثلة بلا سبب
 */
import { writeFileSync } from 'node:fs';
import { gameMistakes, type GameMistake } from '../../src/coach/drills/mistakes';
import { explainMistake } from '../../src/coach/explain';
import { factsOf } from '../../src/coach/facts';
import { replay, sanOf } from '../../src/engine/replay';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { jobs, type Job } from './jobs';
import { spread } from './pool';

export interface Reasoned extends GameMistake {
  id: string;
  set: Job['set'];
  fen: string;
  uci: string;
  before: PositionLines;
  after: PositionLines;
  text: string;
}

const all = jobs();
const find = async (i: number): Promise<Reasoned[]> => {
  const { set, name, moves, lines, side } = all[i] as Job;
  const played = replay(moves);
  return gameMistakes(moves, lines, side).map((mistake) => {
    const { fenBefore: fen, uci } = played[mistake.ply] as (typeof played)[number];
    const [before, after] = [lines[mistake.ply] ?? [], lines[mistake.ply + 1] ?? []];
    const text = explainMistake({ fenBefore: fen, uci, before, after })?.text ?? '';
    return { ...mistake, id: `${name} ${side} ${mistake.ply}`, set, fen, uci, before, after, text };
  });
};

const [mode = 'count', size = '40'] = process.argv.slice(2);
const pvText = (fen: string, line: PositionLines[number] | undefined) => {
  if (!line) return '-';
  const score = 'mate' in line.score ? `#${line.score.mate}` : (line.score.cp / 100).toFixed(1);
  return `${score} ${replay(line.pv, fen).map(({ san }) => san).join(' ')}`;
};

await spread<number, Reasoned[]>(import.meta.url, find, async (map) => {
  const found = (await map([...all.keys()])).flat();
  for (const set of ['user', 'auto'] as const) {
    const mine = found.filter((one) => one.set === set);
    const proven = mine.filter(({ kind }) => kind !== null).length;
    console.log(`${set}: ${mine.length} خطأ، بسبب مثبت ${proven} (${((100 * proven) / mine.length).toFixed(1)}%)، بلا سبب ${mine.length - proven}`);
  }
  const kinds = new Map<string, number>();
  for (const { kind } of found) kinds.set(kind ?? 'بلا سبب', (kinds.get(kind ?? 'بلا سبب') ?? 0) + 1);
  console.log(Object.fromEntries([...kinds].sort((a, b) => b[1] - a[1])));
  writeFileSync(`node_modules/.drills/reasons-${mode === 'save' ? size : 'last'}.json`, JSON.stringify(found));
  if (mode !== 'none') return;
  const none = found.filter(({ kind }) => kind === null);
  for (const one of none.slice(0, Number(size))) {
    const facts = factsOf({ fenBefore: one.fen, uci: one.uci, before: one.before, after: one.after });
    const next = replay([one.uci], one.fen)[0]?.fenAfter ?? '';
    console.log(`\n${one.id} ${one.label} خسارة ${one.loss.toFixed(0)}% مكسب الأفضل ${facts?.bestGain} مكسب نقلتك ${facts?.playedGain}\n${one.fen}\n  لعب ${sanOf(one.fen, one.uci)}: ${pvText(next, one.after[0])}\n  الأفضل: ${pvText(one.fen, one.before[0])}\n  ${one.text}`);
  }
});

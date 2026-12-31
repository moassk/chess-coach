/** كلام «لماذا نجح» على البنك كله: npm run tool -- puzzles/whyStats [كم مثال لكل نوع] */
import { readFileSync } from 'node:fs';
import { readPuzzle, type PuzzleRow } from '../../src/coach/puzzles/puzzle';
import { whyWorks } from '../../src/coach/puzzles/why';

const bank = (JSON.parse(readFileSync('src/coach/puzzles/bank.json', 'utf8')) as PuzzleRow[]).map(readPuzzle);
const shape = (text: string) => text.replace(/[a-h][1-8]/g, '□').replace(/(ملك|وزير|قلعت|فيل|حصان|بيدق)(ي|ك)/g, '■$2').replace(/ال(ملك|وزير|قلعة|فيل|حصان|بيدق)/g, '■');
const kinds = new Map<string, { count: number; example: string }>();
const samples = Number(process.argv[2] ?? 0);
for (const puzzle of bank) {
  const text = whyWorks(puzzle);
  const key = `${puzzle.theme} | ${shape(text)}`;
  const known = kinds.get(key) ?? { count: 0, example: `${puzzle.id} ${text}` };
  kinds.set(key, { ...known, count: known.count + 1 });
}
for (const [key, { count, example }] of [...kinds].sort((a, b) => a[0].split(' ')[0]!.localeCompare(b[0].split(' ')[0]!) || b[1].count - a[1].count)) {
  console.log(count, key, samples ? `— ${example}` : '');
}

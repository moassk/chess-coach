/**
 * يفحص كل نقلة لي في الافتتاحيات بـStockfish الكامل، ويكتب src/coach/openings/checked.json: npm run tool -- coach/openings
 * لكل موقف لي: النقلات القريبة من الأفضل (أقل من 5%)، وأفضل خطين. منه يعرف الدرس «زينة» من «أضعف» بلا محرك.
 */
import { writeFileSync } from 'node:fs';
import { positionKey } from '../../src/coach/drills/mistakes';
import { follow } from '../../src/coach/facts';
import { OPENINGS } from '../../src/coach/openings/book';
import { movesOf } from '../../src/coach/openings/lines';
import { winChance } from '../../src/coach/winChance';
import { sanOf } from '../../src/engine/replay';
import { Scene } from '../../src/engine/scene';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { loadFullStockfish } from '../../tests/engine/stockfish';
import { spread } from './pool';

/** بعدها يقدر الخصم ياخذ بيدقًا ويكسبه على الرقعة. */
const leavesPawn = (scene: Scene, uci: string) => {
  const after = scene.after(uci);
  return after?.pieces(scene.turn).some(({ kind, square }) => kind === 'p' && after.exchange(square) > 0) ?? false;
};

let engine: Promise<UciEngine> | null = null;
const probe = async (fen: string): Promise<PositionLines> => {
  engine ??= loadFullStockfish();
  return (await (await engine).probe(fen, { depth: 16, lines: new Scene(fen).replies().length })) ?? [];
};

await spread<string, PositionLines>(import.meta.url, probe, async (map) => {
  const books = OPENINGS.flatMap((opening) =>
    opening.lines.flatMap((line) => movesOf(line, opening.side).filter(({ isMine }) => isMine).map((move) => ({ ...move, line: line.id }))),
  );
  const fens = [...new Map(books.map(({ fen }) => [positionKey(fen), fen])).values()];
  const answers = await map(fens);
  const checked: Record<string, { good: string[]; costs: string[]; best: PositionLines }> = {};
  let bad = 0;
  for (const [i, fen] of fens.entries()) {
    const lines = answers[i] ?? [];
    const chance = winChance(lines[0]!.score);
    const loss = (uci: string) => chance - winChance(lines.find(({ pv }) => pv[0] === uci)?.score ?? { mate: -1 });
    const good = lines.filter(({ score }) => chance - winChance(score) < 5).map(({ pv }) => pv[0] as string);
    // قريبة من الأفضل، لكن بعدها بيدق يُؤكل بلا رد ولا يرجع في الخط: مثل 2...Nf6 ضد الوزير
    const scene = new Scene(fen);
    const costs = lines
      .filter(({ pv }) => good.includes(pv[0] as string))
      .filter(({ pv }) => (follow(scene, pv, scene.turn, scene.balance(scene.turn)).gain ?? 0) < 0)
      .filter(({ pv }) => leavesPawn(scene, pv[0] as string))
      .map(({ pv }) => pv[0] as string);
    checked[positionKey(fen)] = { good, costs, best: lines.slice(0, 2).map(({ score, pv }) => ({ score, pv: pv.slice(0, 8) })) };
    for (const uci of new Set(books.filter((book) => positionKey(book.fen) === positionKey(fen)).map((book) => book.uci))) {
      const name = books.find((book) => book.uci === uci && positionKey(book.fen) === positionKey(fen))!;
      if (loss(uci) >= 5) bad += 1;
      console.log(`${loss(uci) >= 5 ? '✗' : '✓'} ${loss(uci).toFixed(1)}% ${name.line}: ${name.san} (الأفضل ${sanOf(fen, lines[0]!.pv[0]!)}، فرصتك ${chance.toFixed(0)}%، المقبولة ${good.length}${costs.length > 0 ? `، ومنها بثمن: ${costs.map((one) => sanOf(fen, one)).join(' ')}` : ''})`);
    }
  }
  console.log(`${fens.length} موقفًا، خارج 5%: ${bad}`);
  writeFileSync('src/coach/openings/checked.json', `${JSON.stringify(checked, null, 1)}\n`);
});

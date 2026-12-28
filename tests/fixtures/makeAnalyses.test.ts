import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { GAME_LINES } from '../games';
import { analyzeGame } from '../engine/stockfish';

/** يولّد tests/fixtures/analyses.json بالمحرك الحقيقي: npx vitest run -c vitest.fixtures.config.ts */
it('يكتب التحليلات', { timeout: 120_000 }, async () => {
  const entries = Object.entries(GAME_LINES);
  const analyses: Record<string, unknown> = {};
  for (const [name, moves] of entries) analyses[name] = await analyzeGame(moves);
  const text = Object.entries(analyses).map(([name, lines]) => {
    const rows = (lines as unknown[]).map((line) => `    ${JSON.stringify(line)}`);
    return `  ${JSON.stringify(name)}: [\n${rows.join(',\n')}\n  ]`;
  });
  writeFileSync('tests/fixtures/analyses.json', `{\n${text.join(',\n')}\n}\n`);
});

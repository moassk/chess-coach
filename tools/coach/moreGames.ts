/**
 * يحلل مباريات آلية إضافية لمراجعة الأسباب الجديدة: npm run tool -- coach/moreGames
 * 48 من كل زوج في floor5، من 76 إلى 123، غير الأربعين التي قيس عليها ولم تُبنَ عليها القوالب.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { analyzeGame, loadStockfish } from '../../tests/engine/stockfish';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import type { GameResult } from '../strength/game';
import type { AnalyzedGame } from '../drills/games';
import { MORE_GAMES } from './jobs';
import { spread } from './pool';

const PAIRS = [800, 1000, 1200, 1400, 1600].map((high) => `${high} ضد ${high - 200}`);
let engine: Promise<UciEngine> | null = null;

await spread<GameResult, AnalyzedGame>(
  import.meta.url,
  async ({ pair, game, moves }) => ({ pair, game, moves: moves.split(' '), lines: await analyzeGame(moves.split(' '), await (engine ??= loadStockfish())) }),
  async (map) => {
    const games = readFileSync('tools/strength/results/floor5.jsonl', 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as GameResult)
      .filter(({ pair, game }) => PAIRS.includes(pair) && game >= 76 && game <= 123);
    const known = existsSync(MORE_GAMES) ? (JSON.parse(readFileSync(MORE_GAMES, 'utf8')) as AnalyzedGame[]) : [];
    const left = games.filter(({ pair, game }) => !known.some((one) => one.pair === pair && one.game === game));
    writeFileSync(MORE_GAMES, JSON.stringify([...known, ...(await map(left))]));
    console.log(`${games.length} مباراة، منها ${left.length} الآن`);
  },
);

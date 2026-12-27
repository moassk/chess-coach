import { mkdirSync, writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../../src/engine/game';
import type { MaiaSession } from '../../src/engine/maia/session';
import { opponentElos, pickMove, seededRandom } from '../../src/engine/pick';
import { loadMaia } from './node';

/** قوة الأبيض وقوة الأسود في كل مباراة، تغطي المدى من 600 إلى 1600. */
const PAIRINGS = [
  [600, 600],
  [700, 700],
  [800, 700],
  [700, 900],
  [1000, 1000],
  [1200, 800],
  [900, 1300],
  [1400, 1400],
  [1600, 1000],
  [1600, 1600],
] as const;
export const GAMES = 20;

/** مباراة كاملة من البداية إلى النهاية، بنفس طريقة الاختيار في التطبيق. */
async function playGame(maia: MaiaSession, number: number) {
  const [white, black] = PAIRINGS[number % PAIRINGS.length] ?? [700, 700];
  const random = seededRandom(1000 + number);
  const game = new Game();
  const moves: string[] = [];
  while (!game.position.outcome) {
    const { fen, turn, legal } = game.position;
    const [mine, theirs] = turn === 'w' ? [white, black] : [black, white];
    const result = await maia.evaluate({ fen, ...opponentElos(mine, theirs) });
    const uci = pickMove(result.moves, random);
    expect(legal.map((move) => move.uci)).toContain(uci);
    game.play(uci);
    moves.push(uci);
  }
  return { number, white, black, outcome: game.position.outcome, moves };
}

/** المباريات مقسومة على ملفات لتعمل على أكثر من معالج. النتائج في test-results/selfplay. */
export function describeSelfPlay(shard: number, shards: number): void {
  describe(`Maia ضد Maia، القسم ${shard + 1} من ${shards}`, () => {
    let maia: MaiaSession;
    beforeAll(async () => {
      maia = await loadMaia();
    }, 30_000);

    const numbers = Array.from({ length: GAMES }, (_, i) => i).filter((i) => i % shards === shard);
    it.each(numbers)('المباراة %i تكتمل بدون نقلة غير قانونية', { timeout: 60_000 }, async (n) => {
      const result = await playGame(maia, n);
      expect(result.outcome).not.toBeNull();
      mkdirSync('test-results/selfplay', { recursive: true });
      writeFileSync(`test-results/selfplay/${n}.json`, JSON.stringify(result));
    });
  });
}

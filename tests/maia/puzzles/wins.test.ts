import { beforeAll, describe, expect, it, vi } from 'vitest';
import { introText } from '../../../src/coach/wins/words';
import { winChance } from '../../../src/coach/winChance';
import { Game } from '../../../src/engine/game';
import type { MaiaSession } from '../../../src/engine/maia/session';
import { opponentElos, pickMove, seededRandom } from '../../../src/engine/pick';
import type { SearchLimit } from '../../../src/engine/stockfish/lines';
import type { UciEngine } from '../../../src/engine/stockfish/uci';
import { RETRIES, WinStore } from '../../../src/ui/screens/puzzles/winStore';
import { loadStockfish } from '../../engine/stockfish';
import { loadMaia } from '../node';

/** مواقف المستخدم الثلاثة، إلى النهاية ضد Maia الحقيقي ومعه Stockfish الحقيقي حكمًا. */
const FENS = [
  ['بالأبيض: وزير مقابل فيل', 'r3k2r/1pQ4p/p1np1p2/2bN4/4P3/8/PPP2PPP/R3K2R w KQ - 1 16', 'w'],
  ['بالأسود: فيل زيادة', '8/3R1kp1/8/8/4KPb1/r7/8/8 b - - 1 52', 'b'],
  ['بالأسود: فيل وحصان زيادة', '2kr1b1r/ppp1p1pp/4P3/8/4n1b1/3PKn2/PP4PP/RNB4R b - - 1 14', 'b'],
] as const;

let maia: MaiaSession;
let engine: UciEngine;
beforeAll(async () => {
  [maia, engine] = [await loadMaia(), await loadStockfish()];
}, 60_000);

function open(startFen: string, player: 'w' | 'b', seed: number) {
  const random = seededRandom(seed);
  const results: { won: boolean; clean: boolean }[] = [];
  // المحرك واحد: طلب بعد طلب، كما في التطبيق
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work);
    queue = next.catch(() => undefined);
    return next;
  };
  const store = new WinStore({
    moves: [],
    startFen,
    player,
    coachId: 'abu-saleh',
    strength: 700,
    playerPoints: 742,
    opponent: {
      prepare: async () => undefined,
      choose: async ({ fen, strength, playerPoints }) =>
        pickMove((await maia.evaluate({ fen, ...opponentElos(strength, playerPoints) })).moves, random),
    },
    probe: (fen, limit) => inTurn(() => engine.probe(fen, limit)),
    onResult: (result) => results.push(result),
  });
  store.start();
  const probe = (fen: string, limit?: SearchLimit) => inTurn(() => engine.probe(fen, limit));
  return { store, results, probe };
}
/** الرقعة والدور، بلا العدّاد: ما يُحسب في التكرار */
const placeOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
const settled = (store: WinStore) =>
  vi.waitFor(() => expect(['mine', 'won', 'lost', 'answer']).toContain(store.view.phase), { timeout: 15_000, interval: 10 });

describe.each(FENS)('%s', (_, fen, player) => {
  it('أفضل نقلة كل مرة: «كملتها» بلا أي «ضاع»', { timeout: 180_000 }, async () => {
    const { store, results, probe } = open(fen, player, 7);
    expect(introText(fen, player)).toMatch(/^عندك /);
    // لاعب يعرف أن التكرار تعادل: يترك نقلة ترجعه لموقف مر عليه إذا عنده غيرها
    const seen = new Set<string>();
    for (let moves = 0; store.view.phase === 'mine'; moves += 1) {
      if (moves > 120) throw new Error('لم تنتهِ');
      const { fen: now } = store.view.position;
      const lines = (await probe(now, { depth: 14, lines: 3, nodes: 400_000 })) ?? [];
      const options = lines.flatMap(({ pv: [uci = ''] }) => ({ uci, place: placeOf(new Game([uci], now).position.fen) }));
      const next = options.find(({ place }) => !seen.has(place)) ?? options[0];
      if (!next) throw new Error('المحرك لم يجب');
      seen.add(next.place);
      store.play(next.uci);
      await settled(store);
    }
    expect(store.view.phase, store.view.loss?.text).toBe('won');
    expect(store.view.position.outcome).toEqual({ winner: player, reason: 'checkmate' });
    expect(results).toEqual([{ won: true, clean: true }]);
  });

  it('أسوأ لعب: ضاع بسببه، والإعادة ترجع قبلها، وبعد ثلاث يوري الخط', { timeout: 240_000 }, async () => {
    const { store, results, probe } = open(fen, player, 3);
    /** أقل نقلة فرصةً، بلا نهاية للمباراة */
    const worst = async (): Promise<string> => {
      const { legal, fen: now } = store.view.position;
      let [found, least] = [legal[0]?.uci ?? '', 101];
      for (const { uci } of legal) {
        const { fen: next, outcome } = new Game([uci], now).position;
        const [reply] = outcome ? [] : ((await probe(next, { depth: 8, lines: 1 })) ?? []);
        const chance = reply ? 100 - winChance(reply.score) : 101;
        if (chance < least) [found, least] = [uci, chance];
      }
      return found;
    };
    for (let left = RETRIES; left >= 0; left -= 1) {
      expect(store.view).toMatchObject({ phase: 'mine', retriesLeft: left });
      for (let moves = 0; store.view.phase === 'mine'; moves += 1) {
        if (moves > 15) throw new Error('لم يضع');
        store.play(await worst());
        await settled(store);
      }
      const { loss } = store.view;
      if (!loss) throw new Error('بلا سبب');
      expect(loss.text.length).toBeGreaterThan(10);
      const before = store.positionAt(loss.ply, loss.uci).sans.length - 1;
      store.retry();
      if (left > 0) expect(store.view.position.sans).toHaveLength(before);
      console.log(fen, `نقلة ${loss.ply}`, loss.uci, loss.text);
    }
    expect(store.view.phase).toBe('answer');
    expect(store.view.loss?.best?.text).toMatch(/^(الأفضل|أقوى|\S+ كان)/);
    expect(store.view.loss?.best?.steps.length).toBeGreaterThan(0);
    expect(results).toEqual([{ won: false, clean: false }]);
    console.log(fen, store.view.loss?.best?.text);
  });
});

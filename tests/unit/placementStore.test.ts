import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Changes, Database, SavedData } from '../../src/data/database';
import { LocalData } from '../../src/data/localData';
import type { PlacementRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { LEVELS } from '../../src/engine/maia/levels';
import type { MaiaOpponent } from '../../src/engine/maia/opponent';
import type { MaiaInput } from '../../src/engine/maia/session';
import type { MatchView } from '../../src/engine/match';
import * as replaying from '../../src/engine/replay';
import { legalMoves } from '../../src/engine/rules';
import { PlacementStore, type PlacementSession } from '../../src/ui/play/placementStore';
import { placement } from '../placement';

vi.mock('../../src/engine/replay', { spy: true });
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

/** اختبار وصل لمباراته القصيرة، وMaia وهمي يرد فورًا بأول نقلة قانونية. */
async function open(moves: readonly string[]) {
  const base = placement();
  const record: PlacementRecord = { ...base, game: { ...base.game, moves } };
  const database: Database = {
    readAll: async (): Promise<SavedData> => ({ games: [], placements: [record], drills: [], practice: [], choices: null }),
    write: async (_: Changes) => undefined,
  };
  const data = new LocalData(database, () => undefined);
  await data.load();
  let progress: (ratio: number) => void = () => undefined;
  const evaluate = vi.fn(async ({ fen }: MaiaInput) => {
    const legal = legalMoves(fen);
    return {
      moves: legal.map((uci) => ({ uci, probability: 1 / legal.length })),
      value: { loss: 0, draw: 1, win: 0 },
      milliseconds: 1,
    };
  });
  const opponent = {
    prepare: async (onProgress: (ratio: number) => void) => void (progress = onProgress),
    choose: async ({ fen }: { fen: string }) => legalMoves(fen)[0] ?? '',
  };
  let session: PlacementSession | null = null;
  const finished = vi.fn();
  const store = new PlacementStore(
    data,
    { evaluate } as unknown as MaiaOpponent,
    opponent,
    (next) => void (session = next),
    finished,
  );
  store.open(record);
  return {
    data,
    evaluate,
    finished,
    download: (ratio: number) => progress(ratio),
    match: () => (session as PlacementSession | null)?.match,
  };
}

/** نقلة لا تنهي المباراة. */
const anyMove = ({ moves, position }: MatchView) =>
  legalMoves(position.fen).find((uci) => !new Game([...moves, uci]).position.outcome) ?? '';

const MOVES = ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'f1b5', 'c8d7'];

describe('المباراة القصيرة', () => {
  it('تحميل الخصم بمئات التحديثات لا يعيد حساب النقلات، فلا تنشغل الصفحة', async () => {
    const { download, match } = await open(MOVES);
    await vi.advanceTimersByTimeAsync(10);
    vi.mocked(replaying.replay).mockClear();
    for (let step = 1; step < 500; step += 1) download(step / 500);
    expect(match()?.view.download).toBeCloseTo(499 / 500);
    expect(replaying.replay).not.toHaveBeenCalled();
  });

  it('كل نقلة لك تُقاس مرة عند 13 قوة، والعشرون تُنهي الاختبار بنتيجته', async () => {
    const { data, evaluate, finished, match } = await open([]);
    for (let n = 1; n <= 20; n += 1) {
      const current = match();
      if (!current) throw new Error('المباراة أُغلقت قبل نهايتها');
      expect(data.snapshot.placements[0]?.result).toBeNull();
      current.play(anyMove(current.view));
      await vi.advanceTimersByTimeAsync(1_000);
    }
    // البنك ينزل بطلب مستقل قبل النتيجة
    await vi.waitFor(() => expect(finished).toHaveBeenCalledOnce());
    const [saved] = data.snapshot.placements;
    expect(saved?.result?.level).toBeGreaterThan(0);
    expect(finished).toHaveBeenCalledWith(saved?.id);
    expect(match()).toBeUndefined();
    expect(evaluate).toHaveBeenCalledTimes(20 * LEVELS.length);
  });
});

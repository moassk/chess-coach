import { describe, expect, it } from 'vitest';
import { Analyses } from '../../src/data/analyses';
import { Backlog, type BacklogState } from '../../src/data/backlog';
import type { AnalysisRecord } from '../../src/data/records';
import { GameAnalyzer } from '../../src/engine/analyzer';
import { linesOf, USER_A, USER_B, USER_C } from '../games';

const GAMES = [USER_A, USER_B, USER_C].map((game, i) => ({ ...game, id: 'أبج'.charAt(i) }));
const settle = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

/** محرك حقيقي الأجوبة، ينتظر إذنًا قبل كل موقف. */
function setup() {
  const stored = new Map<string, AnalysisRecord>();
  const asked: string[] = [];
  let open = Infinity;
  let failing = false;
  let running: () => string | undefined = () => undefined;
  const analyzer = new GameAnalyzer(async () => ({
    analyze: async (moves) => {
      while (asked.length >= open) await settle(1);
      if (failing) throw new Error('المحرك');
      // افتتاحها قد يتشابه، فنعرفها من التي طُلبت
      const same = GAMES.filter((one) => moves.every((uci, i) => one.moves[i] === uci) && moves.length > 0);
      const at = running();
      const game = same.find(({ id }) => id === at) ?? same[0];
      asked.push(`${game?.id ?? '-'}${moves.length}`);
      return linesOf(game ?? USER_A)[moves.length] ?? [];
    },
    probe: async () => null,
    stop: () => undefined,
    close: () => undefined,
  }));
  const database = {
    readAnalysis: async (id: string) => stored.get(id) ?? null,
    writeAnalysis: async (record: AnalysisRecord) => void stored.set(record.id, record),
  };
  const analyses = new Analyses(database, analyzer, () => true);
  const backlog = new Backlog(analyses);
  running = () => {
    const { at = 1, total = 3 } = backlog.state ?? {};
    return GAMES[3 - total + at - 1]?.id;
  };
  const seen: (BacklogState | null)[] = [];
  backlog.subscribe(() => seen.push(backlog.state));
  return {
    stored, asked, analyses, backlog, seen,
    allow: (count: number) => (open = count),
    fail: (on: boolean) => (failing = on),
  };
}

describe('تحليل ما لم يُحلل', () => {
  it('بالترتيب المعطى، واحدة واحدة، والتقدم بعددها، وكلها تُحفظ', async () => {
    const { backlog, stored, seen, asked } = setup();
    let collected = 0;
    await backlog.start(GAMES, async () => void (collected += 1));
    expect(seen.map((state) => state && `${state.at} من ${state.total}`)).toEqual(['1 من 3', '2 من 3', '3 من 3', null]);
    expect([...stored.keys()]).toEqual(['أ', 'ب', 'ج']);
    expect(asked.filter((one) => one !== '-0')).toEqual(GAMES.flatMap(({ id, moves }) => moves.map((_, i) => `${id}${i + 1}`)));
    expect(collected).toBe(1);
  });

  it('الخروج في النص: المكتمل محفوظ، والثانية تكمل من مكانها، ولا طلب بعد الوقوف', async () => {
    const { backlog, stored, asked, allow } = setup();
    const first = USER_A.moves.length + 1;
    allow(first + 10);
    void backlog.start(GAMES, async () => undefined);
    while (asked.length < first + 10) await settle(1);
    backlog.stop();
    expect(backlog.state).toBeNull();
    allow(Infinity);
    await settle(30);
    // الموقف الجاري وحده ينتهي
    const stopped = asked.length;
    expect(stopped).toBeLessThanOrEqual(first + 11);
    expect([...stored.keys()]).toEqual(['أ']);

    await backlog.start(GAMES.slice(1), async () => undefined);
    expect([...stored.keys()]).toEqual(['أ', 'ب', 'ج']);
    const second = asked.filter((one) => one.startsWith('ب'));
    expect(new Set(second).size).toBe(second.length);
  });

  it('مباراة بدأت بعده: الوقوف لا يلمسها', async () => {
    const { backlog, analyses, asked, allow } = setup();
    allow(5);
    void backlog.start(GAMES, async () => undefined);
    while (asked.length < 5) await settle(1);
    analyses.follow('ب', USER_B.moves.slice(0, 4));
    backlog.stop();
    allow(Infinity);
    await settle(40);
    expect(asked).toContain('ب4');
    expect(asked.filter((one) => one.startsWith('أ')).length).toBeLessThanOrEqual(5);
  });

  it('تعطل المحرك: يقف ويقولها، والضغط ثانية يكمل', async () => {
    const { backlog, stored, fail } = setup();
    fail(true);
    await backlog.start(GAMES, async () => undefined);
    expect(backlog.state).toEqual({ at: 1, total: 3, failed: true });
    fail(false);
    await backlog.start(GAMES, async () => undefined);
    expect(backlog.state).toBeNull();
    expect(stored.size).toBe(3);
  });
});

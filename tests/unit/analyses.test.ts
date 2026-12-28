import { describe, expect, it } from 'vitest';
import { Analyses } from '../../src/data/analyses';
import type { AnalysisDatabase } from '../../src/data/database';
import type { AnalysisRecord } from '../../src/data/records';
import { GameAnalyzer } from '../../src/engine/analyzer';
import { PriorityOpponent } from '../../src/engine/priority';
import { ANALYSIS_ENGINE, type PositionLines } from '../../src/engine/stockfish/lines';

const linesFor = (count: number): PositionLines => [{ score: { cp: count }, pv: ['a2a3'] }];
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

function setup({ broken = false, saved = true } = {}) {
  const stored = new Map<string, AnalysisRecord>();
  const database: AnalysisDatabase = {
    readAnalysis: async (id) => {
      if (broken) throw new Error('القرص');
      return stored.get(id) ?? null;
    },
    writeAnalysis: async (record) => {
      if (broken) throw new Error('القرص');
      stored.set(record.id, record);
    },
  };
  const asked: number[] = [];
  const analyzer = new GameAnalyzer(async () => ({
    analyze: async (moves) => {
      asked.push(moves.length);
      return linesFor(moves.length);
    },
    probe: async () => null,
    stop: () => undefined,
    close: () => undefined,
  }));
  return { stored, asked, analyses: new Analyses(database, analyzer, () => saved) };
}

const GAME = { id: 'g', moves: ['e2e4', 'e7e5'] };
const LINES = [0, 1, 2].map(linesFor);

describe('تحليلات المباريات', () => {
  it('أثناء اللعب لا يخرج شيء ولا يُحفظ، وبعد النهاية جاهز ومحفوظ', async () => {
    const { analyses, stored, asked } = setup();
    let changes = 0;
    analyses.subscribe(() => (changes += 1));
    analyses.follow('g', GAME.moves);
    await settle();
    expect(asked).toEqual([0, 1, 2]);
    expect(analyses.state('g')).toEqual({ status: 'loading' });
    expect([changes, stored.size]).toEqual([0, 0]);

    analyses.finish(GAME);
    await settle();
    expect(analyses.state('g')).toEqual({ status: 'ready', lines: LINES });
    expect(stored.get('g')).toEqual({ id: 'g', engine: ANALYSIS_ENGINE, lines: LINES });
    expect(asked).toEqual([0, 1, 2]);
  });

  it('استسلام والخصم ما زال ينزل: التحليل لا ينتظر ردًا لم يعد يهم', async () => {
    const { analyses, asked } = setup();
    analyses.follow('g', GAME.moves);
    const late = analyses.hold();
    await settle();
    expect(asked).toEqual([]);
    analyses.finish(GAME);
    await settle();
    expect(analyses.state('g').status).toBe('ready');

    // الرد المتأخر لا يفك توقف المباراة الجديدة
    const release = analyses.hold();
    late();
    analyses.follow('new', ['d2d4']);
    await settle();
    expect(asked).toEqual([0, 1, 2]);
    release();
    await settle();
    expect(asked).toEqual([0, 1, 2, 0, 1]);
  });

  it('المحفوظ يُقرأ بدون محرك، والقديم أو الناقص يُعاد', async () => {
    const good: AnalysisRecord = { id: 'g', engine: ANALYSIS_ENGINE, lines: LINES };
    for (const [record, expected] of [
      [good, []],
      [{ ...good, engine: 'قديم' }, [0, 1, 2]],
      [{ ...good, lines: LINES.slice(1) }, [0, 1, 2]],
    ] as const) {
      const { analyses, stored, asked } = setup();
      stored.set('g', record);
      await analyses.open(GAME);
      await settle();
      expect(asked).toEqual(expected);
      expect(analyses.state('g')).toEqual({ status: 'ready', lines: LINES });
      expect(stored.get('g')).toEqual(good);
    }
  });

  it('قاعدة معطلة: التحليل يظهر، ولا يُرمى خطأ', async () => {
    const { analyses } = setup({ broken: true });
    await analyses.open(GAME);
    await settle();
    expect(analyses.state('g').status).toBe('ready');
  });

  it('مباراة مُسحت قبل نهاية التحليل لا تُكتب', async () => {
    const { analyses, stored } = setup({ saved: false });
    await analyses.open(GAME);
    await settle();
    expect(stored.size).toBe(0);
  });
});

describe('الخصم أولًا', () => {
  it('التوقف من الطلب إلى الرد، ومن بداية التحميل إلى نهايته، حتى لو فشل', async () => {
    const log: string[] = [];
    const opponent = new PriorityOpponent(
      {
        prepare: async () => void log.push('prepare'),
        choose: async ({ fen }) => {
          log.push('choose');
          if (fen === 'خربان') throw new Error('فشل');
          return 'e7e5';
        },
      },
      () => {
        log.push('hold');
        return () => void log.push('release');
      },
    );
    await opponent.prepare(() => undefined);
    const request = { fen: '', strength: 700, playerPoints: 700 };
    expect(await opponent.choose(request)).toBe('e7e5');
    await expect(opponent.choose({ ...request, fen: 'خربان' })).rejects.toThrow('فشل');
    expect(log.join(' ')).toBe(
      'hold prepare release hold choose release hold choose release',
    );
  });
});

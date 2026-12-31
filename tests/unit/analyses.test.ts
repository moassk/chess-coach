import { describe, expect, it } from 'vitest';
import { gameMistakes, MISTAKES_VERSION, type GameMistake } from '../../src/coach/drills/mistakes';
import { reviewGame } from '../../src/coach/gameReview';
import { Analyses } from '../../src/data/analyses';
import type { AnalysisDatabase } from '../../src/data/database';
import type { AnalysisRecord } from '../../src/data/records';
import { GameAnalyzer } from '../../src/engine/analyzer';
import { PriorityOpponent } from '../../src/engine/priority';
import { ANALYSIS_ENGINE, type PositionLines } from '../../src/engine/stockfish/lines';
import { linesOf, USER_A, USER_B, WON } from '../games';

const linesFor = (count: number): PositionLines => [{ score: { cp: count }, pv: ['a2a3'] }];
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

function setup({ broken = false, saved = true, probe = true } = {}) {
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
  const probed: string[] = [];
  const analyzer = new GameAnalyzer(async () => ({
    analyze: async (moves) => {
      asked.push(moves.length);
      return linesFor(moves.length);
    },
    probe: async (fen) => {
      probed.push(fen);
      if (!probe) throw new Error('المحرك');
      return linesFor(9);
    },
    stop: () => undefined,
    close: () => undefined,
  }));
  return { stored, asked, probed, analyses: new Analyses(database, analyzer, () => saved) };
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

  /** بعد 2...Nf6 حصانه يهدد بيدقك، وبعد 3...d5 نقلة بلا سبب ظاهر. */
  const PLAYED = {
    id: 'p',
    moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 h7h6'.split(' '),
    playerColor: 'w' as const,
  };
  const PLAYED_LINES = PLAYED.moves.concat('').map((_, i) => linesFor(i));

  it('«لو مرّرت دورك» تُحسب مرة وتُحفظ مع التحليل، بلا إعادة تحليل المباراة', async () => {
    const { analyses, stored, asked, probed } = setup();
    stored.set('p', { id: 'p', engine: ANALYSIS_ENGINE, lines: PLAYED_LINES });
    const passes = await analyses.passes(PLAYED, PLAYED_LINES);
    expect(probed.length).toBeGreaterThan(0);
    // الدور لخصمك في كل موقف مرّرته أنت
    for (const fen of probed) expect(fen.split(' ')[1]).toBe('b');
    expect(Object.keys(passes ?? {})).toHaveLength(probed.length);
    expect(stored.get('p')).toEqual({ id: 'p', engine: ANALYSIS_ENGINE, lines: PLAYED_LINES, passes });
    expect(asked).toEqual([]);

    const again = setup();
    again.stored.set('p', stored.get('p') as AnalysisRecord);
    expect(await again.analyses.passes(PLAYED, PLAYED_LINES)).toEqual(passes);
    expect(again.probed).toEqual([]);
  });

  it('المحرك لا يجيب: لا شيء يُحفظ، والطلب التالي يحاول من جديد', async () => {
    const { analyses, stored, probed } = setup({ probe: false });
    stored.set('p', { id: 'p', engine: ANALYSIS_ENGINE, lines: PLAYED_LINES });
    expect(await analyses.passes(PLAYED, PLAYED_LINES)).toBeNull();
    const before = probed.length;
    expect(await analyses.passes(PLAYED, PLAYED_LINES)).toBeNull();
    expect(probed.length).toBeGreaterThan(before);
    expect(stored.get('p')?.passes).toBeUndefined();
  });

  it.each([['بالأبيض', USER_B], ['بالأسود', USER_A]])(
    'غلطات محفوظة بالإصدار 1 تُحسب من جديد بفرصتها قبل وبعد، بلا محرك: %s',
    async (_, game) => {
      const { analyses, stored, asked, probed } = setup();
      const lines = linesOf(game);
      const now = gameMistakes(game.moves, lines, game.playerColor);
      const old = now.map(({ chanceBefore: _before, chanceAfter: _after, ...rest }) => rest as GameMistake);
      const record = { id: game.id, engine: ANALYSIS_ENGINE, lines, accuracy: 50 };
      stored.set(game.id, { ...record, mistakes: { version: 1, list: old } });
      expect(await analyses.mistakes(game)).toEqual(now);
      for (const { chanceBefore, chanceAfter } of now) expect(chanceBefore).toBeGreaterThanOrEqual(chanceAfter);
      expect(stored.get(game.id)).toEqual({ ...record, mistakes: { version: MISTAKES_VERSION, list: now } });
      expect([asked, probed]).toEqual([[], []]);
    },
  );

  it('الدقة من التحليل المحفوظ فقط، وتُحفظ. والإضافتان لا تمسح واحدة الثانية', async () => {
    const { analyses, stored } = setup();
    const lines = linesOf(WON);
    expect(await analyses.accuracy(WON)).toBeUndefined();
    stored.set(WON.id, { id: WON.id, engine: ANALYSIS_ENGINE, lines });
    const [accuracy, passes] = await Promise.all([
      analyses.accuracy(WON),
      analyses.passes(WON, lines),
    ]);
    const { summary } = reviewGame(WON.moves, lines, 'w');
    expect(accuracy).toBe(summary.w.accuracy);
    expect(stored.get(WON.id)).toMatchObject({ accuracy, passes });
    expect(await analyses.accuracy(WON)).toBe(accuracy);
  });
});

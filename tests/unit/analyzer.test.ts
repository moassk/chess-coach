import { describe, expect, it, vi } from 'vitest';
import { GameAnalyzer, type AnalysisWorker } from '../../src/engine/analyzer';
import {
  WIDE_LIMIT,
  type PositionLines,
  type SearchLimit,
} from '../../src/engine/stockfish/lines';

const MOVES = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
const linesFor = (moves: readonly string[]): PositionLines => [
  { score: { cp: moves.length }, pv: ['a2a3'] },
];
const settle = () => vi.waitFor(() => undefined).then(() => new Promise((r) => setTimeout(r, 5)));

/** محرك يرد لما نقول له، ويسجل ما طُلب منه. */
class SlowEngine implements AnalysisWorker {
  asked: number[] = [];
  probed: [fen: string, limit: SearchLimit | undefined][] = [];
  closed = false;
  #waiting: ((lines: PositionLines | null) => void) | null = null;
  #fail: ((error: Error) => void) | null = null;
  #moves: readonly string[] = [];

  analyze(moves: readonly string[]): Promise<PositionLines | null> {
    if (this.#waiting) throw new Error('موقفان في الوقت نفسه');
    this.asked.push(moves.length);
    return this.#wait(moves);
  }
  probe(fen: string, limit?: SearchLimit): Promise<PositionLines | null> {
    if (this.#waiting) throw new Error('موقفان في الوقت نفسه');
    this.probed.push([fen, limit]);
    return this.#wait([fen]);
  }
  get busy() {
    return this.#waiting !== null;
  }
  stop() {
    this.#take()?.(null);
  }
  answer() {
    this.#take()?.(linesFor(this.#moves));
  }
  crash() {
    const fail = this.#fail;
    this.#take();
    fail?.(new Error('توقف'));
  }
  close() {
    this.closed = true;
  }
  #wait(moves: readonly string[]): Promise<PositionLines | null> {
    this.#moves = moves;
    return new Promise((resolve, reject) => {
      this.#waiting = resolve;
      this.#fail = reject;
    });
  }
  #take() {
    const waiting = this.#waiting;
    this.#waiting = null;
    return waiting;
  }
}

async function answerAll(engine: SlowEngine) {
  await settle();
  while (engine.busy) {
    engine.answer();
    await settle();
  }
}

describe('التحليل في الخلفية', () => {
  it('كل موقف مرة، بالترتيب، وN نقلة فيها N + 1 موقف', async () => {
    const engine = new SlowEngine();
    const analyzer = new GameAnalyzer(async () => engine);
    analyzer.follow('g', MOVES.slice(0, 2));
    await answerAll(engine);
    expect(engine.asked).toEqual([0, 1, 2]);
    expect(analyzer.result('g')).toHaveLength(3);

    // نقلتان جديدتان: لا يعيد ما انتهى
    analyzer.follow('g', MOVES);
    expect(analyzer.result('g')).toBeNull();
    expect(analyzer.progress('g')).toEqual({ done: 3, total: 5, failed: false });
    await answerAll(engine);
    expect(engine.asked).toEqual([0, 1, 2, 3, 4]);
    expect(analyzer.result('g')).toEqual([0, 1, 2, 3, 4].map((n) => linesFor(Array(n))));
  });

  it('رد الخصم أولًا: hold يوقف الجاري فورًا، ولا يبدأ غيره إلا بعد آخر رد', async () => {
    const engine = new SlowEngine();
    const analyzer = new GameAnalyzer(async () => engine);
    analyzer.follow('g', MOVES);
    await settle();
    expect(engine.busy).toBe(true);

    const release = analyzer.hold();
    const releaseSecond = analyzer.hold();
    await settle();
    expect(engine.busy).toBe(false);
    analyzer.follow('g', [...MOVES, 'f1b5']);
    await settle();
    expect(engine.busy).toBe(false);
    release();
    release();
    await settle();
    expect(engine.busy).toBe(false);
    releaseSecond();
    await answerAll(engine);
    // الموقف الذي توقف أُعيد من أوله
    expect(engine.asked).toEqual([0, 0, 1, 2, 3, 4, 5]);
  });

  it('النقلة التي تطلب الخصم مباشرة: الخصم أولًا، ولا يبدأ موقفها قبله', async () => {
    const engine = new SlowEngine();
    const analyzer = new GameAnalyzer(async () => engine);
    analyzer.follow('g', []);
    await answerAll(engine);
    expect(engine.asked).toEqual([0]);
    analyzer.follow('g', ['e2e4']);
    const release = analyzer.hold();
    await settle();
    expect(engine.asked).toEqual([0]);
    release();
    await answerAll(engine);
    expect(engine.asked).toEqual([0, 1]);
  });

  it('hold أثناء تجهيز المحرك: ما يبدأ إلا بعده', async () => {
    const engine = new SlowEngine();
    let ready: (engine: AnalysisWorker) => void = () => undefined;
    const analyzer = new GameAnalyzer(() => new Promise((resolve) => (ready = resolve)));
    analyzer.follow('g', MOVES);
    await settle();
    const release = analyzer.hold();
    ready(engine);
    await settle();
    expect(engine.asked).toEqual([]);
    release();
    await answerAll(engine);
    expect(engine.asked).toEqual([0, 1, 2, 3, 4]);
  });

  it('مباراة جديدة تأخذ المحرك، والقديمة تكمل من مكانها إذا رجعنا لها', async () => {
    const engine = new SlowEngine();
    const analyzer = new GameAnalyzer(async () => engine);
    analyzer.follow('old', MOVES);
    await settle();
    engine.answer();
    await settle();
    analyzer.follow('new', ['d2d4']);
    await answerAll(engine);
    expect(analyzer.result('new')).toHaveLength(2);
    expect(analyzer.progress('old')).toMatchObject({ done: 1, total: 5 });
    analyzer.follow('old', MOVES);
    await answerAll(engine);
    expect(engine.asked).toEqual([0, 1, 0, 1, 1, 2, 3, 4]);

    analyzer.leave();
    analyzer.follow('third', ['c2c4']);
    analyzer.leave();
    await settle();
    expect(engine.busy).toBe(false);
  });

  it('تعطل واحد يُصلَح لوحده، واثنان يوقفانه إلى retry، ويكمل من مكانه', async () => {
    const engines: SlowEngine[] = [];
    const analyzer = new GameAnalyzer(async () => {
      engines.push(new SlowEngine());
      return engines.at(-1) as SlowEngine;
    });
    analyzer.follow('g', MOVES);
    await settle();
    engines[0]?.answer();
    await settle();
    engines[0]?.crash();
    await settle();
    expect(engines[0]?.closed).toBe(true);
    expect(analyzer.progress('g')).toEqual({ done: 1, total: 5, failed: false });
    engines[1]?.crash();
    await settle();
    expect(engines).toHaveLength(2);
    expect(analyzer.progress('g')).toEqual({ done: 1, total: 5, failed: true });
    // المتابعة بدون جديد لا تعيد المحاولة لوحدها
    analyzer.follow('g', MOVES);
    await settle();
    expect(engines).toHaveLength(2);

    analyzer.retry();
    expect(analyzer.progress('g')?.failed).toBe(false);
    await settle();
    await answerAll(engines[2] as SlowEngine);
    expect(engines[2]?.asked).toEqual([1, 2, 3, 4]);
    expect(analyzer.result('g')).toHaveLength(5);
  });

  it('فشل التحميل يُحسب تعطلًا، ونقلة جديدة تعطيه محاولة ثانية', async () => {
    const start = vi.fn(async (): Promise<AnalysisWorker> => {
      throw new Error('ما فيه نت');
    });
    const analyzer = new GameAnalyzer(start);
    analyzer.follow('g', MOVES.slice(0, 1));
    await settle();
    expect(start).toHaveBeenCalledTimes(2);
    expect(analyzer.progress('g')?.failed).toBe(true);
    analyzer.follow('g', MOVES.slice(0, 2));
    await settle();
    expect(start).toHaveBeenCalledTimes(4);
  });
});

describe('التراجع، وطلبات المدرب', () => {
  const start = async (moves: readonly string[]) => {
    const engine = new SlowEngine();
    const analyzer = new GameAnalyzer(async () => engine);
    analyzer.follow('g', moves);
    return { engine, analyzer };
  };

  it('التراجع يبقي تحليل النقلات المشتركة، ويحلل الجديد فقط', async () => {
    const { engine, analyzer } = await start(MOVES);
    await answerAll(engine);
    engine.asked = [];
    analyzer.follow('g', MOVES.slice(0, 2));
    await answerAll(engine);
    expect(engine.asked).toEqual([]);
    expect(analyzer.result('g')).toHaveLength(3);
    analyzer.follow('g', [...MOVES.slice(0, 2), 'f1c4', 'g8f6']);
    expect(analyzer.progress('g')).toEqual({ done: 3, total: 5, failed: false });
    await answerAll(engine);
    expect(engine.asked).toEqual([3, 4]);
  });

  it('موقف كان يُحلَّل وتراجعت عنه لا يُحسب لنقلة ثانية', async () => {
    const { engine, analyzer } = await start(['e2e4']);
    await settle();
    engine.answer();
    await settle();
    expect(engine.asked).toEqual([0, 1]);
    analyzer.follow('g', ['d2d4']);
    engine.answer();
    await answerAll(engine);
    expect(engine.asked).toEqual([0, 1, 1]);
    // والعكس: نقلة جديدة أثناء تحليل موقف مشترك لا تضيّعه
    analyzer.follow('g', ['d2d4', 'd7d5']);
    await settle();
    analyzer.follow('g', ['d2d4', 'd7d5', 'c2c4']);
    await answerAll(engine);
    expect(engine.asked).toEqual([0, 1, 1, 2, 3]);
  });

  it('طلب المدرب قبل بقية المواقف: مباراة محفوظة تُفتح، والموقف الحالي أولًا', async () => {
    const { engine, analyzer } = await start(MOVES);
    await settle();
    const current = analyzer.position(4);
    const probe = analyzer.probe('fen', WIDE_LIMIT);
    await answerAll(engine);
    expect(engine.asked).toEqual([0, 4, 1, 2, 3]);
    expect(engine.probed).toEqual([['fen', WIDE_LIMIT]]);
    expect(await current).toEqual(linesFor(MOVES));
    expect(await probe).toEqual(linesFor(['fen']));
    // الجاهز فورًا، وخارج المباراة لا جواب
    expect(await analyzer.position(2)).toEqual(linesFor(MOVES.slice(0, 2)));
    expect(await analyzer.position(9)).toBeNull();
  });

  it('طلب أوقفه رد الخصم يُعاد بعده، ونقلة جديدة تلغي القديم', async () => {
    const { engine, analyzer } = await start([]);
    await answerAll(engine);
    const probe = analyzer.probe('fen');
    await settle();
    const release = analyzer.hold();
    await settle();
    release();
    await settle();
    expect(engine.probed).toHaveLength(2);
    analyzer.follow('g', ['e2e4']);
    expect(await probe).toBeNull();
    engine.answer();
    await answerAll(engine);
    expect(analyzer.result('g')).toHaveLength(2);
    const late = analyzer.position(1);
    analyzer.leave();
    expect(await late).toEqual(linesFor(['e2e4']));
    expect(await analyzer.probe('fen')).toBeNull();
  });

  it('تعطل المحرك مرتين: المدرب يسكت بدل أن ينتظر', async () => {
    const analyzer = new GameAnalyzer(async () => {
      throw new Error('ما فيه نت');
    });
    analyzer.follow('g', MOVES);
    const waiting = analyzer.position(2);
    const probe = analyzer.probe('fen');
    expect(await waiting).toBeNull();
    expect(await probe).toBeNull();
    expect(await analyzer.position(1)).toBeNull();
  });

  it('مباراة محفوظ تحليلها: يجيب موقفًا حولها ولا يعيد تحليلها', async () => {
    const { engine, analyzer } = await start([]);
    await answerAll(engine);
    const lines = MOVES.concat('').map((_, ply) => linesFor(MOVES.slice(0, ply)));
    const before = engine.asked.length;
    analyzer.restore('old', MOVES, lines);
    const probe = analyzer.probe('fen');
    await answerAll(engine);
    expect(await probe).toEqual(linesFor(['fen']));
    expect(engine.asked).toHaveLength(before);
    expect(analyzer.result('old')).toEqual(lines);
  });
});

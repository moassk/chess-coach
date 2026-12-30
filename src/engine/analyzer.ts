import { withActiveLimit } from './activeTimer';
import type { PositionLines, SearchLimit } from './stockfish/lines';
import type { AnalysisEngine } from './stockfish/uci';

/** محرك يعمل داخل Worker ويُغلق إذا تعطل. */
export interface AnalysisWorker extends AnalysisEngine {
  close(): void;
}

export interface AnalysisProgress {
  /** مواقف انتهى تحليلها. مباراة من N نقلة فيها N + 1 موقف */
  done: number;
  total: number;
  /** تعطل المحرك مرتين. يرجع بـ retry */
  failed: boolean;
}

interface Job {
  moves: readonly string[];
  /** الموقف رقم i هو بعد i نقلة. الناقص لم يُحلَّل بعد */
  lines: (PositionLines | undefined)[];
}

/** موقف خارج المباراة طلبه المدرب. */
interface Probe {
  fen: string;
  limit: SearchLimit | undefined;
  resolve: (lines: PositionLines | null) => void;
}

/** موقف من المباراة ينتظره المدرب. */
interface Wanted {
  ply: number;
  resolve: (lines: PositionLines | null) => void;
}

type Task = { job: Job; ply: number } | { probe: Probe };

/** الموقف يأخذ أقل من ثانية. بعدها نعتبر المحرك توقف. */
const POSITION_LIMIT_MS = 15_000;

/** كم نقلة مشتركة من البداية. التراجع يقصّر المباراة، فيبقى تحليل المشترك. */
function sharedMoves(a: readonly string[], b: readonly string[]): number {
  const different = a.findIndex((uci, i) => uci !== b[i]);
  return different < 0 ? a.length : different;
}

const firstMissing = ({ lines, moves }: Job): number => {
  for (let ply = 0; ply <= moves.length; ply += 1) if (!lines[ply]) return ply;
  return -1;
};

/**
 * يحلل مواقف المباراة بالترتيب في الخلفية، موقفًا موقفًا.
 * hold يمنع بدء أي موقف إلى أن يرد الخصم، فالأولوية دائمًا لرد Maia. الجاري ينتهي خلال جزء من الثانية،
 * وهو في خيط مستقل عن Maia.
 * المدرب يطلب بـ position وprobe، وطلبه قبل بقية المواقف. جوابه null إذا تغيّرت المباراة أو تعطل المحرك.
 */
export class GameAnalyzer {
  readonly #start: () => Promise<AnalysisWorker>;
  readonly #jobs = new Map<string, Job>();
  readonly #listeners = new Set<() => void>();
  #engine: AnalysisWorker | null = null;
  #current: string | null = null;
  readonly #holds = new Set<symbol>();
  #running = false;
  #failures = 0;
  #wanted: Wanted[] = [];
  #probes: Probe[] = [];

  constructor(start: () => Promise<AnalysisWorker>) {
    this.#start = start;
  }

  /** يتابع هذه المباراة وحدها. يُستدعى مع كل نقلة، ولا يعيد ما انتهى تحليله. */
  follow(id: string, moves: readonly string[]): void {
    const job = this.#jobs.get(id);
    const changed = this.#current !== id || job?.moves.join() !== moves.join();
    if (changed) {
      // نقلة جديدة أو مباراة ثانية: محاولة جديدة بعد فشل سابق، وطلبات المدرب القديمة انتهت
      this.#failures = 0;
      this.#dropRequests();
      if (job) {
        job.lines.length = Math.min(job.lines.length, sharedMoves(job.moves, moves) + 1);
        job.moves = moves;
      } else {
        this.#jobs.set(id, { moves, lines: [] });
      }
    }
    if (this.#current !== id) {
      this.#current = id;
      this.#engine?.stop();
    }
    this.#publish();
    void this.#run();
  }

  /** مباراة منتهية تحليلها محفوظ: المدرب يطلب مواقف حولها بـ probe، بلا إعادة تحليلها. */
  restore(id: string, moves: readonly string[], lines: readonly PositionLines[]): void {
    if (!this.result(id)) this.#jobs.set(id, { moves, lines: [...lines] });
    // طلب جديد بعد تعطل سابق: محاولة جديدة
    this.#failures = 0;
    this.follow(id, moves);
  }

  /** اللاعب ترك المباراة، أو هذه بعينها إذا كانت هي الجارية، فلا نصرف البطارية عليها. ما انتهى يبقى. */
  leave(id = this.#current): void {
    // غيرها بدأت: ليس لنا أن نوقفها
    if (id !== this.#current) return;
    this.#current = null;
    this.#dropRequests();
    this.#engine?.stop();
  }

  /** تحليل الموقف بعد ply نقلة من المباراة الحالية، قبل أي موقف آخر ناقص. */
  position(ply: number): Promise<PositionLines | null> {
    return new Promise((resolve) => {
      this.#wanted.push({ ply, resolve });
      this.#answerWanted();
      void this.#run();
    });
  }

  /** موقف خارج المباراة، بحد التحليل إذا لم يُذكر غيره. */
  probe(fen: string, limit?: SearchLimit): Promise<PositionLines | null> {
    if (this.#current === null || this.#failures >= 2) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.#probes.push({ fen, limit, resolve });
      void this.#run();
    });
  }

  /** يوقف التحليل إلى أن تُستدعى الدالة الراجعة. */
  hold(): () => void {
    const token = Symbol('hold');
    this.#holds.add(token);
    this.#engine?.stop();
    return () => {
      if (this.#holds.delete(token)) void this.#run();
    };
  }

  /** المباراة انتهت: لا رد ننتظره، حتى لو الخصم ما زال ينزل. */
  releaseHolds(): void {
    this.#holds.clear();
    void this.#run();
  }

  /** بعد الفشل: يشغّل محركًا جديدًا ويكمل من مكانه. */
  retry(): void {
    this.#failures = 0;
    this.#publish();
    void this.#run();
  }

  progress(id: string): AnalysisProgress | null {
    const job = this.#jobs.get(id);
    if (!job) return null;
    return {
      done: job.lines.filter(Boolean).length,
      total: job.moves.length + 1,
      failed: this.#current === id && this.#failures >= 2,
    };
  }

  /** كل المواقف، أو null إذا لم يكتمل. */
  result(id: string): readonly PositionLines[] | null {
    const job = this.#jobs.get(id);
    return job && firstMissing(job) < 0 ? (job.lines as PositionLines[]) : null;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** حلقة واحدة فقط تعمل في أي وقت. */
  async #run(): Promise<void> {
    if (this.#running) return;
    this.#running = true;
    // النقلة نفسها قد تطلب رد الخصم بعد هذا السطر مباشرة، فنعطيه الدور أولًا
    await Promise.resolve();
    try {
      for (let task = this.#next(); task; task = this.#next()) await this.#step(task);
    } finally {
      this.#running = false;
    }
  }

  #next(): Task | null {
    if (this.#holds.size > 0 || this.#failures >= 2 || this.#current === null) return null;
    const job = this.#jobs.get(this.#current);
    if (!job) return null;
    const [wanted] = this.#wanted;
    if (wanted) return { job, ply: wanted.ply };
    const [probe] = this.#probes;
    if (probe) return { probe };
    const ply = firstMissing(job);
    return ply < 0 ? null : { job, ply };
  }

  async #step(task: Task): Promise<void> {
    const played = 'job' in task ? task.job.moves.slice(0, task.ply) : [];
    try {
      this.#engine ??= await this.#start();
      // وصل طلب إيقاف أو نقلة أثناء تجهيز المحرك
      if (!this.#isNext(task)) return;
      const lines = await withActiveLimit(
        'probe' in task
          ? this.#engine.probe(task.probe.fen, task.probe.limit)
          : this.#engine.analyze(played),
        POSITION_LIMIT_MS,
        'محرك التحليل لم يرد',
      );
      this.#failures = 0;
      if (!lines) return;
      if ('probe' in task) {
        this.#probes = this.#probes.filter((probe) => probe !== task.probe);
        task.probe.resolve(lines);
      } else if (sharedMoves(played, task.job.moves) === played.length) {
        // وإلا تراجع اللاعب أثناء التحليل، فالموقف لم يعد في المباراة
        task.job.lines[task.ply] = lines;
        this.#answerWanted();
      }
    } catch {
      this.#engine?.close();
      this.#engine = null;
      this.#failures += 1;
      if (this.#failures >= 2) this.#dropRequests();
    }
    this.#publish();
  }

  #isNext(task: Task): boolean {
    const next = this.#next();
    if (!next || 'probe' in task || 'probe' in next) {
      return next !== null && 'probe' in task && 'probe' in next && next.probe === task.probe;
    }
    return next.job === task.job && next.ply === task.ply;
  }

  /** يجيب كل طلب صار موقفه جاهزًا. موقف خارج المباراة جوابه null. */
  #answerWanted(): void {
    const job = this.#current === null ? undefined : this.#jobs.get(this.#current);
    this.#wanted = this.#wanted.filter(({ ply, resolve }) => {
      const lines = job?.lines[ply];
      const waits = !lines && job !== undefined && ply <= job.moves.length && this.#failures < 2;
      if (!waits) resolve(lines ?? null);
      return waits;
    });
  }

  #dropRequests(): void {
    for (const { resolve } of [...this.#wanted, ...this.#probes]) resolve(null);
    this.#wanted = [];
    this.#probes = [];
  }

  #publish(): void {
    for (const listener of this.#listeners) listener();
  }
}

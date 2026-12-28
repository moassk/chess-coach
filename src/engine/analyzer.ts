import { withActiveLimit } from './activeTimer';
import type { PositionLines } from './stockfish/lines';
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
  /** الموقف رقم i هو بعد i نقلة */
  lines: PositionLines[];
}

/** الموقف يأخذ أقل من ثانية. بعدها نعتبر المحرك توقف. */
const POSITION_LIMIT_MS = 15_000;

const extendsGame = (longer: readonly string[], shorter: readonly string[]) =>
  longer.length >= shorter.length && shorter.every((uci, i) => uci === longer[i]);

/**
 * يحلل مواقف المباراة بالترتيب في الخلفية، موقفًا موقفًا.
 * hold يمنع بدء أي موقف إلى أن يرد الخصم، فالأولوية دائمًا لرد Maia. الجاري ينتهي خلال جزء من الثانية،
 * وهو في خيط مستقل عن Maia.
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

  constructor(start: () => Promise<AnalysisWorker>) {
    this.#start = start;
  }

  /** يتابع هذه المباراة وحدها. يُستدعى مع كل نقلة، ولا يعيد ما انتهى تحليله. */
  follow(id: string, moves: readonly string[]): void {
    const job = this.#jobs.get(id);
    // نقلة جديدة أو مباراة ثانية: محاولة جديدة بعد فشل سابق
    if (this.#current !== id || job?.moves.length !== moves.length) this.#failures = 0;
    if (!job || !extendsGame(moves, job.moves)) this.#jobs.set(id, { moves, lines: [] });
    else job.moves = moves;
    if (this.#current !== id) {
      this.#current = id;
      this.#engine?.stop();
    }
    this.#publish();
    void this.#run();
  }

  /** اللاعب ترك المباراة، فلا نصرف البطارية عليها. ما انتهى يبقى. */
  leave(): void {
    this.#current = null;
    this.#engine?.stop();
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
      done: job.lines.length,
      total: job.moves.length + 1,
      failed: this.#current === id && this.#failures >= 2,
    };
  }

  /** كل المواقف، أو null إذا لم يكتمل. */
  result(id: string): readonly PositionLines[] | null {
    const job = this.#jobs.get(id);
    return job && job.lines.length === job.moves.length + 1 ? job.lines : null;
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
      for (let job = this.#next(); job; job = this.#next()) await this.#step(job);
    } finally {
      this.#running = false;
    }
  }

  #next(): Job | null {
    if (this.#holds.size > 0 || this.#failures >= 2 || this.#current === null) return null;
    const job = this.#jobs.get(this.#current);
    return job && job.lines.length <= job.moves.length ? job : null;
  }

  async #step(job: Job): Promise<void> {
    const index = job.lines.length;
    try {
      this.#engine ??= await this.#start();
      // وصل طلب إيقاف أثناء تجهيز المحرك
      if (this.#next() !== job) return;
      const lines = await withActiveLimit(
        this.#engine.analyze(job.moves.slice(0, index)),
        POSITION_LIMIT_MS,
        'محرك التحليل لم يرد',
      );
      this.#failures = 0;
      if (!lines) return;
      job.lines.push(lines);
    } catch {
      this.#engine?.close();
      this.#engine = null;
      this.#failures += 1;
    }
    this.#publish();
  }

  #publish(): void {
    for (const listener of this.#listeners) listener();
  }
}

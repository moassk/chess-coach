import { withActiveLimit } from '../activeTimer';
import type { PositionLines, SearchLimit } from './lines';
import type { StockfishReply, StockfishRequest } from './protocol';
import type { AnalysisEngine } from './uci';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

/** Promise.withResolvers غير موجودة قبل iOS 17.4. */
function deferred<T>(): Deferred<T> {
  const parts: Partial<Deferred<T>> = {};
  const promise = new Promise<T>((resolve, reject) => Object.assign(parts, { resolve, reject }));
  return { ...(parts as Deferred<T>), promise };
}

/** باب الواجهة إلى Stockfish. كل الحساب داخل الـ Worker، وموقف واحد كل مرة. */
export class Stockfish implements AnalysisEngine {
  readonly #worker = new Worker(new URL('./stockfish.worker.ts', import.meta.url), {
    type: 'module',
  });
  #loading: Deferred<{ fromCache: boolean }> | null = null;
  #analysis: Deferred<PositionLines | null> | null = null;
  #id = 0;

  constructor() {
    this.#worker.onmessage = ({ data }: MessageEvent<StockfishReply>) => this.#receive(data);
    this.#worker.onerror = (event) => this.#fail(event.message || 'توقف محرك التحليل');
  }

  load(): Promise<{ fromCache: boolean }> {
    this.#loading = deferred();
    this.#send({ type: 'load' });
    return this.#loading.promise;
  }

  analyze(moves: readonly string[]): Promise<PositionLines | null> {
    return this.#ask((id) => ({ type: 'analyze', id, moves }));
  }

  probe(fen: string, limit?: SearchLimit): Promise<PositionLines | null> {
    return this.#ask((id) => ({ type: 'probe', id, fen, ...(limit ? { limit } : {}) }));
  }

  stop(): void {
    if (this.#analysis) this.#send({ type: 'stop' });
  }

  close(): void {
    this.#worker.terminate();
    this.#fail('أُغلق محرك التحليل');
  }

  #ask(request: (id: number) => StockfishRequest): Promise<PositionLines | null> {
    if (this.#analysis) throw new Error('المحرك يحلل موقفًا آخر');
    this.#analysis = deferred();
    this.#id += 1;
    this.#send(request(this.#id));
    return this.#analysis.promise;
  }

  #send(message: StockfishRequest): void {
    this.#worker.postMessage(message);
  }

  #receive(message: StockfishReply): void {
    if (message.type === 'load-failed') return this.#fail(message.message);
    if (message.type === 'ready') {
      this.#loading?.resolve({ fromCache: message.fromCache });
      this.#loading = null;
      return;
    }
    if (message.id !== this.#id) return;
    const analysis = this.#analysis;
    this.#analysis = null;
    if (message.type === 'result') analysis?.resolve(message.lines);
    else analysis?.reject(new Error(message.message));
  }

  #fail(message: string): void {
    const error = new Error(message);
    this.#loading?.reject(error);
    this.#analysis?.reject(error);
    this.#loading = null;
    this.#analysis = null;
  }
}

/** 1.2 ميجا. بعد دقيقة بدون نتيجة نعتبر الشبكة متوقفة. */
const LOAD_LIMIT_MS = 60_000;

/** محرك جاهز للتحليل. ينزل مرة وحدة ثم يُقرأ من المحفوظ. */
export async function startStockfish(): Promise<Stockfish> {
  const engine = new Stockfish();
  try {
    await withActiveLimit(engine.load(), LOAD_LIMIT_MS, 'تحميل محرك التحليل توقف');
    return engine;
  } catch (error) {
    engine.close();
    throw error;
  }
}

import type { LoadReport, MaiaReply, MaiaRequest } from './protocol';
import type { MaiaInput, MaiaResult } from './session';

interface Waiting<T> {
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

/** باب الواجهة إلى Maia. كل الحساب داخل الـ Worker. */
export class Maia {
  readonly #worker = new Worker(new URL('./maia.worker.ts', import.meta.url), { type: 'module' });
  readonly #evaluations = new Map<number, Waiting<MaiaResult>>();
  #loading: Waiting<LoadReport> | null = null;
  #onProgress: (ratio: number) => void = () => undefined;
  #nextId = 1;

  constructor() {
    this.#worker.onmessage = ({ data }: MessageEvent<MaiaReply>) => this.#receive(data);
    this.#worker.onerror = (event) => this.#failAll(event.message || 'توقف المحرك');
  }

  /** onProgress من 0 إلى 1، ويُستدعى فقط إذا فيه تحميل من الشبكة. */
  load(onProgress: (ratio: number) => void): Promise<LoadReport> {
    this.#onProgress = onProgress;
    return new Promise((resolve, reject) => {
      this.#loading = { resolve, reject };
      this.#send({ type: 'load' });
    });
  }

  evaluate(input: MaiaInput): Promise<MaiaResult> {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      this.#evaluations.set(id, { resolve, reject });
      this.#send({ type: 'evaluate', id, input });
    });
  }

  close(): void {
    this.#worker.terminate();
    this.#failAll('أُغلق المحرك');
  }

  #send(message: MaiaRequest): void {
    this.#worker.postMessage(message);
  }

  #receive(message: MaiaReply): void {
    switch (message.type) {
      case 'progress':
        this.#onProgress(message.ratio);
        break;
      case 'ready':
        this.#loading?.resolve(message.report);
        this.#loading = null;
        break;
      case 'load-failed':
        this.#failAll(message.message);
        break;
      case 'result':
        this.#evaluations.get(message.id)?.resolve(message.result);
        this.#evaluations.delete(message.id);
        break;
      case 'failed':
        this.#evaluations.get(message.id)?.reject(new Error(message.message));
        this.#evaluations.delete(message.id);
        break;
    }
  }

  #failAll(message: string): void {
    const error = new Error(message);
    this.#loading?.reject(error);
    this.#loading = null;
    for (const waiting of this.#evaluations.values()) waiting.reject(error);
    this.#evaluations.clear();
  }
}

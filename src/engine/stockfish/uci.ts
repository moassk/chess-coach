import { ANALYSIS_LIMIT, parseInfo, type EngineLine, type PositionLines } from './lines';

/** يحلل موقفًا واحدًا كل مرة. null إذا أوقفه stop قبل أن يكمل. */
export interface AnalysisEngine {
  analyze(moves: readonly string[]): Promise<PositionLines | null>;
  /** موقف مباشر خارج المباراة، مثل «لو مرّرت دورك». lines عدد النقلات المطلوبة */
  probe(fen: string, lines?: number): Promise<PositionLines | null>;
  /** المحرك ينتبه كل فترة، فالموقف القصير قد يكمل بدل أن يتوقف. */
  stop(): void;
}

/** يتكلم مع Stockfish بأوامر UCI. لا يعرف هل هو داخل Worker أو Node. */
export class UciEngine implements AnalysisEngine {
  readonly #send: (command: string) => void;
  #onLine: (line: string) => void = () => undefined;
  #stopped = false;
  #searching = false;
  #lineCount = 0;

  constructor(send: (command: string) => void) {
    this.#send = send;
  }

  /** كل سطر من المحرك يمر هنا. */
  receive(line: string): void {
    this.#onLine(line);
  }

  async prepare(): Promise<void> {
    await this.#ask(['uci'], 'uciok');
    await this.#ask(['isready'], 'readyok');
  }

  /** النقلات من بداية المباراة، عشان المحرك يعرف تكرار الموقف. */
  analyze(moves: readonly string[]): Promise<PositionLines | null> {
    const played = moves.length > 0 ? ` moves ${moves.join(' ')}` : '';
    return this.#search(`startpos${played}`, ANALYSIS_LIMIT.lines);
  }

  probe(fen: string, lines: number = ANALYSIS_LIMIT.lines): Promise<PositionLines | null> {
    return this.#search(`fen ${fen}`, lines);
  }

  async #search(position: string, lineCount: number): Promise<PositionLines | null> {
    this.#stopped = false;
    const setup = lineCount === this.#lineCount ? [] : [`setoption name MultiPV value ${lineCount}`];
    this.#lineCount = lineCount;
    // نمسح ذاكرته، فنفس الموقف يعطي نفس الجواب دائمًا مهما كان الذي قبله
    await this.#ask([...setup, 'ucinewgame', 'isready'], 'readyok');
    if (this.#stopped) return null;
    const lines: EngineLine[] = [];
    this.#searching = true;
    await this.#ask(
      [`position ${position}`, `go depth ${ANALYSIS_LIMIT.depth}`],
      'bestmove',
      (text) => {
        const info = parseInfo(text);
        // كل عمق يكتب فوق الذي قبله
        if (info) lines[info.rank - 1] = info.line;
      },
    );
    this.#searching = false;
    return this.#stopped ? null : lines;
  }

  stop(): void {
    this.#stopped = true;
    if (this.#searching) this.#send('stop');
  }

  /** يرسل الأوامر وينتظر السطر الذي يبدأ بالجواب. */
  #ask(commands: string[], answer: string, onLine: (line: string) => void = () => undefined) {
    return new Promise<void>((resolve) => {
      this.#onLine = (line) => {
        if (line.startsWith(answer)) {
          this.#onLine = () => undefined;
          resolve();
        } else {
          onLine(line);
        }
      };
      for (const command of commands) this.#send(command);
    });
  }
}

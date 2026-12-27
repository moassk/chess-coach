import { Game, otherColor, type Color, type Outcome, type Position, type Step } from './game';

export interface MoveRequest {
  fen: string;
  strength: number;
  playerPoints: number;
}

export interface Opponent {
  /** يجهّز المحرك مبكرًا. onProgress من 0 إلى 1 إذا فيه تحميل. */
  prepare(onProgress: (ratio: number) => void): Promise<void>;
  choose(request: MoveRequest): Promise<string>;
}

export interface MatchOptions {
  playerColor: Color;
  strength: number;
  playerPoints: number;
  opponent: Opponent;
  /** مباراة محفوظة تكمل من موقفها */
  moves?: readonly string[];
}

/** كل ما تعرضه الشاشة. كائن جديد مع كل تغيير. */
export interface MatchView {
  position: Position;
  /** النقلات من بداية المباراة: «e2e4» */
  moves: readonly string[];
  outcome: Outcome | null;
  /** الخصم يحسب نقلته */
  thinking: boolean;
  /** الخصم لم يستطع اللعب، والمباراة في مكانها */
  failed: boolean;
  /** نسبة تحميل المحرك لأول مرة. null إذا لا يوجد تحميل */
  download: number | null;
}

/** أقل وقت قبل ظهور رد الخصم، عشان ما يبان الرد كأنه فوري. */
export const MINIMUM_REPLY_MS = 500;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** مباراة بين اللاعب والخصم. لا تعرف شيئًا عن الواجهة ولا عن المحرك. */
export class Match {
  readonly playerColor: Color;
  readonly strength: number;
  readonly #options: MatchOptions;
  readonly #game: Game;
  readonly #listeners = new Set<() => void>();
  #view: MatchView;
  /** يزيد مع كل طلب أو نهاية، فالرد المتأخر على طلب قديم يُهمل. */
  #turn = 0;

  constructor(options: MatchOptions) {
    this.#options = options;
    this.playerColor = options.playerColor;
    this.strength = options.strength;
    const moves = options.moves ?? [];
    this.#game = new Game(moves);
    this.#view = {
      position: this.#game.position,
      moves,
      outcome: this.#game.position.outcome,
      thinking: false,
      failed: false,
      download: null,
    };
  }

  get view(): MatchView {
    return this.#view;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  start(): void {
    const showDownload = (ratio: number) => {
      const download = ratio < 1 ? ratio : null;
      if (download !== this.#view.download) this.#update({ download });
    };
    // إذا فشل هنا تُعاد المحاولة وقت دور الخصم، وعندها تظهر الرسالة
    this.#options.opponent.prepare(showDownload).catch(() => this.#update({ download: null }));
    this.#continue();
  }

  /** نقلة اللاعب. */
  play(uci: string): void {
    const { outcome, position } = this.#view;
    if (outcome || position.turn !== this.playerColor) throw new Error('ليس دور اللاعب');
    this.#play(uci);
  }

  preview(from: string, to: string): { fen: string; steps: readonly Step[] } {
    return this.#game.preview(from, to);
  }

  resign(): void {
    if (this.#view.outcome) return;
    this.#turn += 1;
    this.#update({
      outcome: { winner: otherColor(this.playerColor), reason: 'resignation' },
      thinking: false,
      failed: false,
    });
  }

  /** بعد فشل الخصم: يطلب نقلته من جديد لنفس الموقف. */
  retry(): void {
    if (this.#view.failed) this.#continue();
  }

  /** اللاعب ترك المباراة: أي رد قادم يُهمل. */
  abandon(): void {
    this.#turn += 1;
    this.#listeners.clear();
  }

  #play(uci: string): void {
    this.#game.play(uci);
    this.#continue([...this.#view.moves, uci]);
  }

  /** يعرض الموقف الحالي، وإذا كان دور الخصم يطلب نقلته. */
  #continue(moves = this.#view.moves): void {
    const { position } = this.#game;
    const { outcome } = position;
    const thinking = !outcome && position.turn !== this.playerColor;
    this.#update({ position, moves, outcome, thinking, failed: false });
    if (thinking) void this.#askOpponent(position.fen);
  }

  async #askOpponent(fen: string): Promise<void> {
    this.#turn += 1;
    const turn = this.#turn;
    const { opponent, strength, playerPoints } = this.#options;
    try {
      const [uci] = await Promise.all([
        opponent.choose({ fen, strength, playerPoints }),
        wait(MINIMUM_REPLY_MS),
      ]);
      if (turn !== this.#turn) return;
      this.#play(uci);
    } catch {
      if (turn === this.#turn) this.#update({ thinking: false, failed: true, download: null });
    }
  }

  #update(change: Partial<MatchView>): void {
    this.#view = { ...this.#view, ...change };
    for (const listener of this.#listeners) listener();
  }
}

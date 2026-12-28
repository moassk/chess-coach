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

/** المدرب يُسأل بعد كل نقلة للاعب، قبل أن يظهر رد الخصم. true: أوقف المباراة. */
export type Referee = (moves: readonly string[]) => Promise<boolean>;

export interface MatchOptions {
  playerColor: Color;
  strength: number;
  playerPoints: number;
  opponent: Opponent;
  /** مباراة محفوظة تكمل من موقفها */
  moves?: readonly string[];
  /** في التدريب فقط */
  referee?: Referee;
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
  /** المدرب أوقف المباراة بعد نقلتك، ورد الخصم جاهز ومخفي. يكمل بـ undo أو resume */
  stopped: boolean;
  /** نسبة تحميل المحرك لأول مرة. null إذا لا يوجد تحميل */
  download: number | null;
}

/** أقل وقت قبل ظهور رد الخصم، عشان ما يبان الرد كأنه فوري. */
export const MINIMUM_REPLY_MS = 500;

/**
 * أقصى ما ننتظر المدرب زيادة، بعد أن يجهز رد الخصم. إذا لم يقرر يظهر الرد ويسقط التوقف.
 * يُراجع بعد القياس على الآيفون (/speed): docs/STATUS.md.
 */
export const COACH_WAIT_MS = 500;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const coachIsLate = () => wait(COACH_WAIT_MS).then(() => false);

/** مباراة بين اللاعب والخصم. لا تعرف شيئًا عن الواجهة ولا عن المحرك. */
export class Match {
  readonly playerColor: Color;
  readonly strength: number;
  readonly #options: MatchOptions;
  #game: Game;
  readonly #listeners = new Set<() => void>();
  #view: MatchView;
  /** يزيد مع كل طلب أو نهاية، فالرد المتأخر على طلب قديم يُهمل. */
  #turn = 0;
  /** رد الخصم المخفي أثناء توقف المدرب */
  #hiddenReply: string | null = null;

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
      stopped: false,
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
    // أثناء توقف المدرب الدور للخصم، فهذا يمنع النقلة أيضًا
    if (outcome || position.turn !== this.playerColor) throw new Error('ليس دور اللاعب');
    this.#play(uci);
  }

  preview(from: string, to: string): { fen: string; steps: readonly Step[] } {
    return this.#game.preview(from, to);
  }

  resign(): void {
    if (this.#view.outcome) return;
    this.#turn += 1;
    this.#hiddenReply = null;
    this.#update({
      outcome: { winner: otherColor(this.playerColor), reason: 'resignation' },
      thinking: false,
      failed: false,
      stopped: false,
    });
  }

  /** هل عند اللاعب نقلة يرجعها. */
  get canUndo(): boolean {
    return !this.#view.outcome && this.#lastOwnMove() >= 0;
  }

  /** «تراجع»: يرجع آخر نقلة للاعب، ومعها رد الخصم إن وُجد. الدور يرجع للاعب. */
  undo(): void {
    if (!this.canUndo) return;
    this.#turn += 1;
    const moves = this.#view.moves.slice(0, this.#lastOwnMove());
    this.#game = new Game(moves);
    this.#continue(moves);
  }

  /** بعد توقف المدرب: تبقى النقلة ويظهر رد الخصم. */
  resume(): void {
    const reply = this.#hiddenReply;
    if (reply !== null) this.#play(reply);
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
    const calm = { failed: false, stopped: false };
    this.#hiddenReply = null;
    // جمود بنقلتك: المدرب قد يرجّعها قبل أن تنتهي المباراة
    if (this.#options.referee && outcome?.reason === 'stalemate' && position.turn !== this.playerColor) {
      this.#update({ position, moves, outcome: null, thinking: true, ...calm });
      void this.#askBeforeEnd(outcome);
      return;
    }
    this.#update({ position, moves, outcome, thinking, ...calm });
    if (thinking) void this.#askOpponent(position.fen);
  }

  async #askOpponent(fen: string): Promise<void> {
    this.#turn += 1;
    const turn = this.#turn;
    const { opponent, strength, playerPoints } = this.#options;
    const verdict = this.#askReferee();
    try {
      const [uci] = await Promise.all([
        opponent.choose({ fen, strength, playerPoints }),
        wait(MINIMUM_REPLY_MS),
      ]);
      const stop = verdict !== null && (await Promise.race([verdict, coachIsLate()]));
      if (turn !== this.#turn) return;
      if (!stop) return this.#play(uci);
      this.#hiddenReply = uci;
      this.#update({ thinking: false, stopped: true });
    } catch {
      if (turn === this.#turn) this.#update({ thinking: false, failed: true, download: null });
    }
  }

  async #askBeforeEnd(outcome: Outcome): Promise<void> {
    this.#turn += 1;
    const turn = this.#turn;
    const late = wait(MINIMUM_REPLY_MS).then(coachIsLate);
    const stop = await Promise.race([this.#askReferee() ?? false, late]);
    if (turn !== this.#turn) return;
    this.#update(stop ? { thinking: false, stopped: true } : { thinking: false, outcome });
  }

  /** null بدون مدرب، أو إذا بدأ الخصم المباراة. خطأ المدرب لا يوقف اللعب. */
  #askReferee(): Promise<boolean> | null {
    const { referee } = this.#options;
    if (!referee || this.#lastOwnMove() < 0) return null;
    return referee(this.#view.moves).catch(() => false);
  }

  /** رقم آخر نقلة للاعب في moves، وسالب إذا لم يلعب بعد. */
  #lastOwnMove(): number {
    const last = this.#view.moves.length - 1;
    return last % 2 === (this.playerColor === 'w' ? 0 : 1) ? last : last - 1;
  }

  #update(change: Partial<MatchView>): void {
    this.#view = { ...this.#view, ...change };
    for (const listener of this.#listeners) listener();
  }
}

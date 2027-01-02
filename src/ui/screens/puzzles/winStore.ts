import type { CoachId } from '../../../coach/coaches';
import { DEEPER_LIMIT } from '../../../coach/drills/judge';
import { answerSay, punishment, type DrillMove } from '../../../coach/drills/words';
import { LIMITS } from '../../../coach/limits';
import type { ShowStep } from '../../../coach/talk/showMe';
import { endedText } from '../../../coach/wins/words';
import { winChance } from '../../../coach/winChance';
import { Game, type Color, type Position, type Step } from '../../../engine/game';
import { MINIMUM_REPLY_MS, type Opponent } from '../../../engine/match';
import type { PositionLines, SearchLimit } from '../../../engine/stockfish/lines';

/** فرصتك بعد نقلتك أقل من هذا: ضاع الفوز. */
export const LOST_BELOW = 60;
export const RETRIES = 3;
/** المحرك لم يجب: نكمل اللعب بلا حكم */
const JUDGE_WAIT_MS = 6000;

export type WinPhase = 'mine' | 'judging' | 'his' | 'failed' | 'lost' | 'answer' | 'won';

export interface WinLoss {
  /** رقم النقلة التي ضيّعته */
  ply: number;
  uci: string;
  /** سببها المثبت، أو أقوى رد عليها */
  text: string;
  reply: string | null;
  /** بعد آخر إعادة: الأفضل وخطه */
  best: { uci: string; text: string; steps: readonly ShowStep[] } | null;
}

export interface WinView {
  phase: WinPhase;
  position: Position;
  /** لعبت نقلة بعد البداية أو الإعادة */
  hasPlayed: boolean;
  loss: WinLoss | null;
  retriesLeft: number;
  /** نسبة تحميل الخصم. null: لا تحميل */
  download: number | null;
}

export interface WinOptions {
  /** نقلات المباراة قبل الموقف، أو موقف وحده */
  moves: readonly string[];
  startFen?: string;
  player: Color;
  coachId: CoachId;
  strength: number;
  playerPoints: number;
  opponent: Opponent;
  probe: (fen: string, limit?: SearchLimit) => Promise<PositionLines | null>;
  /** أول ضياع، والفوز. clean: بلا إعادة */
  onResult: (result: { won: boolean; clean: boolean }) => void;
}

/** نقلة لك حكم عليها المحرك. */
interface Judged {
  ply: number;
  uci: string;
  before: PositionLines;
  after: PositionLines;
  loss: number;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const within = <T>(answer: Promise<T | null>): Promise<T | null> =>
  Promise.race([answer.catch(() => null), wait(JUDGE_WAIT_MS).then(() => null)]);

/**
 * «كمّل الفوز»: موقف كنت فايزًا فيه، تلعبه إلى النهاية ضد الخصم نفسه. ليست مباراة: لا تُسجل ولا تلمس أي سجل،
 * وكل ما يخرج منها onResult. لا تعرف شيئًا عن الواجهة.
 */
export class WinStore {
  readonly #options: WinOptions;
  readonly #listeners = new Set<() => void>();
  #moves: readonly string[];
  #game: Game;
  #judged: Judged[] = [];
  /** تحليل الموقف الذي عليك الدور فيه */
  #before: Promise<PositionLines | null> = Promise.resolve(null);
  #view: WinView;
  /** يزيد مع كل تغيير في المسار، فالجواب المتأخر يُهمل */
  #turn = 0;

  constructor(options: WinOptions) {
    this.#options = options;
    this.#moves = options.moves;
    this.#game = new Game(options.moves, options.startFen);
    this.#view = {
      phase: 'mine',
      position: this.#game.position,
      hasPlayed: false,
      loss: null,
      retriesLeft: RETRIES,
      download: null,
    };
  }

  get view(): WinView {
    return this.#view;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  start(): void {
    const show = (ratio: number) => {
      const download = ratio < 1 ? ratio : null;
      if (download !== this.#view.download) this.#update({ download });
    };
    // إذا فشل هنا تُعاد المحاولة وقت دوره، وعندها تظهر الرسالة
    this.#options.opponent.prepare(show).catch(() => this.#update({ download: null }));
    this.#myTurn();
  }

  preview(from: string, to: string): { fen: string; steps: readonly Step[] } {
    return this.#game.preview(from, to);
  }

  play(uci: string): void {
    if (this.#view.phase !== 'mine') throw new Error('ليس دور اللاعب');
    const before = this.#before;
    this.#advance(uci);
    this.#update({ phase: 'judging', position: this.#game.position, hasPlayed: true });
    void this.#judge(uci, before);
  }

  /** «أعد من هنا»: قبل النقلة التي ضيّعته. */
  retry(): void {
    const { phase, loss, retriesLeft } = this.#view;
    if (phase !== 'lost' || !loss || retriesLeft === 0) return;
    this.#turn += 1;
    this.#moves = this.#moves.slice(0, loss.ply);
    this.#game = new Game(this.#moves, this.#options.startFen);
    this.#judged = this.#judged.filter(({ ply }) => ply < loss.ply);
    this.#update({ phase: 'mine', position: this.#game.position, loss: null, retriesLeft: retriesLeft - 1, hasPlayed: false });
    this.#myTurn();
  }

  /** الخصم لم يستطع اللعب: يُطلب من جديد. */
  again(): void {
    if (this.#view.phase === 'failed') void this.#askOpponent();
  }

  /** خرجت: أي جواب قادم يُهمل. */
  close(): void {
    this.#turn += 1;
    this.#listeners.clear();
  }

  #advance(uci: string): void {
    this.#game.play(uci);
    this.#moves = [...this.#moves, uci];
  }

  #myTurn(): void {
    this.#before = within(this.#options.probe(this.#game.position.fen));
  }

  /** بعد نقلتك، قبل رده: انتهت؟ ضاع الفوز؟ */
  async #judge(uci: string, asked: Promise<PositionLines | null>): Promise<void> {
    this.#turn += 1;
    const turn = this.#turn;
    const { player, probe, onResult } = this.#options;
    const { fen, outcome } = this.#game.position;
    const ply = this.#moves.length - 1;
    if (outcome?.winner === player) {
      this.#update({ phase: 'won' });
      onResult({ won: true, clean: this.#view.retriesLeft === RETRIES });
      return;
    }
    const [before, after] = await Promise.all([asked, outcome ? [] : within(probe(fen))]);
    if (turn !== this.#turn) return;
    if (before && after) this.#judged.push(this.#judgment(ply, uci, before, after));
    if (outcome) return this.#lose(this.#blame(ply) ?? this.#last(ply, uci, before));
    const chance = after?.[0] ? 100 - winChance(after[0].score) : 100;
    if (chance < LOST_BELOW) {
      const blamed = this.#blame(ply);
      // عمق أكبر يؤكد: لا نقول «ضاع» من حساب سريع
      const [deeper] = (blamed && (await within(probe(fen, DEEPER_LIMIT)))) || [];
      if (turn !== this.#turn) return;
      if (blamed && deeper && 100 - winChance(deeper.score) < LOST_BELOW) return this.#lose(blamed);
    }
    void this.#askOpponent();
  }

  #judgment(ply: number, uci: string, before: PositionLines, after: PositionLines): Judged {
    const [best] = before;
    const { outcome } = this.#game.position;
    const left = after[0] ? 100 - winChance(after[0].score) : outcome ? 50 : 100;
    return { ply, uci, before, after, loss: best ? winChance(best.score) - left : 0 };
  }

  /** النقلة التي ضيّعته: الأخيرة إذا كانت خطأ، وإلا أكبر خسارة قبلها. null: لا نقلة تستحق اللوم. */
  #blame(ply: number): Judged | null {
    const last = this.#judged.find((one) => one.ply === ply);
    if (last && last.loss >= LIMITS.mistake) return last;
    const [biggest] = [...this.#judged].sort((a, b) => b.loss - a.loss || b.ply - a.ply);
    return biggest && biggest.loss >= LIMITS.weak ? biggest : null;
  }

  /** انتهت ولا حكم للمحرك: آخر نقلة لك. */
  #last(ply: number, uci: string, before: PositionLines | null): Judged {
    return { ply, uci, before: before ?? [], after: [], loss: 0 };
  }

  async #askOpponent(): Promise<void> {
    this.#turn += 1;
    const turn = this.#turn;
    this.#update({ phase: 'his' });
    const { opponent, strength, playerPoints, player } = this.#options;
    try {
      const asked = opponent.choose({ fen: this.#game.position.fen, strength, playerPoints });
      const [uci] = await Promise.all([asked, wait(MINIMUM_REPLY_MS)]);
      if (turn !== this.#turn) return;
      this.#advance(uci);
    } catch {
      if (turn === this.#turn) this.#update({ phase: 'failed', download: null });
      return;
    }
    const { position } = this.#game;
    this.#update({ position });
    if (position.outcome) {
      const ply = this.#moves.length - 2;
      const own = this.#moves[ply];
      if (position.outcome.winner === player || !own) return;
      return this.#lose(this.#blame(ply) ?? this.#last(ply, own, null));
    }
    this.#update({ phase: 'mine' });
    this.#myTurn();
  }

  #lose({ ply, uci, before, after }: Judged): void {
    const { player, coachId, startFen, onResult } = this.#options;
    const { outcome } = this.#game.position;
    const isFirst = this.#view.retriesLeft === RETRIES;
    const isLast = this.#view.retriesLeft === 0;
    const move: DrillMove = {
      moves: this.#moves.slice(0, ply),
      uci,
      previous: undefined,
      before,
      after,
      pass: null,
      coachId,
      ...(startFen ? { startFen } : {}),
    };
    const isKnown = before.length > 0 && before[0]?.pv[0] !== uci;
    // انتهت بتكرار أو كش مات: النهاية نفسها هي الخبر، إلا الجمود فله سببه
    const isEnd = outcome !== null && outcome.reason !== 'stalemate';
    const said = isKnown && !isEnd ? punishment(move, 0) : null;
    const best = before[0]?.pv[0];
    const answer = isLast && isKnown && best ? answerSay(move) : null;
    this.#turn += 1;
    this.#update({
      phase: isLast ? 'answer' : 'lost',
      loss: {
        ply,
        uci,
        text: said?.text ?? (outcome ? endedText(outcome, player) : ''),
        reply: said?.reply ?? null,
        best: answer && best ? { uci: best, text: answer.say.text, steps: answer.steps } : null,
      },
    });
    if (isFirst) onResult({ won: false, clean: false });
  }

  /** الموقف قبل النقلة التي ضيّعته، والموقف بعدها، للرقعة. */
  positionAt(ply: number, uci: string): Position {
    return new Game([...this.#moves.slice(0, ply), uci], this.#options.startFen).position;
  }

  #update(change: Partial<WinView>): void {
    this.#view = { ...this.#view, ...change };
    for (const listener of this.#listeners) listener();
  }
}

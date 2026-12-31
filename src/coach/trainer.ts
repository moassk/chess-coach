import { Game, type Color, type Step } from '../engine/game';
import type { MatchView, Referee } from '../engine/match';
import { FenTrail } from '../engine/replay';
import { Scene } from '../engine/scene';
import { WIDE_LIMIT, type PositionLines, type SearchLimit } from '../engine/stockfish/lines';
import {
  abuSalehExplains,
  abuSalehSays,
  askedWords,
  BEFORE_FIRST_MOVE,
  MATE_HINT,
  THINK_WORDS,
  TRAINING_WORDS,
  TRY_ANOTHER,
  type Speech,
} from './abuSaleh';
import { commentOnRound, whyHePlayed, type Chattiness, type Round } from './comment';
import type { CoachFinding, MistakeReason, YourMove } from './findings';
import { provenMate } from './explain';
import { dangerOf, passPosition } from './hisMove';
import { thinkAbout } from './improve';
import {
  answerThreat,
  isThreat,
  stopForLoss,
  stopForThreat,
  type AskedThreat,
  type Stop,
} from './stops';
import { ThinkSession, type ThinkInput, type ThinkState, type ThinkView } from './thinking';
import { readYourMove, type YourMoveInput } from './yourMove';

/** ما يحتاجه المدرب من المحرك. null: تعطل، أو تغيّرت المباراة قبل الجواب. */
export interface CoachEngine {
  position(ply: number): Promise<PositionLines | null>;
  probe(fen: string, limit?: SearchLimit): Promise<PositionLines | null>;
}

/** سؤال «وش أهدد الحين؟» أو «من وين أهدد بكش مات؟»، وجوابه. منه يُحسب هدف «رؤية التهديد» في الخطوة 8. */
export interface Question {
  n: number;
  right: boolean;
  wrongTaps: number;
}

/** تنبيه قاله المدرب بلا توقف: كش مات فاتك، أو جمود رجّعه، أو تهديد كش مات. */
export const ALERT_KINDS = ['missed-mate', 'stalemate', 'mate-threat'] as const;
export interface TrainingAlert {
  kind: (typeof ALERT_KINDS)[number];
  /** رقم نقلتك */
  n: number;
}

/** خطة مشيت عليها في المباراة. */
export interface TrainingPlan {
  /** نوعها. أسماؤها عند من يبني الخطط */
  kind: string;
  /** رقم نقلتك في بدايتها ونهايتها. to فاضي: ما زالت مفتوحة وقت الحفظ */
  from: number;
  to: number | null;
}

/** يُحفظ مع المباراة، فالإكمال بعد الإغلاق لا يعيد التوقفات من أولها. */
export interface TrainingLog {
  stops: readonly Stop[];
  questions: readonly Question[];
  /** المباريات قبل الخطوة 7هـ بلا هذين */
  alerts?: readonly TrainingAlert[];
  plans?: readonly TrainingPlan[];
}
export const EMPTY_LOG: TrainingLog = { stops: [], questions: [] };

/** ما يعرضه المدرب على الرقعة بدل الموقف: عقاب نقلتك قبل أن ترجع. */
export interface Demo {
  fen: string;
  steps: readonly Step[];
}

export interface TrainerView {
  speech: Speech;
  /** المربعات الملوّنة. في الشرح والتوقف فقط، لأن تلوينها مع التلميح يكشف الجواب */
  focus: readonly string[];
  /** الضغطة على الرقعة جواب على سؤال، وليست نقلة */
  asking: boolean;
  /** المدرب يعرض العقاب، والرقعة لا تقبل شيئًا */
  showing: boolean;
  demo: Demo | null;
  /** خطوات «وش أسوي؟». تبقى بعد الجواب إلى أن تلعب */
  think: ThinkView | null;
}

/** المباراة التي يدربها. */
export interface TrainedMatch {
  readonly view: MatchView;
  undo(): void;
}

export interface TrainerOptions {
  playerColor: Color;
  engine: CoachEngine;
  /** من الإعدادات وقت السؤال، فتغييرها أثناء المباراة يعمل */
  limit: () => number;
  style: () => Chattiness;
  log?: TrainingLog;
}

/** كم تبقى نقلتك ظاهرة قبل العقاب، وكم يبقى العقاب قبل أن ترجع. */
export const SHOW_MOVE_MS = 700;
export const SHOW_PUNISHMENT_MS = 1600;
/**
 * بعد رد الخصم: كم يبقى كلامه القديم إذا لم يجهز الجديد. أكثر المواقف تجهز قبلها، فلا يومض النص،
 * وبعدها يصير الكلام عن رقعة قديمة.
 */
const STALE_MS = 300;
/**
 * سؤاله يصل بعد رده بلحظة، وقد تكون بدأت نقلتك. الضغطة التي تصل معه ليست جوابًا.
 */
export const ANSWER_AFTER_MS = 400;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type OpenQuestion = { threat: AskedThreat; n: number; wrongTaps: number; askedAt: number };
type Loss = { finding: MistakeReason | YourMove; stops: readonly Stop[]; punishment: string | null };

/**
 * أبو صالح أثناء مباراة التدريب: يحكم على نقلتك قبل أن يظهر رده، ويعلّق بعده، ويوقفك ويسألك.
 * لا يعرف الواجهة. لا يُنشأ في التدريب الهادي ولا المصنفة.
 */
export class Trainer {
  readonly #options: TrainerOptions;
  readonly #listeners = new Set<() => void>();
  #match: TrainedMatch | null = null;
  #view: TrainerView;
  #log: TrainingLog;
  /** يزيد مع كل نقلة، فجواب المحرك المتأخر عن موقف قديم يُهمل */
  #turn = 0;
  #moves: readonly string[] = [];
  readonly #fens = new FenTrail();
  #yours: YourMoveInput | null = null;
  /** جاهز بعد أن يصل تحليل الموقف بعد رده */
  #round: Promise<Round | null> = Promise.resolve(null);
  #question: OpenQuestion | null = null;
  /** «وش أسوي؟» مفتوحة على الموقف الحالي */
  #thinking: ThinkSession | null = null;
  /** قرار التوقف، ويُعتمد فقط إذا أوقفت المباراة فعلًا: قد يصل بعد المهلة */
  #loss: Loss | null = null;
  /** رجعت نقلة وننتظر غيرها */
  #returned: Loss | null = null;
  readonly #alerted = new Set<string>();
  readonly #said = new Map<CoachFinding['kind'], number>();

  constructor(options: TrainerOptions) {
    this.#options = options;
    this.#log = options.log ?? EMPTY_LOG;
    const speech = TRAINING_WORDS.greet(options.playerColor === 'w');
    this.#view = { speech, focus: [], asking: false, showing: false, demo: null, think: null };
  }

  get view(): TrainerView {
    return this.#view;
  }

  get log(): TrainingLog {
    return this.#log;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  attach(match: TrainedMatch): void {
    this.#match = match;
    const { moves } = match.view;
    if (moves.length === 0) return;
    // مباراة محفوظة: نقلته الأخيرة قديمة، فلا يعلّق عليها. جاهزة لزر «ليش؟»
    this.#moves = moves;
    const isYours = match.view.position.turn === this.#options.playerColor;
    if (isYours) this.#round = this.#readRound(moves);
    this.#update({ speech: TRAINING_WORDS.resume });
    if (isYours) void this.#reopenQuestion(numberOf(moves.length));
  }

  /** أُغلق التطبيق وسؤال التهديد مفتوح: يرجع مفتوحًا، لأنه محسوب من التوقفات وبلا جواب. */
  async #reopenQuestion(n: number): Promise<void> {
    const { stops, questions } = this.#log;
    const last = stops[stops.length - 1];
    if (last?.kind !== 'threat' || last.n !== n || questions.some((one) => one.n === n)) return;
    const turn = this.#turn;
    const round = await this.#round;
    const threat = round && whyHePlayed(round);
    if (turn !== this.#turn || !threat || !isThreat(threat) || this.#thinking) return;
    this.#ask(threat, n);
  }

  /** بعد نقلتك وقبل رد الخصم: هل يوقف المباراة؟ */
  readonly judge: Referee = async (moves) => {
    const ply = moves.length;
    this.#loss = null;
    const input = await this.#inputFor(moves, ply);
    this.#yours = input;
    if (!input) return false;
    const finding = readYourMove(input);
    const move = { n: numberOf(ply - 1), uci: input.uci, finding };
    const stops = stopForLoss(this.#log.stops, move, this.#options.limit());
    if (!stops || !finding) return false;
    this.#loss = { finding, stops, punishment: punishmentOf(input, finding) };
    return true;
  };

  /** يُستدعى مع كل تغيير في المباراة. */
  follow(): void {
    const view = this.#match?.view;
    if (!view) return;
    if (view.outcome) {
      this.#turn += 1;
      this.#question = null;
      this.#thinking = null;
      this.#update({ ...QUIET, speech: TRAINING_WORDS.over });
      return;
    }
    if (view.stopped) {
      if (this.#loss && !this.#view.showing) void this.#punish(this.#loss);
      return;
    }
    if (view.moves.join() === this.#moves.join()) return;
    const wentBack = view.moves.length < this.#moves.length;
    this.#moves = view.moves;
    this.#turn += 1;
    this.#question = null;
    this.#thinking = null;
    if (!wentBack) this.#returned = null;
    if (view.position.turn !== this.#options.playerColor) {
      // لعبت: ما كان ملوّنًا أو مسؤولًا عنه يخص الموقف القديم. الكلام يبقى إلى أن يرد
      this.#update({ ...QUIET });
      return;
    }
    this.#round = this.#readRound(view.moves);
    // بعد «تراجع» أو رجوع نقلتك، الكلام عن نقلته قيل من قبل. نجهزه لزر «ليش؟» فقط
    if (!wentBack && view.moves.length > 0) void this.#speakAboutRound(this.#turn);
  }

  /** ضغطة على الرقعة وهو يسأل. */
  answer(square: string): void {
    if (this.#thinking) return this.#showThinking(this.#thinking.answer(square));
    const question = this.#question;
    if (!question) return;
    const { threat, wrongTaps, askedAt } = question;
    if (performance.now() - askedAt < ANSWER_AFTER_MS) return;
    const result = answerThreat(threat, square, wrongTaps);
    if (result === 'wrong') {
      question.wrongTaps += 1;
      this.#update({ speech: askedWords(threat).wrong() });
    } else {
      this.#closeQuestion(result === 'right' ? square : null);
    }
  }

  /** «ليش؟»: السؤال المفتوح، أو النقلة التي رجعت، أو نقلته الأخيرة. */
  async why(): Promise<void> {
    if (this.#view.showing) return;
    if (this.#thinking?.state.asking) return this.#showThinking(this.#thinking.explain());
    if (this.#question) return this.#closeQuestion(null);
    if (this.#returned) {
      const { finding } = this.#returned;
      const speech = { text: abuSalehSays(finding), more: TRY_ANOTHER };
      return this.#update({ speech, focus: focusOf(finding) });
    }
    const turn = this.#turn;
    const round = await this.#round;
    if (turn !== this.#turn) return;
    if (!round) {
      const speech = this.#moves.length === 0 ? BEFORE_FIRST_MOVE : TRAINING_WORDS.blind;
      return this.#update({ speech, focus: [] });
    }
    if (this.#alerted.has(fenAfter(round))) return this.#update({ speech: MATE_HINT, focus: [] });
    const move = whyHePlayed(round);
    this.#update({ speech: abuSalehExplains(move), focus: move.focus });
  }

  /** «وش أسوي؟»: أربعة أسئلة على موقفك. ضغطة ثانية تقفلها. */
  async think(): Promise<void> {
    const view = this.#match?.view;
    const isYours = view?.position.turn === this.#options.playerColor && !view.outcome;
    if (!view || !isYours || this.#view.showing) return;
    if (this.#thinking) {
      this.#thinking = null;
      // سؤال التهديد الذي قبلها ما زال ينتظر جوابك
      const { threat } = this.#question ?? {};
      if (threat) return this.#update({ ...QUIET, speech: askedWords(threat).ask(), asking: true });
      return this.#update({ ...QUIET, speech: TRAINING_WORDS.yourTurn });
    }
    const turn = this.#turn;
    this.#update({ ...QUIET, speech: THINK_WORDS.wait() });
    const input = await this.#readPosition(view.position.fen);
    if (turn !== this.#turn || this.#thinking) return;
    if (!input) return this.#update({ speech: TRAINING_WORDS.blind });
    // المات أهم من كل الأسئلة
    if (input === 'mate') return this.#update({ speech: MATE_HINT });
    this.#thinking = new ThinkSession(input);
    this.#showThinking(this.#thinking.state);
  }

  /** «تراجع»: نقلتك ورده. */
  undo(): void {
    if (this.#view.showing) return;
    this.#question = null;
    this.#returned = null;
    this.#match?.undo();
    this.#update({ ...QUIET, speech: TRAINING_WORDS.undone });
  }

  /** ترك المباراة: أي جواب قادم يُهمل. */
  close(): void {
    this.#turn += 1;
    this.#listeners.clear();
  }

  /** يعرض نقلتك، ثم عقابها، ثم يرجّعها. */
  async #punish({ finding, stops, punishment }: Loss): Promise<void> {
    const loss = this.#loss as Loss;
    const turn = (this.#turn += 1);
    this.#loss = null;
    this.#log = { ...this.#log, stops };
    const text = this.#say(finding);
    this.#update({ ...QUIET, speech: { text }, focus: focusOf(finding), showing: true });
    await wait(punishment ? SHOW_MOVE_MS : 0);
    if (turn !== this.#turn) return;
    const board = this.#match?.view.position.fen;
    const demo = punishment && board ? new Game([], board).preview(...squaresOf(punishment)) : null;
    if (demo) this.#update({ demo });
    await wait(SHOW_PUNISHMENT_MS);
    if (turn !== this.#turn) return;
    this.#returned = loss;
    this.#match?.undo();
    this.#update({ demo: null, focus: [], showing: false, speech: { text, more: TRY_ANOTHER } });
  }

  async #speakAboutRound(turn: number): Promise<void> {
    // المحرك ما زال ينزل أو يحلل: لا يبقى كلام عن نقلة قديمة
    const late = wait(STALE_MS).then(() => 'late' as const);
    if ((await Promise.race([this.#round, late])) === 'late' && turn === this.#turn) {
      this.#update({ ...QUIET, speech: TRAINING_WORDS.yourTurn });
    }
    const round = await this.#round;
    if (turn !== this.#turn) return;
    if (!round) return this.#update({ ...QUIET, speech: TRAINING_WORDS.blind });
    const comment = commentOnRound(round, this.#options.style());
    const alert = comment?.kind === 'mate-in-one';
    if (alert) this.#alerted.add(fenAfter(round));
    const threat = whyHePlayed(round);
    if (!alert && isThreat(threat)) {
      const n = numberOf(this.#moves.length);
      const stops = stopForThreat(this.#log.stops, { n, finding: threat }, this.#options.limit());
      if (stops) {
        this.#log = { ...this.#log, stops };
        return this.#ask(threat, n);
      }
    }
    const speech = comment ? { text: this.#say(comment) } : TRAINING_WORDS.yourTurn;
    this.#update({ ...QUIET, speech });
  }

  #showThinking({ speech, focus, asking, view }: ThinkState): void {
    const result = this.#thinking?.threatResult;
    // سألك المدرب عن هذا التهديد قبلها: الجواب هنا هو جوابك
    if (result && this.#question) {
      const { n, wrongTaps } = this.#question;
      this.#logAnswer({ n, right: result.right, wrongTaps: wrongTaps + result.wrongTaps });
    }
    this.#update({ speech, focus, asking, think: view });
  }

  #ask(threat: AskedThreat, n: number): void {
    this.#question = { threat, n, wrongTaps: 0, askedAt: performance.now() };
    this.#update({ ...QUIET, speech: askedWords(threat).ask(), asking: true });
  }

  #logAnswer(question: Question): void {
    this.#question = null;
    this.#log = { ...this.#log, questions: [...this.#log.questions, question] };
  }

  /** right: المربع الصحيح الذي ضغطته. null: غلطتان أو «ليش؟»، فيشرح. */
  #closeQuestion(right: string | null): void {
    const question = this.#question;
    if (!question) return;
    const { threat, n, wrongTaps } = question;
    this.#logAnswer({ n, right: right !== null, wrongTaps });
    const words = askedWords(threat);
    // جواب المات الصحيح لا يكشف النقلة، فيتلوّن ما ضغطته وحده
    const focus = right && threat.kind === 'mate-threat' ? [right] : threat.focus;
    this.#update({ speech: right ? words.right() : words.explain(), focus, asking: false });
  }

  /** نقلتك رقم ply وتحليل الموقف قبلها وبعدها. */
  async #inputFor(moves: readonly string[], ply: number): Promise<YourMoveInput | null> {
    const uci = moves[ply - 1];
    if (!uci) return null;
    const { engine } = this.#options;
    const [before, after] = await Promise.all([engine.position(ply - 1), engine.position(ply)]);
    if (!before?.length || !after) return null;
    const previous = moves[ply - 2];
    return {
      fenBefore: this.#fens.at(moves, ply - 1),
      uci,
      before,
      after,
      previous: previous ? { fenBefore: this.#fens.at(moves, ply - 2), uci: previous } : null,
    };
  }

  /** كل ما نعرفه عن الدور الأخير. null إذا لم يلعب الخصم بعد، أو تعطل المحرك. */
  async #readRound(moves: readonly string[]): Promise<Round | null> {
    const ply = moves.length;
    const uci = moves[ply - 1];
    if (!uci) return null;
    const { engine } = this.#options;
    const judged = this.#yours;
    const mine = moves[ply - 2];
    const isJudged = judged?.uci === mine && judged?.fenBefore === this.#fens.at(moves, ply - 2);
    const yours = isJudged ? judged : await this.#inputFor(moves, ply - 1);
    const now = await engine.position(ply);
    if (!now?.length) return null;
    const his = { fenBefore: this.#fens.at(moves, ply - 1), uci };
    const pass = passPosition({ ...his, yours });
    const ifPass = pass === null ? null : await engine.probe(pass);
    return { yours, his, now, ifPass };
  }

  /** ما تحتاجه الأسئلة الأربعة. mate: عندك مات في نقلة. null: المحرك لا يجيب. */
  async #readPosition(fen: string): Promise<ThinkInput | 'mate' | null> {
    const { engine } = this.#options;
    const position = new Scene(fen);
    const wide = await engine.probe(fen, WIDE_LIMIT);
    const [best] = wide ?? [];
    if (!wide || !best) return null;
    if (provenMate(position, best) === 1) return 'mate';
    // «لو مرّرت دورك» دائمًا، لأن بدونه لا نقدر نقول «ما فيه تهديد عليك». وتهديد المات تثبته الرقعة
    const idle = position.pass();
    const passed = idle && !idle.matesInOne ? idle.fen : null;
    const ifPass = passed === null ? null : await engine.probe(passed);
    if (passed !== null && !ifPass) return null;
    const danger = dangerOf(position, wide, ifPass);
    const last = await this.#round;
    const taken = last && new Scene(last.his.fenBefore).captured(last.his.uci);
    const takenOn = taken ? taken.square : null;
    const think = thinkAbout(position, wide, danger, takenOn);
    return { position, wide, threats: danger.pieces, think };
  }

  /** صيغة مختلفة كل مرة يتكرر فيها النوع نفسه. */
  #say(finding: CoachFinding): string {
    const times = this.#said.get(finding.kind) ?? 0;
    this.#said.set(finding.kind, times + 1);
    return abuSalehSays(finding, times);
  }

  #update(change: Partial<TrainerView>): void {
    this.#view = { ...this.#view, ...change };
    for (const listener of this.#listeners) listener();
  }
}

const QUIET = { focus: [], asking: false, showing: false, demo: null, think: null } as const;

/** رقم نقلتك التي تأتي بعد ply نقلة: الأولى بعد 0 أو 1. */
const numberOf = (ply: number) => Math.floor(ply / 2) + 1;
const squaresOf = (uci: string): [from: string, to: string] => [uci.slice(0, 2), uci.slice(2, 4)];
const fenAfter = ({ his }: Round) => new Scene(his.fenBefore).after(his.uci)?.fen ?? '';
const focusOf = ({ focus }: CoachFinding) => focus;

/** أول نقلة في عقابك: القطعة التي تأخذ، أو أول نقلة إلى المات. null للجمود. */
function punishmentOf(input: YourMoveInput, finding: CoachFinding): string | null {
  switch (finding.kind) {
    case 'hung-piece':
    case 'losing-trade':
      return `${finding.taker.square}${finding.lost.square}`;
    case 'ignored-threat':
      return `${finding.attacker.square}${finding.lost.square}`;
    case 'ignored-mate':
      return finding.threat.uci;
    case 'allowed-mate':
    case 'allowed-fork':
    case 'discovered':
    case 'pinned':
    case 'overloaded':
    case 'check-wins':
      return input.after[0]?.pv[0] ?? null;
    default:
      return null;
  }
}


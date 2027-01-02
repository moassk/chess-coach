import type { Scene } from '../engine/scene';
import type { PositionLines } from '../engine/stockfish/lines';
import { THINK_WORDS, THREAT_WORDS, type Speech } from './abuSaleh';
import { LIMITS } from './classify';
import type { Improvement, Think } from './improve';
import type { Goal } from './plan/goal';
import { PLAN_WORDS } from './plan/words';
import type { Threatened } from './threats';
import { winChance } from './winChance';

/** سطر في خطوات «وش أسوي؟». */
export interface ThinkStep {
  question: string;
  answer: string;
}

/** ما تعرضه الشاشة تحت الرقعة. */
export interface ThinkView {
  steps: readonly ThinkStep[];
  /** رقم السؤال الحالي، من 1 */
  current: number;
  /** القطعة التي اخترتها في السؤال الثالث */
  chosen: string | null;
}

export interface ThinkState {
  speech: Speech;
  focus: readonly string[];
  /** ينتظر ضغطة على الرقعة */
  asking: boolean;
  view: ThinkView;
}

/** ما يحتاجه السؤال: الجواب المثبت، وما يهدده الخصم، وتحليل الموقف. */
export interface ThinkInput {
  position: Scene;
  think: Think;
  threats: readonly Threatened[];
  wide: PositionLines;
  /** خطتك القائمة، إذا كانت ما زالت تنفع في هذا الموقف */
  plan?: Goal | null;
}

const QUESTIONS = [
  'فيه تهديد عليّ؟',
  'فيه أكل مجاني؟',
  'أي قطعة تقدر تحسّن مكانها؟',
  'وين أحسن مكان لها؟',
] as const;
const ON_BOARD = 'جاوب على الرقعة';

/**
 * أسئلة «وش أسوي؟» الأربعة على موقف واحد: يسأل، وأول غلطة لها تلميح، والثانية أو «ليش؟» لها الجواب.
 * لا يلعب عنك، ولا يعرف الواجهة ولا المحرك.
 */
export class ThinkSession {
  readonly #input: ThinkInput;
  #state: ThinkState;
  #step: 1 | 2 | 3 | 4;
  #wrongTaps = 0;
  #chosen: Improvement[] = [];
  /** كيف انتهى السؤال الأول. null: لم يُجب، أو لم يكن هو السؤال */
  #result: { right: boolean; wrongTaps: number } | null = null;

  constructor(input: ThinkInput) {
    this.#input = input;
    const { think, position, plan } = input;
    const ask =
      plan && think.step === 3
        ? { text: PLAN_WORDS.remind(plan, think.safe, think.improvements.length > 0) }
        : THINK_WORDS.ask(think);
    this.#step = think.step;
    if (position.isCheck) {
      this.#step = 1;
      this.#state = this.#end(THINK_WORDS.inCheck(), 'كش');
    } else if (think.step === 3 && think.improvements.length === 0) {
      this.#state = this.#end(ask, 'ما لقيت');
    } else {
      this.#state = this.#ask(ask);
    }
  }

  get state(): ThinkState {
    return this.#state;
  }

  /** جواب سؤال «فيه تهديد عليّ؟»، ليُحسب مع أسئلة التهديد إذا كان المدرب سأله قبلها. */
  get threatResult(): { right: boolean; wrongTaps: number } | null {
    return this.#result;
  }

  answer(square: string): ThinkState {
    if (!this.#state.asking) return this.#state;
    this.#state = this.#tap(square) ?? this.#state;
    return this.#state;
  }

  /** «ليش؟» وسط السؤال: الجواب. */
  explain(): ThinkState {
    if (this.#state.asking) this.#state = this.#reveal();
    return this.#state;
  }

  #tap(square: string): ThinkState | null {
    const { think, threats } = this.#input;
    if (think.step === 1 && think.mates.length > 0) {
      const isRight = think.mates.some(({ attacker, to }) => [attacker.square, to].includes(square));
      return isRight ? this.#endMate(square) : this.#wrong(THINK_WORDS.wrongMate);
    }
    if (think.step === 1) {
      const threat = threats.find(({ piece }) => piece.square === square);
      return threat ? this.#endThreat(threat, true) : this.#wrong(() => this.#hintThreat());
    }
    if (think.step === 2) {
      const target = think.targets.find((piece) => piece.square === square);
      if (!target) return this.#wrong(THINK_WORDS.wrongTarget);
      return this.#end(THINK_WORDS.canTake(target, think.back, true), 'نعم', [square]);
    }
    const mine = this.#input.position.at(square)?.color === this.#input.position.turn;
    const found = think.improvements.filter(({ piece }) => piece.square === square);
    if (found.length > 0) return this.#choose(found, THINK_WORDS.whereTo);
    if (mine) return this.#wrong(THINK_WORDS.wrongPiece);
    // مربع فاضي أو قطعة للخصم ليس جوابًا على «أي قطعة؟»
    return this.#step === 4 ? this.#place(square) : null;
  }

  #place(square: string): ThinkState {
    const place = this.#chosen.find(({ to }) => to === square);
    if (place) return this.#end(THINK_WORDS.right(place), square);
    return this.#wrong(this.#isFair(square) ? THINK_WORDS.fairPlace : THINK_WORDS.wrongPlace);
  }

  /** نقلة قريبة من الأفضل، ولا نقدر نثبت لها فائدة: لا نقول إن غيرها أحسن. */
  #isFair(square: string): boolean {
    const { wide } = this.#input;
    const uci = `${this.#chosen[0]?.piece.square}${square}`;
    const line = wide.find(({ pv }) => pv[0] === uci);
    const [best] = wide;
    return !!line && !!best && winChance(best.score) - winChance(line.score) < LIMITS.weak;
  }

  #reveal(): ThinkState {
    const { think, threats } = this.#input;
    if (think.step === 1 && think.mates.length > 0) return this.#endMate(null);
    if (think.step === 1) {
      const [threat] = threats;
      return threat ? this.#endThreat(threat, false) : this.#state;
    }
    if (think.step === 2) {
      const [target] = think.targets;
      if (!target) return this.#state;
      return this.#end(THINK_WORDS.canTake(target, think.back, false), 'نعم', [target.square]);
    }
    const [place] = this.#chosen;
    if (place) return this.#end(THINK_WORDS.place(place), place.to);
    const [first] = think.improvements;
    const same = think.improvements.filter(({ piece }) => piece.square === first?.piece.square);
    return this.#choose(same, THINK_WORDS.lookAt);
  }

  /** أول غلطة تلميح، والثانية الجواب. */
  #wrong(hint: () => Speech): ThinkState {
    this.#wrongTaps += 1;
    return this.#wrongTaps > 1 ? this.#reveal() : { ...this.#state, speech: hint() };
  }

  #choose(options: Improvement[], words: (first: Improvement) => Speech): ThinkState {
    const [first] = options;
    if (!first) return this.#state;
    this.#step = 4;
    this.#wrongTaps = 0;
    this.#chosen = options;
    return this.#ask(words(first));
  }

  #hintThreat(): Speech {
    const [threat] = this.#input.threats;
    if (!threat) return this.#state.speech;
    return { text: THREAT_WORDS.wrong({ attacker: threat.attacker }).text };
  }

  /** right: المربع الصحيح الذي ضغطته. null: غلطتان أو «ليش؟»، فيكشف النقلة. */
  #endMate(right: string | null): ThinkState {
    const { think } = this.#input;
    const [mate] = think.step === 1 ? think.mates : [];
    if (!mate) return this.#state;
    this.#result = { right: right !== null, wrongTaps: this.#wrongTaps };
    if (right) return this.#end(THINK_WORDS.rightMate(), 'نعم', [right]);
    return this.#end(THINK_WORDS.mate(mate, think.step === 1 && think.deep === true), 'نعم', [mate.attacker.square, mate.to]);
  }

  #endThreat({ piece, attacker }: Threatened, right: boolean): ThinkState {
    this.#result = { right, wrongTaps: this.#wrongTaps };
    return this.#end(THINK_WORDS.threat({ target: piece, attacker }, right), 'نعم', [piece.square]);
  }

  #ask(speech: Speech): ThinkState {
    return { speech, focus: [], asking: true, view: this.#view(ON_BOARD) };
  }

  #end(speech: Speech, answer: string, focus: readonly string[] = []): ThinkState {
    return { speech, focus, asking: false, view: this.#view(answer) };
  }

  #view(answer: string): ThinkView {
    const { think } = this.#input;
    const isSafe = think.step !== 1 && think.safe;
    const steps = QUESTIONS.map((question, i) => {
      const number = i + 1;
      if (number === this.#step) return { question, answer };
      if (number > this.#step) return { question, answer: '' };
      if (number === 3) return { question, answer: this.#chosen[0]?.piece.square ?? '' };
      return { question, answer: number === 2 || isSafe ? 'لا' : 'مو أكيد' };
    });
    const chosen = this.#step === 4 ? (this.#chosen[0]?.piece.square ?? null) : null;
    return { steps, current: this.#step, chosen };
  }
}

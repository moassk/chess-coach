import type { Color } from '../../engine/game';
import { FenTrail, replay } from '../../engine/replay';
import { Scene } from '../../engine/scene';
import { WIDE_LIMIT, type PositionLines, type SearchLimit } from '../../engine/stockfish/lines';
import type { TrainingPlan } from '../trainer';
import { LIMITS } from '../limits';
import { winChance } from '../winChance';
import { isCalm, isOpeningOver, moveNumber } from './calm';
import { findPlans } from './find';
import { goalFrom, goalId, type Goal } from './goal';
import { planState } from './progress';
import { PLAN_WORDS, planText } from './words';

/** بين خطة والتي بعدها، إلا إذا بطلت. */
export const PLAN_GAP = 5;
/** فرصتك بعيدة عن النصف بأقل من هذا: «موقفك متوازن». */
const BALANCED = 12;

type Probe = (fen: string, limit: SearchLimit) => Promise<PositionLines | null>;

interface Current {
  goal: Goal;
  /** كم نقلة لُعبت قبلها */
  ply: number;
}

/**
 * خطة نص الجيم أثناء مباراة التدريب: متى تُقال، وهل تحققت أو بطلت. لا تعرف الواجهة ولا بقية كلام المدرب.
 * كلامها يُقال فقط إذا لم يكن عنده أهم منه، وما لم يُقل يبقى للدور التالي.
 */
export class Planner {
  readonly #player: Color;
  readonly #probe: Probe;
  readonly #fens = new FenTrail();
  #plans: readonly TrainingPlan[];
  #current: Current | null = null;
  /** تحققت أو بطلت وما قلناها بعد */
  #news: string | null = null;
  /** رقم نقلتك في آخر مرة دوّرنا فيها. null: قبل نهاية الافتتاح، أو بطلت فندوّر فورًا */
  #searched: number | null = null;
  /** «حسّن أضعف قطعة» تُقال مرة */
  #saidNone = false;

  constructor(player: Color, probe: Probe, plans: readonly TrainingPlan[] = []) {
    this.#player = player;
    this.#probe = probe;
    this.#plans = plans;
  }

  get plans(): readonly TrainingPlan[] {
    return this.#plans;
  }

  get goal(): Goal | null {
    return this.#current?.goal ?? null;
  }

  /** «خطتك: قلعة على عمود d». */
  get line(): string | null {
    return this.#current && PLAN_WORDS.line(this.#current.goal);
  }

  #plyOf = (n: number): number => (n - 1) * 2 + (this.#player === 'w' ? 0 : 1);

  /** مباراة محفوظة، أو «تراجع»: ما قيل بعد هذا الموقف يُنسى، وما انتهى بعده يرجع مفتوحًا. */
  restore(moves: readonly string[]): void {
    this.#plans = this.#plans
      .filter(({ from }) => this.#plyOf(from) <= moves.length)
      .map((plan) => (plan.to !== null && this.#plyOf(plan.to) > moves.length ? { ...plan, to: null } : plan));
    const last = this.#plans[this.#plans.length - 1];
    this.#news = null;
    this.#current = null;
    this.#searched = last ? last.from : null;
    if (last && last.to === null) {
      const ply = this.#plyOf(last.from);
      const start = new Scene(this.#fens.at(moves, ply));
      const goal = goalFrom(last.kind, start);
      const now = new Scene(this.#fens.at(moves, moves.length));
      // سجل من نسخة ثانية قد يقول إنها مفتوحة وهي متحققة: يبقى كما هو، ولا نعرضها
      if (goal && planState(goal, start, moves.slice(ply), now).state === 'open') this.#current = { goal, ply };
    }
  }

  /** بعد رد الخصم والدور لك: هل تحققت أو بطلت؟ */
  follow(moves: readonly string[]): void {
    if (!this.#current) return;
    const { goal, ply } = this.#current;
    const start = new Scene(this.#fens.at(moves, ply));
    const found = planState(goal, start, moves.slice(ply), new Scene(this.#fens.at(moves, moves.length)));
    if (found.state === 'open') return;
    this.#close(moveNumber(moves.length));
    if (found.state === 'void') this.#searched = null;
    this.#news = found.state === 'done' ? PLAN_WORDS.done(goal) : PLAN_WORDS.void(goal, found.reason);
  }

  /** خطتك القائمة لها نقلة تحققها وقريبة من الأفضل الآن. */
  isUseful(position: Scene, wide: PositionLines): boolean {
    const goal = this.goal;
    const [best] = wide;
    if (!goal || !best) return false;
    return wide.some(({ score, pv: [uci] }) => {
      const after = uci ? position.after(uci) : null;
      if (!uci || !after || winChance(best.score) - winChance(score) >= LIMITS.weak) return false;
      return planState(goal, position, [uci], after).state === 'done';
    });
  }

  #close(n: number): void {
    this.#current = null;
    this.#plans = this.#plans.map((plan) => (plan.to === null ? { ...plan, to: n } : plan));
  }

  /** ما يقوله عن الخطة في هذا الدور، أو null: لا شيء جديد. isStale: تغيّرت المباراة أثناء الحساب. */
  async speak(moves: readonly string[], isStale: () => boolean): Promise<string | null> {
    if (this.#news) {
      const news = this.#news;
      this.#news = null;
      return news;
    }
    const n = moveNumber(moves.length);
    if (this.#searched !== null && n - this.#searched < PLAN_GAP) return null;
    const position = new Scene(this.#fens.at(moves, moves.length));
    const isFirst = this.#plans.length === 0 && !this.#saidNone;
    if (isFirst ? !isOpeningOver(replay(moves), this.#player) : !isCalm(position)) return null;
    const wide = await this.#probe(position.fen, WIDE_LIMIT);
    const [best] = wide ?? [];
    if (isStale() || !wide || !best) return null;
    const found = findPlans(position, wide);
    this.#searched = n;
    if (this.#current) {
      const same = found.some(({ goal }) => goalId(goal) === goalId(this.#current?.goal as Goal));
      const { goal } = this.#current;
      if (same || this.isUseful(position, wide)) return null;
      this.#close(n);
      this.#searched = null;
      return PLAN_WORDS.void(goal, 'stale');
    }
    const [plan] = found;
    if (!plan) {
      if (!isFirst) return null;
      this.#saidNone = true;
      return PLAN_WORDS.none('cp' in best.score && Math.abs(winChance(best.score) - 50) < BALANCED);
    }
    this.#current = { goal: plan.goal, ply: moves.length };
    this.#plans = [...this.#plans, { kind: goalId(plan.goal), from: n, to: null }];
    return `خطتك: ${planText(plan.goal)}`;
  }
}

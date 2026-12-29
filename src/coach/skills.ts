import type { ReasonKind } from './explain';
import { isReason } from './explain';
import { isMistake, type ReviewedMove } from './gameReview';
import { LIMITS } from './classify';
import type { Skill } from './placement/item';
import { BASELINE } from './skillBaseline';

/** ما قالته مباراة منتهية عن مهاراتك. */
export interface GameSkills {
  /** أخطاء سببها المثبت قطعة أو بيدق راح */
  protect: number;
  /** أخطاء سببها المثبت كش مات أو ضربة ما شفتها */
  threats: number;
  /** نقلاتك بين النقلة 10 و25، وكم منها جيدة أو أفضل */
  plan: { good: number; total: number };
}

const PROTECT = new Set<ReasonKind>([
  'hung-piece',
  'losing-trade',
  'ignored-threat',
  'lost-pawn',
  'overloaded',
]);
const THREATS = new Set<ReasonKind>([
  'ignored-mate',
  'allowed-mate',
  'allowed-fork',
  'discovered',
  'pinned',
  'check-wins',
]);
/** وسط المباراة في هدف «خطة الوسط» */
const MIDDLE = { from: 10, to: 25 } as const;

/**
 * الأخطاء التي قيس عليها المتوقع (skillBaseline.ts)، والمحفوظة مع المباريات القديمة: بحجم الخسارة من الفرصة.
 * ما صار خطأ لأنه سلّم قطعة في موقف خسران لا يُحسب هنا، فتبقى المقارنة صحيحة.
 */
const isMeasured = (move: ReviewedMove) => isMistake(move) && !move.gaveAway;

export function gameSkills(mine: readonly ReviewedMove[]): GameSkills {
  const count = (kinds: ReadonlySet<ReasonKind>) =>
    mine.filter(
      (move) => isMeasured(move) && isReason(move.explanation) && kinds.has(move.explanation.kind),
    ).length;
  const middle = mine.filter(({ n }) => n >= MIDDLE.from && n <= MIDDLE.to);
  const good = middle.filter((move) => move.loss < LIMITS.weak && !isMeasured(move)).length;
  return { protect: count(PROTECT), threats: count(THREATS), plan: { good, total: middle.length } };
}

/** unknown: البيانات قليلة، فلا نحكم */
export type SkillLevel = 'weak' | 'fair' | 'good' | 'unknown';

/** كل ما نعرفه عن اللاعب. */
export interface SkillEvidence {
  /** نقاطه: نقارنه بلاعب من قوته */
  strength: number;
  games: readonly GameSkills[];
  /** أجوبته على «وش أهدد الحين؟» في التدريب، من أول ضغطة */
  questions: readonly boolean[];
  /** مواقف الاختبار: هل حلّها، ونسبة من يحلها من قوته */
  positions: readonly { skill: Skill; right: boolean; solves: number }[];
}

interface Tally {
  /** أخطاؤه، والمتوقع من لاعب بقوته، وتباينه */
  errors: number;
  expected: number;
  variance: number;
}

/** الفرق عن المتوقع بوحدة الصدفة. فوقها ضعيف، وتحت عكسها زين. */
const WEAK_AT = 2;
const GOOD_AT = -1.5;

/** مواقف الاختبار وحدها لا تحكم: نحتاج هذا من المباريات، أو من أسئلة التهديد. */
const LEAST_GAMES = 3;
const LEAST_QUESTIONS = 10;

/** قيمة على خط مستقيم من القوة، لا تنزل عن least. */
export const at = ({ at600, per100 }: { at600: number; per100: number }, strength: number, least: number) =>
  Math.max(least, at600 + (per100 * (Math.max(600, strength) - 600)) / 100);

function tallyOf(skill: Skill, { strength, games, questions, positions }: SkillEvidence): Tally {
  const tally: Tally = { errors: 0, expected: 0, variance: 0 };
  const add = (errors: number, expected: number, variance: number) => {
    tally.errors += errors;
    tally.expected += expected;
    tally.variance += variance;
  };
  for (const { right, solves } of positions.filter((one) => one.skill === skill)) {
    add(right ? 0 : 1, 1 - solves, solves * (1 - solves));
  }
  for (const game of games) {
    if (skill === 'plan') {
      const { good, total } = game.plan;
      const rate = at(BASELINE.plan, strength, 0.05);
      add(total - good, total * rate, total * rate * (1 - rate) * BASELINE.plan.spread);
    } else {
      const rate = at(BASELINE[skill], strength, 0.05);
      add(game[skill], rate, rate * BASELINE[skill].spread);
    }
  }
  if (skill === 'threats') {
    const missed = at(BASELINE.questions, strength, 0.05);
    for (const right of questions) add(right ? 0 : 1, missed, missed * (1 - missed));
  }
  return tally;
}

/**
 * مهارة واحدة مقارنة بلاعب من قوتك. لا نقول «ضعيف» إلا إذا كان الفرق أكبر من الصدفة، ولا نحكم أصلًا
 * إذا كانت البيانات لا تكشف حتى من يخطئ ضعف المتوقع.
 */
export function skillLevel(skill: Skill, evidence: SkillEvidence): SkillLevel {
  const { games, questions } = evidence;
  const asked = skill === 'threats' && questions.length >= LEAST_QUESTIONS;
  if (games.length < LEAST_GAMES && !asked) return 'unknown';
  const { errors, expected, variance } = tallyOf(skill, evidence);
  const chance = Math.sqrt(variance);
  if (expected / chance < WEAK_AT) return 'unknown';
  const distance = (errors - expected) / chance;
  return distance >= WEAK_AT ? 'weak' : distance <= GOOD_AT ? 'good' : 'fair';
}

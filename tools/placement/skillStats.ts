import type { GameSkills } from '../../src/coach/skills';

/** لاعب آلي في مباراة واحدة. */
export interface SkillResult extends GameSkills {
  pair: string;
  game: number;
  side: 'w' | 'b';
  strength: number;
  /** كم مرة كانت له قطعة مهددة، وكم مرة لم يحلها */
  threatened: number;
  missed: number;
}

interface Point {
  strength: number;
  /** أخطاء من هذا العدد من الفرص. مباراة واحدة في العدّ، ونقلات الوسط في النسبة */
  errors: number;
  chances: number;
}

/** أقرب خط مستقيم لنسبة الأخطاء من القوة، وزن كل نقطة عدد فرصها. */
function line(points: readonly Point[]): { at600: number; per100: number } {
  const all = points.reduce((sum, { chances }) => sum + chances, 0);
  const average = (of: (point: Point) => number) =>
    points.reduce((sum, point) => sum + of(point) * point.chances, 0) / all;
  const rate = ({ errors, chances }: Point) => (chances === 0 ? 0 : errors / chances);
  const [x, y] = [average(({ strength }) => strength), average(rate)];
  const slope =
    average((point) => (point.strength - x) * (rate(point) - y)) /
    average(({ strength }) => (strength - x) ** 2);
  return { at600: y + slope * (600 - x), per100: slope * 100 };
}

const rounded = (value: number) => Number(value.toFixed(4));

/** التباين الفعلي مقسومًا على تباين الصدفة. لا يقل عن 1. */
function spread(
  points: readonly Point[],
  fit: ReturnType<typeof line>,
  chance: (rate: number, chances: number) => number,
): number {
  const [actual, expected] = points.reduce(
    ([a, b], { strength, errors, chances }) => {
      const rate = fit.at600 + (fit.per100 * (strength - 600)) / 100;
      return [a + (errors - rate * chances) ** 2, b + chance(rate, chances)];
    },
    [0, 0],
  );
  return Math.max(1, actual / expected);
}

/** الخطوط والتباين كما تُكتب في skillBaseline.ts. */
export function baselineOf(results: readonly SkillResult[]) {
  const perGame = (skill: 'protect' | 'threats') => {
    const points = results.map((one) => ({ strength: one.strength, errors: one[skill], chances: 1 }));
    const fit = line(points);
    return { ...round(fit), spread: rounded(spread(points, fit, (rate) => rate)) };
  };
  const plan = results.map(({ strength, plan: { good, total } }) => ({
    strength,
    errors: total - good,
    chances: total,
  }));
  const planFit = line(plan);
  const questions = results.map(({ strength, missed, threatened }) => ({
    strength,
    errors: missed,
    chances: threatened,
  }));
  return {
    protect: perGame('protect'),
    threats: perGame('threats'),
    plan: {
      ...round(planFit),
      spread: rounded(spread(plan, planFit, (rate, chances) => rate * (1 - rate) * chances)),
    },
    questions: round(line(questions)),
  };
}

const round = ({ at600, per100 }: ReturnType<typeof line>) => ({
  at600: rounded(at600),
  per100: rounded(per100),
});

export function skillReport(results: readonly SkillResult[]): string {
  const strengths = [...new Set(results.map(({ strength }) => strength))].sort((a, b) => a - b);
  const rows = strengths.map((strength) => {
    const own = results.filter((one) => one.strength === strength);
    const sum = (of: (one: SkillResult) => number) => own.reduce((total, one) => total + of(one), 0);
    const share = (part: number, all: number) => `${Math.round((part / all) * 100)}%`;
    return (
      `${strength}: ${own.length} مباراة، حماية ${(sum((o) => o.protect) / own.length).toFixed(2)}، ` +
      `تهديد ${(sum((o) => o.threats) / own.length).toFixed(2)}، ` +
      `وسط غير جيد ${share(sum((o) => o.plan.total - o.plan.good), sum((o) => o.plan.total))}، ` +
      `ترك المهددة ${share(sum((o) => o.missed), sum((o) => o.threatened))}`
    );
  });
  return [...rows, JSON.stringify(baselineOf(results), null, 2)].join('\n');
}

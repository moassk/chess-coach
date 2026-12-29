import { LEVELS, type LevelEvidence } from '../../engine/maia/levels';
import type { MeasuredLevel } from '../rating';
import type { PlacementItem } from './item';

/**
 * من التقدير الخام إلى القوة: خط مستقيم من 180 لاعبًا آليًا معروفة قوتهم. الخام ينسحب إلى الوسط، لأن
 * الشبكة تبدأ من 600. مصدره tools/placement/results/level.jsonl، واختبار الوحدة يحسبه منه من جديد.
 */
export const CALIBRATION = { base: -205, slope: 1.0515 } as const;
const RANGE = { min: 400, max: 1800 } as const;
const LEAST_MARGIN = 50;

/** أقل احتمال نصدّقه: حتى الأقوى يغلط، والأضعف يصيب بالحظ. */
const LEAST = 0.02;

/** ما يقوله جواب موقف واحد عن القوة. «ما أدري» مثل الغلط. */
export const itemEvidence = ({ solves }: Pick<PlacementItem, 'solves'>, right: boolean): LevelEvidence =>
  solves.map((p) => Math.log(Math.min(1 - LEAST, Math.max(LEAST, right ? p : 1 - p))));

/** متوسط القوة وهامشها قبل المعايرة، وكل القوى متساوية قبل الأدلة. */
export function rawLevel(evidence: readonly LevelEvidence[]): { mean: number; deviation: number } {
  const total = LEVELS.map((_, i) => evidence.reduce((sum, one) => sum + (one[i] ?? 0), 0));
  const highest = Math.max(...total);
  const weights = total.map((value) => Math.exp(value - highest));
  const all = weights.reduce((sum, weight) => sum + weight, 0);
  const average = (of: (level: number) => number) =>
    LEVELS.reduce((sum, level, i) => sum + of(level) * (weights[i] ?? 0), 0) / all;
  const mean = average((level) => level);
  return { mean, deviation: Math.sqrt(average((level) => (level - mean) ** 2)) };
}

/** قوتك وهامشها من أجوبتك ونقلاتك معًا. */
export function measureLevel(evidence: readonly LevelEvidence[]): MeasuredLevel {
  const { mean, deviation } = rawLevel(evidence);
  const level = CALIBRATION.base + CALIBRATION.slope * mean;
  return {
    level: Math.round(Math.min(RANGE.max, Math.max(RANGE.min, level))),
    // الحقيقة داخل الهامش في 7 من كل 10 لاعبين آليين
    margin: Math.round(Math.max(LEAST_MARGIN, deviation)),
  };
}

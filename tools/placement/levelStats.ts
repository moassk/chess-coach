import { measureLevel, rawLevel } from '../../src/coach/placement/level';
import type { LevelEvidence } from '../../src/engine/maia/levels';

/** لاعب آلي أخذ الاختبار كاملًا. */
export interface LevelResult {
  /** calibration: منه الخط المستقيم. test: لاعبون جدد لم يدخلوا فيه */
  set: 'calibration' | 'test';
  seed: number;
  strength: number;
  opponent: number;
  items: readonly string[];
  answers: readonly boolean[];
  /** كم نقلة لعب في المباراة القصيرة */
  moves: number;
  /** مجموع أدلة المواقف، ومجموع أدلة النقلات */
  fromItems: LevelEvidence;
  fromGame: LevelEvidence;
}

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const evidenceOf = ({ fromItems, fromGame }: LevelResult) => [fromItems, fromGame];

/** أقرب خط من التقدير الخام إلى القوة الحقيقية. */
export function calibrate(results: readonly LevelResult[]): { base: number; slope: number } {
  const raw = results.map((result) => rawLevel(evidenceOf(result)).mean);
  const [x, y] = [mean(raw), mean(results.map(({ strength }) => strength))];
  const slope =
    results.reduce((sum, { strength }, i) => sum + ((raw[i] ?? 0) - x) * (strength - y), 0) /
    raw.reduce((sum, value) => sum + (value - x) ** 2, 0);
  return { base: y - slope * x, slope };
}

/** خطأ القياس بكود التطبيق على هؤلاء اللاعبين. */
export function levelErrors(results: readonly LevelResult[]) {
  const errors = results.map((result) => {
    const { level, margin } = measureLevel(evidenceOf(result));
    return { strength: result.strength, error: level - result.strength, margin };
  });
  const sizes = errors.map(({ error }) => Math.abs(error)).sort((a, b) => a - b);
  const within = (limit: number) => sizes.filter((size) => size <= limit).length / sizes.length;
  return {
    mean: mean(sizes),
    rms: Math.sqrt(mean(sizes.map((size) => size ** 2))),
    most: sizes[Math.ceil(sizes.length * 0.9) - 1] ?? 0,
    within100: within(100),
    within200: within(200),
    /** الحقيقة داخل الهامش. المتوقع حوالي 68% */
    insideMargin: errors.filter(({ error, margin }) => Math.abs(error) <= margin).length / errors.length,
    margin: mean(errors.map(({ margin }) => margin)),
    byStrength: [...new Set(errors.map(({ strength }) => strength))].map((strength) => {
      const own = errors.filter((one) => one.strength === strength).map(({ error }) => error);
      return { strength, error: mean(own.map(Math.abs)), bias: mean(own) };
    }),
  };
}

export function levelReport(results: readonly LevelResult[]): string {
  const sets = (['calibration', 'test'] as const).map((set) => {
    const own = results.filter((result) => result.set === set);
    if (own.length === 0) return `${set}: لا نتائج`;
    const { mean: error, rms, most, within100, within200, insideMargin, margin, byStrength } = levelErrors(own);
    const share = (value: number) => `${Math.round(value * 100)}%`;
    return [
      `${set}: ${own.length} لاعب، متوسط الخطأ ${error.toFixed(0)}، المعياري ${rms.toFixed(0)}، 90% تحت ${most.toFixed(0)}`,
      `  ضمن 100: ${share(within100)}، ضمن 200: ${share(within200)}، داخل الهامش (${margin.toFixed(0)}): ${share(insideMargin)}`,
      ...byStrength.map((one) => `  ${one.strength}: ${one.error.toFixed(0)}، الميل ${one.bias.toFixed(0)}`),
    ].join('\n');
  });
  const { base, slope } = calibrate(results.filter(({ set }) => set === 'calibration'));
  return [...sets, `خط المعايرة: ${base.toFixed(1)} + ${slope.toFixed(4)} × الخام`].join('\n');
}

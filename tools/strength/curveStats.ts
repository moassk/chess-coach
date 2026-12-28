import { LEAST_UNDECIDED, risingCurve, strengthOfAccuracy } from '../../src/coach/performance';

/** دقة طرف واحد في مباراة قياس. */
export interface AccuracyResult {
  pair: string;
  game: number;
  side: 'w' | 'b';
  strength: number;
  opponent: number;
  accuracy: number;
  /** نقلاته غير المحسومة */
  undecided: number;
}

/** القيمة التي تحتها هذه النسبة من القيم. */
export function quantile(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * share;
  const [low, high] = [sorted[Math.floor(at)] ?? 0, sorted[Math.ceil(at)] ?? 0];
  return low + (high - low) * (at - Math.floor(at));
}

/** المباريات التي يظهر لها رقم فقط، كما في التطبيق. */
const counted = (results: readonly AccuracyResult[]) =>
  results.filter(({ undecided }) => undecided >= LEAST_UNDECIDED);

const strengthsOf = (results: readonly AccuracyResult[]) =>
  [...new Set(results.map(({ strength }) => strength))].sort((a, b) => a - b);

/** وسيط الدقة لكل قوة، بعد جعله لا ينزل، مقربًا لعُشر. منه ACCURACY_CURVE. */
export function curveFrom(results: readonly AccuracyResult[]): [strength: number, accuracy: number][] {
  const used = counted(results);
  const medians = strengthsOf(used).map((strength): [number, number] => [
    strength,
    quantile(used.filter((result) => result.strength === strength).map(({ accuracy }) => accuracy), 0.5),
  ]);
  return risingCurve(medians).map(([strength, accuracy]) => [strength, Math.round(accuracy * 10) / 10]);
}

/** جدول التذبذب: الدقة، والرقم المعروض ضد خصم بقوته، لأدنى 10% وأعلى 10%. */
export function curveReport(results: readonly AccuracyResult[]): string {
  const used = counted(results);
  const curve = curveFrom(results);
  const level = (accuracy: number, opponent: number) =>
    Math.round((strengthOfAccuracy(accuracy, curve) + opponent) / 2 / 50) * 50;
  const rows = strengthsOf(used).map((strength) => {
    const own = used.filter((result) => result.strength === strength);
    const accuracies = own.map(({ accuracy }) => accuracy);
    const levels = own.map(({ accuracy }) => level(accuracy, strength));
    const span = (values: number[]) =>
      `${quantile(values, 0.1).toFixed(0)} إلى ${quantile(values, 0.9).toFixed(0)}`;
    return [
      strength,
      `${own.length} من ${results.filter((result) => result.strength === strength).length}`,
      `${quantile(accuracies, 0.5).toFixed(1)}%`,
      `${curve.find(([at]) => at === strength)?.[1]}%`,
      span(accuracies),
      quantile(levels, 0.5).toFixed(0),
      span(levels),
    ].join(' | ');
  });
  return [
    '',
    '| القوة | لها رقم | وسيط الدقة | في المنحنى | الدقة 10% إلى 90% | وسيط الرقم ضد مثله | الرقم 10% إلى 90% |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => `| ${row} |`),
  ].join('\n');
}

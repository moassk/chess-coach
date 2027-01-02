import type { Drill } from './collect';

/**
 * متى يرجع كل تمرين. الأيام نصوص «2026-12-30» بتاريخ الجهاز المحلي، فلا ساعة ولا منطقة تدخل في المقارنة.
 */
export type Day = string;

/** ما يحتاجه الجدول من أي سجل: تمارين غلطاتك، والألغاز و«كمّل الفوز» والافتتاحيات. */
export interface Scheduled {
  /** كم مرة متتالية صح من أول مرة وبلا تلميح. 4: أتقنته */
  streak: number;
  /** null: أتقنته، فلا يرجع */
  due: Day | null;
  /** آخر يوم تدرّبت عليه */
  last: Day;
}

/** ما يُحفظ لتمرين تدرّبت عليه. ما لم تتدرب عليه بلا سجل. */
export interface DrillRecord extends Scheduled {
  key: string;
  /** المباريات التي جاء منها وقتها */
  games: readonly string[];
}

/** بعد كل صح: كم يومًا. وبعد آخرها صح مرة: أتقنته. */
export const WAITS = [3, 7, 21] as const;
const TOMORROW = 1;

const pad = (value: number) => String(value).padStart(2, '0');
export const dayOf = (date: Date): Day =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function addDays(day: Day, count: number): Day {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  // الظهر: تغيير الساعة الصيفي لا ينقل اليوم
  return dayOf(new Date(year, month - 1, date + count, 12));
}

export function daysBetween(from: Day, to: Day): number {
  const at = (day: Day) => Date.parse(`${day}T00:00:00Z`);
  return Math.round((at(to) - at(from)) / 86_400_000);
}

/** كم ينتظر بعد عدد من الصح المتتالي. صفر: غلط، فيرجع بكرة. */
const waitAfter = (streak: number): number => WAITS[streak - 1] ?? TOMORROW;

/** due حان وقته. new لا سجل له، أو يبدأ من جديد. waiting ينتظر موعده. mastered أتقنته. */
export type DrillState = 'due' | 'new' | 'waiting' | 'mastered';

/** حالة أي سجل اليوم. بلا سجل: جديد. */
export function stateAt(record: Scheduled | undefined, today: Day): DrillState {
  if (!record) return 'new';
  if (record.due === null) return 'mastered';
  return record.due <= today ? 'due' : 'waiting';
}

/**
 * الجدول بعد جواب، لأي سجل. clean: صح من أول مرة بلا تلميح. غير ذلك يرجع بكرة ويبدأ من جديد.
 * صح قبل موعده لا يقدّم شيئًا: التباعد هو الذي يثبّته.
 * state حالته قبل الجواب إذا كان لصاحبه حكم آخر، مثل تمرين أتقنته ثم غلطت فيه في مباراة.
 */
export function scheduleAfter(
  record: Scheduled | undefined,
  clean: boolean,
  today: Day,
  state: DrillState = stateAt(record, today),
): Scheduled {
  if (!clean) return { streak: 0, due: addDays(today, TOMORROW), last: today };
  if (record && (state === 'waiting' || state === 'mastered')) {
    return { streak: record.streak, due: record.due, last: today };
  }
  const streak = (state === 'due' ? (record?.streak ?? 0) : 0) + 1;
  return { streak, due: streak > WAITS.length ? null : addDays(today, waitAfter(streak)), last: today };
}

/**
 * الساعة رجعت للخلف: سجل من «المستقبل» كان سينتظر أطول من مدته. يُحسب من اليوم، ولا يضيع تقدمه.
 */
export function withSaneClock<T extends Scheduled>(record: T, today: Day): T {
  if (record.last <= today) return record;
  const due = record.due === null ? null : addDays(today, waitAfter(record.streak));
  return { ...record, last: today, due };
}

/** سجل التمرين بعد جواب، ومعه المباريات التي جاء منها. */
export function afterAnswer(
  record: DrillRecord | undefined,
  drill: Pick<Drill, 'key' | 'sources'>,
  clean: boolean,
  today: Day,
): DrillRecord {
  const { key, sources } = drill;
  const games = [...new Set([...(record?.games ?? []), ...sources.map(({ gameId }) => gameId)])];
  return { key, ...scheduleAfter(record, clean, today, stateOf(drill, record, today)), games };
}

/** أتقنته ثم غلطت فيه في مباراة بعدها: يرجع جديدًا. */
export function stateOf({ sources }: Pick<Drill, 'sources'>, record: DrillRecord | undefined, today: Day): DrillState {
  const state = stateAt(record, today);
  const isAgain = state === 'mastered' && sources.some(({ gameId }) => !record?.games.includes(gameId));
  return isAgain ? 'new' : state;
}

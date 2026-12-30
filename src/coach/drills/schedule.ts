import type { Drill } from './collect';

/**
 * متى يرجع كل تمرين. الأيام نصوص «2026-12-30» بتاريخ الجهاز المحلي، فلا ساعة ولا منطقة تدخل في المقارنة.
 */
export type Day = string;

/** ما يُحفظ لتمرين تدرّبت عليه. ما لم تتدرب عليه بلا سجل. */
export interface DrillRecord {
  key: string;
  /** كم مرة متتالية صح من أول مرة وبلا تلميح. 4: أتقنته */
  streak: number;
  /** null: أتقنته، فلا يرجع */
  due: Day | null;
  /** آخر يوم تدرّبت عليه */
  last: Day;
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

/**
 * السجل بعد جواب. clean: صح من أول مرة بلا تلميح. غير ذلك يرجع بكرة ويبدأ من جديد.
 * صح قبل موعده لا يقدّم شيئًا: التباعد هو الذي يثبّته.
 */
export function afterAnswer(
  record: DrillRecord | undefined,
  drill: Pick<Drill, 'key' | 'sources'>,
  clean: boolean,
  today: Day,
): DrillRecord {
  const { key, sources } = drill;
  const state = stateOf(drill, record, today);
  const games = [...new Set([...(record?.games ?? []), ...sources.map(({ gameId }) => gameId)])];
  if (!clean) return { key, streak: 0, due: addDays(today, TOMORROW), last: today, games };
  if (record && (state === 'waiting' || state === 'mastered')) return { ...record, last: today, games };
  const streak = (state === 'due' ? (record?.streak ?? 0) : 0) + 1;
  const due = streak > WAITS.length ? null : addDays(today, waitAfter(streak));
  return { key, streak, due, last: today, games };
}

/**
 * الساعة رجعت للخلف: سجل من «المستقبل» كان سينتظر أطول من مدته. يُحسب من اليوم، ولا يضيع تقدمه.
 */
export function withSaneClock(record: DrillRecord, today: Day): DrillRecord {
  if (record.last <= today) return record;
  const due = record.due === null ? null : addDays(today, waitAfter(record.streak));
  return { ...record, last: today, due };
}

export type DrillState = 'due' | 'new' | 'waiting' | 'mastered';

/** أتقنته ثم غلطت فيه في مباراة بعدها: يرجع جديدًا. */
export function stateOf({ sources }: Pick<Drill, 'sources'>, record: DrillRecord | undefined, today: Day): DrillState {
  if (!record) return 'new';
  if (record.due === null) {
    return sources.some(({ gameId }) => !record.games.includes(gameId)) ? 'new' : 'mastered';
  }
  return record.due <= today ? 'due' : 'waiting';
}

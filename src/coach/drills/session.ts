import type { ReasonKind } from '../explain';
import type { Drill } from './collect';
import { stateOf, type Day, type DrillRecord } from './schedule';

/** حوالي 5 دقائق. */
export const SESSION_SIZE = 5;
/** أكثر من هذا من سبب واحد لا يدخل الجلسة إذا وُجد غيره. */
const SAME_KIND = 2;

export type DrillRecords = ReadonlyMap<string, DrillRecord>;

/** ما حان وقته، والجديد معه: لم تتدرب عليه بعد. */
export const readyDrills = (drills: readonly Drill[], records: DrillRecords, today: Day): Drill[] =>
  drills.filter((drill) => ['due', 'new'].includes(stateOf(drill, records.get(drill.key), today)));

/** يأخذ من المجموعة بترتيبها ما يكفي، وينوّع الأسباب، ثم يكمل بالباقي منها. */
function take(group: readonly Drill[], room: number, taken: readonly Drill[]): Drill[] {
  const picked: Drill[] = [];
  const count = (kind: ReasonKind | null) => [...taken, ...picked].filter((one) => one.kind === kind).length;
  for (const drill of group) {
    if (picked.length < room && count(drill.kind) < SAME_KIND) picked.push(drill);
  }
  for (const drill of group) {
    if (picked.length < room && !picked.includes(drill)) picked.push(drill);
  }
  return picked;
}

/**
 * جلسة: ما حان وقته أولًا، ثم الجديد، والأكبر خسارة أولًا في كل مجموعة. drills مرتبة بالخسارة.
 * kind «تدرّب عليها»: من هذا السبب وحده، وإذا لم يحن وقت شيء منه فالذي ينتظر، ثم ما أتقنته.
 */
export function pickSession(
  drills: readonly Drill[],
  records: DrillRecords,
  today: Day,
  kind: ReasonKind | null = null,
): Drill[] {
  const wanted = kind === null ? drills : drills.filter((drill) => drill.kind === kind);
  const inState = (state: string) => wanted.filter((drill) => stateOf(drill, records.get(drill.key), today) === state);
  const picked: Drill[] = [];
  for (const state of ['due', 'new', ...(kind === null ? [] : ['waiting', 'mastered'])]) {
    const extra = state === 'waiting' || state === 'mastered';
    if (extra && picked.length > 0) break;
    picked.push(...take(inState(state), SESSION_SIZE - picked.length, picked));
  }
  return picked;
}

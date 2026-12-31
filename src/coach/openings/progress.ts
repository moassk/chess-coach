import type { PracticeRecord } from '../../data/records';
import { countText } from '../countText';
import { daysBetween, scheduleAfter, stateAt, withSaneClock, type Day } from '../drills/schedule';
import type { Opening, OpeningLine } from './book';

/** مفتاحه في practice، وشكله في records.ts: practiceKey. */
const keyOf = ({ id }: Pick<OpeningLine, 'id'>) => `opening:${id}`;

/** ما وصلت له في الخط. الشرح أول مرة، ثم من ذاكرتك، ثم يتنوع رد المدرب. */
export const STAGE = { shown: 1, recalled: 2 } as const;

export type LineState = 'new' | 'learning' | 'mastered';

type Practice = ReadonlyMap<string, PracticeRecord>;

const recordOf = (practice: Practice, line: OpeningLine, today: Day): PracticeRecord | undefined => {
  const record = practice.get(keyOf(line));
  return record && withSaneClock(record, today);
};

export interface OpeningProgress {
  state: LineState;
  /** كم خط بدأته، وكم أتقنته، وكم حان وقته */
  started: number;
  mastered: number;
  due: number;
}

/** أتقنتها: كل خطوطها. جديدة: ولا خط بدأته. */
export function progressOf({ lines }: Opening, practice: Practice, today: Day): OpeningProgress {
  const states = lines.map((line) => stateAt(recordOf(practice, line, today), today));
  const count = (wanted: string) => states.filter((state) => state === wanted).length;
  const [started, mastered] = [lines.length - count('new'), count('mastered')];
  const state = started === 0 ? 'new' : mastered === lines.length ? 'mastered' : 'learning';
  return { state, started, mastered, due: count('due') };
}

export interface LinePick {
  line: OpeningLine;
  /** learn: يشرح كل نقلة. recall: من ذاكرتك */
  mode: 'learn' | 'recall';
}

/**
 * الخط التالي: ما حان وقته، الأقدم موعدًا أولًا، ثم الجديد بترتيبه، ثم أي خط تعرفه بلا ترتيب، فيتنوع رد المدرب.
 * skip خط انتهى للتو. chance من 0 إلى 1.
 */
export function pickLine(
  { lines }: Opening,
  practice: Practice,
  today: Day,
  { skip = null, chance = Math.random() }: { skip?: string | null; chance?: number } = {},
): LinePick {
  const all = lines.map((line) => ({ line, record: recordOf(practice, line, today) })).filter(({ line }) => line.id !== skip);
  const [due] = all
    .filter(({ record }) => record && stateAt(record, today) === 'due')
    .sort((a, b) => (a.record?.due ?? '').localeCompare(b.record?.due ?? ''));
  const fresh = all.find(({ record }) => !record);
  const chosen = due ?? fresh ?? all[Math.min(all.length - 1, Math.floor(chance * all.length))];
  const line = chosen?.line ?? (lines[0] as OpeningLine);
  return { line, mode: chosen?.record ? 'recall' : 'learn' };
}

/**
 * السجل بعد درس. الشرح أول مرة: يرجع بكرة. من ذاكرتك بلا غلطة: 3 ثم 7 ثم 21 يومًا ثم أتقنته، وبغلطة بكرة ومن جديد.
 */
export function afterLesson(
  practice: Practice,
  { line, mode }: LinePick,
  clean: boolean,
  now: { today: Day; at: string },
): PracticeRecord {
  const record = recordOf(practice, line, now.today);
  const isClean = mode === 'recall' && clean;
  return {
    key: keyOf(line),
    kind: 'opening',
    ...scheduleAfter(record, isClean, now.today),
    at: now.at,
    clean: isClean,
    level: null,
    stage: Math.max(record?.stage ?? 0, mode === 'learn' ? STAGE.shown : STAGE.recalled),
  };
}

const linesText = (count: number) => countText(count, { one: 'خط واحد', two: 'خطين', few: 'خطوط', many: 'خط' });

const STATE_NAMES: Record<LineState, string> = { new: 'جديدة', learning: 'تتعلمها', mastered: 'أتقنتها' };

/** «تتعلمها: 3 من 8 خطوط. حان وقت خطين». */
export function progressText({ lines }: Opening, { state, started, due }: OpeningProgress): string {
  const name = STATE_NAMES[state];
  if (state === 'new') return `${name}، ${linesText(lines.length)}`;
  const known = state === 'learning' ? `${name}: ${started} من ${linesText(lines.length)}` : name;
  return due > 0 ? `${known}. حان وقت ${linesText(due)}` : known;
}

/** «يرجع لك بكرة». */
export function returnText({ due }: { due: Day | null }, today: Day): string {
  if (due === null) return 'أتقنته.';
  const days = daysBetween(today, due);
  return days <= 1 ? 'يرجع لك بكرة.' : `يرجع لك بعد ${countText(days, { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' })}.`;
}

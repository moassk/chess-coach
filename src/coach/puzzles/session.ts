import { practiceKey, type PracticeRecord } from '../../data/records';
import type { Drill } from '../drills/collect';
import { scheduleAfter, stateAt, withSaneClock, type Day } from '../drills/schedule';
import { SESSION_SIZE } from '../drills/session';
import { answerTime, LEVEL_REACH, levelAfter, type PuzzleResult } from './level';
import type { Puzzle } from './puzzle';

type Practice = ReadonlyMap<string, PracticeRecord>;

/** لغز من البنك، أو موقف من غلطاتك. */
export type SessionItem = { kind: 'puzzle'; puzzle: Puzzle } | { kind: 'mistake'; drill: Drill };

export const itemKey = (item: SessionItem): string =>
  item.kind === 'puzzle' ? practiceKey('puzzle', item.puzzle.id) : item.drill.key;

interface Picking {
  bank: readonly Puzzle[];
  records: Practice;
  level: number;
  today: Day;
  /** موقف واحد من غلطاتك حان وقته، أو null */
  mistake: Drill | null;
  random?: () => number;
}

/**
 * جلسة من 5: ما حان وقته أولًا، والباقي جديد ضمن 100 من مستواك. ثم تُرتّب بالأسهل.
 * ما حان وقته يرجع ولو ابتعد مستواك عنه. وإذا خلص الجديد القريب فأقرب ما بقي.
 */
export function pickPuzzles({ bank, records, level, today, mistake, random = Math.random }: Picking): SessionItem[] {
  const room = SESSION_SIZE - (mistake ? 1 : 0);
  const recordOf = ({ id }: Puzzle) => {
    const record = records.get(practiceKey('puzzle', id));
    return record && withSaneClock(record, today);
  };
  const due = bank
    .flatMap((puzzle) => {
      const record = recordOf(puzzle);
      return record?.due && stateAt(record, today) === 'due' ? [{ puzzle, since: record.due }] : [];
    })
    .sort((a, b) => a.since.localeCompare(b.since) || a.puzzle.rating - b.puzzle.rating)
    .slice(0, room)
    .map(({ puzzle }) => puzzle);

  const distance = ({ rating }: Puzzle) => Math.abs(rating - level);
  const fresh = bank.filter((puzzle) => !recordOf(puzzle));
  const near = fresh.filter((puzzle) => distance(puzzle) <= LEVEL_REACH);
  const picked: Puzzle[] = [...due];
  while (picked.length < room && near.length > 0) {
    picked.push(...near.splice(Math.floor(random() * near.length), 1));
  }
  const rest = fresh.filter((puzzle) => !picked.includes(puzzle)).sort((a, b) => distance(a) - distance(b));
  picked.push(...rest.slice(0, room - picked.length));

  const items = picked
    .sort((a, b) => a.rating - b.rating)
    .map((puzzle): SessionItem => ({ kind: 'puzzle', puzzle }));
  // في النص: ليس أول ما تشوف، ولا يوحي مكانه بشيء
  if (mistake) items.splice(Math.floor(items.length / 2), 0, { kind: 'mistake', drill: mistake });
  return items;
}

/**
 * سجل اللغز بعد جوابه. base سجله ومستواك قبل هذه المحاولة: تلميح ثم غلط يُحسب من البداية، لا فوق بعضه.
 * «القطع غير المحمية» ليست غلطًا ولا تلميحًا، فموعده موعد الصح.
 */
export function puzzleRecord(
  puzzle: Puzzle,
  base: { record: PracticeRecord | undefined; level: number },
  result: PuzzleResult,
  records: Practice,
  now: Date,
  today: Day,
): PracticeRecord {
  const clean = result === 'clean' || result === 'colored';
  return {
    key: practiceKey('puzzle', puzzle.id),
    kind: 'puzzle',
    ...scheduleAfter(base.record && withSaneClock(base.record, today), clean, today),
    at: answerTime(records, now),
    clean,
    level: levelAfter(base.level, puzzle.rating, result),
    stage: 0,
  };
}

import { practiceKey, type PracticeRecord } from '../../data/records';
import { scheduleAfter, stateAt, withSaneClock, type Day } from '../drills/schedule';
import type { WonPosition } from './collect';

type Practice = ReadonlyMap<string, PracticeRecord>;

export const winKey = (gameId: string): string => practiceKey('win', gameId);

/** حان وقته، ثم الجديد. ما أكملته ينتظر موعده. */
export function readyWins(wins: readonly WonPosition[], records: Practice, today: Day): WonPosition[] {
  const inState = (state: string) =>
    wins.filter(({ gameId }) => {
      const record = records.get(winKey(gameId));
      return stateAt(record && withSaneClock(record, today), today) === state;
    });
  return [...inState('due'), ...inState('new')];
}

/** أقرب موعد لما ينتظر. null: لا شيء ينتظر. */
export function nextWinDay(wins: readonly WonPosition[], records: Practice): Day | null {
  return wins.flatMap(({ gameId }) => records.get(winKey(gameId))?.due ?? []).sort()[0] ?? null;
}

/**
 * سجل الموقف بعد محاولة. base سجله قبلها. فزت: بعد 7 أيام ثم 21، ثم لا يرجع. لم تفز: بكرة ومن جديد.
 * فزت قبل موعده: لا يتقدم، كبقية التمارين.
 * الجدول نفسه الذي للتمارين (3 ثم 7 ثم 21)، يبدأ من خطوته الثانية.
 */
export function winRecord(
  gameId: string,
  base: PracticeRecord | undefined,
  { won, clean }: { won: boolean; clean: boolean },
  now: Date,
  today: Day,
): PracticeRecord {
  const sane = base && withSaneClock(base, today);
  const isEarly = won && ['waiting', 'mastered'].includes(stateAt(sane, today));
  const from = sane && isEarly ? sane : { streak: Math.max(1, sane?.streak ?? 0), due: today, last: today };
  return {
    key: winKey(gameId),
    kind: 'win',
    ...scheduleAfter(from, won, today),
    at: now.toISOString(),
    clean,
    level: null,
    stage: 0,
  };
}

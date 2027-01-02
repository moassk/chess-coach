import { useEffect, useRef, useState } from 'react';
import { afterAnswer } from '../../../coach/drills/schedule';
import { pickSession } from '../../../coach/drills/session';
import { levelNow, type PuzzleResult } from '../../../coach/puzzles/level';
import type { Puzzle } from '../../../coach/puzzles/puzzle';
import { itemKey, pickPuzzles, puzzleRecord, type SessionItem } from '../../../coach/puzzles/session';
import { loadPuzzleBank } from '../../../data/puzzleBank';
import type { PracticeRecord } from '../../../data/records';
import { useLocalData } from '../../data';
import { useDrilling, useDrillShelf, type DrillEnd } from '../../drills';

export interface PuzzleSession {
  items: readonly SessionItem[];
  /** بعد آخرها: الختام */
  at: number;
  results: ReadonlyMap<string, PuzzleResult>;
  /** سجل اللغز ومستواك قبل أول ما عُرف عنه: الجواب الأخير يُحسب منه */
  bases: ReadonlyMap<string, { record: PracticeRecord | undefined; level: number }>;
  /** لغز انتهى. true: بجوابك */
  solved: ReadonlyMap<string, boolean>;
  /** موقف من غلطاتك انتهى */
  ended: ReadonlyMap<string, DrillEnd>;
}

export type BankState = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; bank: readonly Puzzle[] };

/** البنك، مرة لكل فتح للتطبيق. الفشل لا يُحفظ، فالإعادة تطلبه من جديد. */
let known: readonly Puzzle[] | null = null;

export function usePuzzleBank(): BankState & { retry: () => void } {
  const [state, setState] = useState<BankState>(known ? { status: 'ready', bank: known } : { status: 'loading' });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (known) return;
    let isCurrent = true;
    setState({ status: 'loading' });
    loadPuzzleBank().then(
      (bank) => {
        known = bank;
        if (isCurrent) setState({ status: 'ready', bank });
      },
      () => isCurrent && setState({ status: 'failed' }),
    );
    return () => {
      isCurrent = false;
    };
  }, [tries]);
  return { ...state, retry: () => setTries(tries + 1) };
}

/** أقصى ما ننتظر مبارياتك: بعدها الجلسة ألغاز فقط، وغلطاتك في الجلسة التالية. */
const SHELF_WAIT_MS = 3000;

/** جلسة «متدرجة» المفتوحة، أو جديدة لما يجهز البنك. */
export function usePuzzleSession(bank: readonly Puzzle[] | null) {
  const data = useLocalData();
  const { puzzles: session, setPuzzles: setSession } = useDrilling();
  const { drills, isReady, today } = useDrillShelf();
  const [isLate, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), SHELF_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const level = () => levelNow(data.snapshot.practice, data.snapshot.rating.points);

  useEffect(() => {
    if (session || !bank || !(isReady || isLate)) return;
    const [mistake = null] = isReady ? pickSession(drills, data.snapshot.drills, today) : [];
    const items = pickPuzzles({ bank, records: data.snapshot.practice, level: level(), today, mistake });
    setSession({ items, at: 0, results: new Map(), bases: new Map(), solved: new Map(), ended: new Map() });
  }, [session, bank, isReady, isLate]);

  const item = session?.items[session.at] ?? null;
  // نتيجتان في اللحظة نفسها: الثانية ترى الأولى
  const latest = useRef(session);
  latest.current = session;
  const change = (next: Partial<PuzzleSession>) => {
    if (!latest.current) return;
    latest.current = { ...latest.current, ...next };
    setSession(latest.current);
  };

  return {
    session,
    item,
    /** المستوى المحفوظ الآن */
    level,
    /** يُحفظ فورًا عند أول تلميح أو غلط أو حل، ثم إذا تغيّر: الإغلاق بعده لا يمحوه */
    settle: (result: PuzzleResult) => {
      const now = latest.current;
      if (!now || !item) return;
      const key = itemKey(item);
      if (now.results.get(key) === result) return;
      const results = new Map(now.results);
      if (item.kind === 'mistake') {
        // السجل نفسه الذي لـ«غلطاتي». أول ما يُعرف يبقى
        if (results.has(key)) return;
        data.saveDrills([afterAnswer(data.snapshot.drills.get(key), item.drill, result === 'clean', today)]);
        change({ results: results.set(key, result) });
        return;
      }
      const { practice } = data.snapshot;
      const base = now.bases.get(key) ?? { record: practice.get(key), level: level() };
      data.savePractice([puzzleRecord(item.puzzle, base, result, practice, new Date(), today)]);
      change({ results: results.set(key, result), bases: new Map(now.bases).set(key, base) });
    },
    finish: (isSolved: boolean) => {
      if (item && latest.current) change({ solved: new Map(latest.current.solved).set(itemKey(item), isSolved) });
    },
    end: (end: DrillEnd) => {
      if (item && latest.current) change({ ended: new Map(latest.current.ended).set(itemKey(item), end) });
    },
    next: () => latest.current && change({ at: latest.current.at + 1 }),
    restart: () => setSession(null),
  };
}


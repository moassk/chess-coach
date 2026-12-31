import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import type { Drill } from '../coach/drills/collect';
import { afterAnswer, type Day } from '../coach/drills/schedule';
import { pickSession, readyDrills } from '../coach/drills/session';
import type { ReasonKind } from '../coach/explain';
import { Backlog, type BacklogState } from '../data/backlog';
import { DrillBook, type DrillShelf } from '../data/drillBook';
import type { PositionLines } from '../engine/stockfish/lines';
import { useAnalyses } from './analyses';
import { useLocalData, useSavedData } from './data';
import type { PuzzleSession } from './screens/puzzles/puzzleSession';

/** كيف انتهى تمرين في هذه الجلسة. uci جوابك الصحيح، أو null: ظهر الجواب. */
export interface DrillEnd {
  uci: string | null;
  /** تحليل ما بعد جوابك، و«لو مرّرت دورك»: لنقول الكلام نفسه إذا رجعت له */
  after: PositionLines;
  pass: PositionLines | null;
}

export interface DrillSession {
  drills: readonly Drill[];
  /** رقم التمرين المعروض. بعد آخرها: الختام */
  at: number;
  /** صح من أول مرة بلا تلميح، أو لا. أول ما يُعرف يُحفظ، ولا يتغير بعده */
  clean: ReadonlyMap<string, boolean>;
  ended: ReadonlyMap<string, DrillEnd>;
}

interface Drilling {
  book: DrillBook;
  backlog: Backlog;
  session: DrillSession | null;
  setSession: (change: (session: DrillSession | null) => DrillSession | null) => void;
  /** جلسة «متدرجة». تبقى وأنت تشوف مراجعة موقف منها من مباراتك وترجع */
  puzzles: PuzzleSession | null;
  setPuzzles: Dispatch<SetStateAction<PuzzleSession | null>>;
}

const DrillContext = createContext<Drilling | null>(null);

/** دفتر التمارين، والجلسة المفتوحة: تبقى وأنت تشوف مراجعة المباراة وترجع. */
export function DrillsProvider({ children }: { children: ReactNode }) {
  const data = useLocalData();
  const analyses = useAnalyses();
  const [book] = useState(() => new DrillBook(data, analyses));
  const [backlog] = useState(() => new Backlog(analyses));
  const [session, setSession] = useState<DrillSession | null>(null);
  const [puzzles, setPuzzles] = useState<PuzzleSession | null>(null);
  const value = useMemo(
    () => ({ book, backlog, session, setSession, puzzles, setPuzzles }),
    [book, backlog, session, puzzles],
  );
  return <DrillContext value={value}>{children}</DrillContext>;
}

export function useDrilling(): Drilling {
  const context = useContext(DrillContext);
  if (!context) throw new Error('useDrills خارج DrillsProvider');
  return context;
}

/** التمارين وغلطات المباريات. تُجمع ما دامت الشاشة مفتوحة. */
export function useDrillShelf(): DrillShelf & { ready: readonly Drill[]; today: Day } {
  const { book } = useDrilling();
  const { drills: records } = useSavedData();
  const shelf = useSyncExternalStore(book.subscribe, () => book.shelf);
  useEffect(() => book.watch(), [book]);
  const ready = useMemo(() => readyDrills(shelf.drills, records, book.today), [shelf, records, book]);
  return { ...shelf, ready, today: book.today };
}

/** «حلّلها»: يحلل ما لم يُحلل ما دامت هذه الشاشة مفتوحة. progress فاضي: لا يعمل. */
export function useBacklog(): { progress: BacklogState | null; start: () => void } {
  const { book, backlog } = useDrilling();
  const progress = useSyncExternalStore(backlog.subscribe, () => backlog.state);
  useEffect(() => () => backlog.stop(), [backlog]);
  return { progress, start: () => void backlog.start(book.shelf.waiting, () => book.collected()) };
}

/** الجلسة المفتوحة، أو جلسة جديدة لما تجهز التمارين. kind: من سبب واحد. */
export function useDrillSession(kind: ReasonKind | null) {
  const { book, session, setSession } = useDrilling();
  const data = useLocalData();
  const { drills, isReady } = useDrillShelf();

  useEffect(() => {
    if (session || !isReady) return;
    const picked = pickSession(drills, data.snapshot.drills, book.today, kind);
    setSession((now) => now ?? { drills: picked, at: 0, clean: new Map(), ended: new Map() });
  }, [session, isReady, drills]);

  const drill = session?.drills[session.at] ?? null;
  return {
    session,
    drill,
    /** أول ما يُعرف: غلط أو تلميح أو صح. يُحفظ فورًا، فالإغلاق بعده لا يمحوه */
    settle: (clean: boolean) => {
      if (!drill || session?.clean.has(drill.key)) return;
      data.saveDrills([afterAnswer(data.snapshot.drills.get(drill.key), drill, clean, book.today)]);
      setSession((now) => now && { ...now, clean: new Map(now.clean).set(drill.key, clean) });
    },
    end: (end: DrillEnd) => {
      if (drill) setSession((now) => now && { ...now, ended: new Map(now.ended).set(drill.key, end) });
    },
    next: () => setSession((now) => now && { ...now, at: now.at + 1 }),
    /** جلسة جديدة مكانها */
    restart: () => setSession(() => null),
  };
}

/** يقفل الجلسة: التالية تبدأ من جديد. */
export function useCloseSession(): () => void {
  const { setSession } = useDrilling();
  return () => setSession(() => null);
}

import { createContext, useContext, useState, type ReactNode } from 'react';
import { MaiaOpponent } from '../../engine/maia/opponent';
import type { Opponent } from '../../engine/match';
import { PriorityOpponent } from '../../engine/priority';
import { useAnalyses } from '../analyses';
import { useLocalData } from '../data';
import { setQuery } from '../router';
import { MatchStore, type MatchSession } from './matchStore';
import { PlacementStore, type PlacementSession } from './placementStore';

interface Stores {
  session: MatchSession | null;
  store: MatchStore;
  test: PlacementSession | null;
  tests: PlacementStore;
  opponent: Opponent;
}

const MatchContext = createContext<Stores | null>(null);

/** المباراة المفتوحة واختبار المستوى المفتوح. محرك Maia واحد لهما ولـ«كمّل الفوز». */
export function MatchProvider({ children }: { children: ReactNode }) {
  const data = useLocalData();
  const analyses = useAnalyses();
  const [session, setSession] = useState<MatchSession | null>(null);
  const [test, setTest] = useState<PlacementSession | null>(null);
  const [stores] = useState(() => {
    const maia = new MaiaOpponent();
    // رده قبل أي تحليل
    const opponent = new PriorityOpponent(maia, analyses.hold);
    return {
      opponent,
      store: new MatchStore(data, analyses, opponent, setSession),
      tests: new PlacementStore(data, maia, opponent, setTest, (id) => setQuery({ result: id })),
    };
  });
  return <MatchContext value={{ session, test, ...stores }}>{children}</MatchContext>;
}

function useStores(): Stores {
  const context = useContext(MatchContext);
  if (!context) throw new Error('useMatchStore خارج MatchProvider');
  return context;
}

export function useMatchStore() {
  const { session, store } = useStores();
  return { session, store };
}

/** الخصم المشترك. لا يُغلق مع شاشة: مباراة ناقصة قد تنتظره. */
export const useOpponent = () => useStores().opponent;

/** اختبار «اعرف مستواي» المفتوح. */
export function usePlacement() {
  const { test, tests } = useStores();
  return { test, tests };
}

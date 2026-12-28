import { createContext, useContext, useState, type ReactNode } from 'react';
import { useAnalyses } from '../analyses';
import { useLocalData } from '../data';
import { MatchStore, type MatchSession } from './matchStore';

const MatchContext = createContext<{ session: MatchSession | null; store: MatchStore } | null>(
  null,
);

export function MatchProvider({ children }: { children: ReactNode }) {
  const data = useLocalData();
  const [session, setSession] = useState<MatchSession | null>(null);
  const analyses = useAnalyses();
  const [store] = useState(() => new MatchStore(data, analyses, setSession));
  return <MatchContext value={{ session, store }}>{children}</MatchContext>;
}

export function useMatchStore() {
  const context = useContext(MatchContext);
  if (!context) throw new Error('useMatchStore خارج MatchProvider');
  return context;
}

import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { LocalData } from '../data/localData';

const DataContext = createContext<LocalData | null>(null);

export function DataProvider({ data, children }: { data: LocalData; children: ReactNode }) {
  return <DataContext value={data}>{children}</DataContext>;
}

export function useLocalData(): LocalData {
  const data = useContext(DataContext);
  if (!data) throw new Error('useLocalData خارج DataProvider');
  return data;
}

/** المباريات المحفوظة، والمباراة الناقصة، وهل الحفظ يعمل. */
export function useSavedData() {
  const data = useLocalData();
  return useSyncExternalStore(data.subscribe, () => data.snapshot);
}

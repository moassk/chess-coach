import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

export function navigate(to: string): void {
  window.history.pushState({ fromApp: true }, '', to);
  notify();
  window.scrollTo(0, 0);
}

/** يغيّر حالة الشاشة الحالية في الرابط بدون خطوة رجوع جديدة. */
export function setQuery(query: Record<string, string>): void {
  const url = `${window.location.pathname}?${new URLSearchParams(query)}`;
  window.history.replaceState(window.history.state, '', url);
  notify();
}

/** يرجع للشاشة السابقة، وإذا انفتح الرابط مباشرة يروح للرئيسية. */
export function goBack(): void {
  if ((window.history.state as { fromApp?: boolean } | null)?.fromApp) window.history.back();
  else navigate('/');
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

export function useQuery(): URLSearchParams {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  return new URLSearchParams(search);
}

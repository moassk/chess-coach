import { useSyncExternalStore } from 'react';

/** المسار الأساسي بدون شرطة أخيرة: «/chess-coach». الشاشات تتعامل بمسارات تبدأ من بعده. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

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

/** «/play/free» تصير «/chess-coach/play/free». */
export function hrefOf(path: string): string {
  return `${BASE}${path}`;
}

/** العكس، ويقبل الشرطة الأخيرة: «/chess-coach/result/» هي «/result». */
function currentPath(): string {
  const path = window.location.pathname.slice(BASE.length).replace(/\/+$/, '');
  return path === '' ? '/' : path;
}

export function navigate(path: string): void {
  window.history.pushState({ fromApp: true }, '', hrefOf(path));
  notify();
  window.scrollTo(0, 0);
}

/** يصحح الرابط بدون خطوة رجوع: شاشة غير متاحة رجعت للرئيسية. */
export function replacePath(path: string): void {
  window.history.replaceState(window.history.state, '', hrefOf(path));
  notify();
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
  return useSyncExternalStore(subscribe, currentPath);
}

export function useQuery(): URLSearchParams {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  return new URLSearchParams(search);
}

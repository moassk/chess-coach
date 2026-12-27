import { BASE_PATH } from '../../tools/staticSite.ts';

const BASE = BASE_PATH.replace(/\/$/, '');

/** نسخة البناء، معروضة مثل GitHub Pages. */
export const SITE = `http://localhost:4173${BASE}`;
/** خادم التطوير، وفيه /dev. */
export const DEV_SITE = `http://localhost:4174${BASE}`;

/** مسار الشاشة بدون المسار الأساسي: «/chess-coach/play/free» هي «/play/free». */
export function screenPath(url: string): string {
  const { pathname } = new URL(url);
  if (!pathname.startsWith(`${BASE}/`)) throw new Error(`خارج المسار الأساسي: ${url}`);
  return pathname.slice(BASE.length);
}

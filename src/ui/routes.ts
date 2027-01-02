/**
 * شاشات الموقع المنشور. البناء يعمل ملف HTML لكل مسار، عشان الرابط المباشر وتحديث الصفحة
 * يشتغلون على GitHub Pages. الملف بدون استيراد، لأن أدوات البناء تقرأه.
 * أي مسار ثاني يرجع للرئيسية. الشاشات التجريبية في وضع التطوير فقط: DevRoutes.tsx.
 */
export const ROUTES = [
  '/',
  '/welcome',
  '/train',
  '/play/free',
  '/play/training',
  '/rated',
  '/play/rated',
  '/puzzles',
  '/puzzles/play',
  '/puzzles/win',
  '/openings',
  '/openings/learn',
  '/test',
  '/result',
  '/review',
  '/games',
  '/drills',
  '/coaches',
  '/settings',
  '/speed',
] as const;

export type Route = (typeof ROUTES)[number];

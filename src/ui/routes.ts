/**
 * شاشات الموقع المنشور. البناء يعمل ملف HTML لكل مسار، عشان الرابط المباشر وتحديث الصفحة
 * يشتغلون على GitHub Pages. الملف بدون استيراد، لأن أدوات البناء تقرأه.
 * أي مسار ثاني يرجع للرئيسية. الشاشات التجريبية في وضع التطوير فقط: DevRoutes.tsx.
 */
export const ROUTES = [
  '/',
  '/welcome',
  '/play/free',
  '/play/training',
  '/play/rated',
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

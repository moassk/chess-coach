/**
 * مسارات الشاشات. البناء يعمل ملف HTML لكل مسار، عشان الرابط المباشر وتحديث الصفحة
 * يشتغلون على GitHub Pages. الملف بدون استيراد، لأن أدوات البناء تقرأه.
 */
export const ROUTES = [
  '/',
  '/welcome',
  '/test',
  '/play/training',
  '/play/free',
  '/play/rated',
  '/result',
  '/review',
  '/coaches',
  '/settings',
] as const;

export type Route = (typeof ROUTES)[number];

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
  // مؤقت إلى نهاية الخطوة 2: قياس Maia على الجهاز
  '/maia',
] as const;

export type Route = (typeof ROUTES)[number];

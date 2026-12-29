import { useSyncExternalStore } from 'react';

/** عرض الكمبيوتر الذي يظهر فيه زر «نسخ بطاقة الحقائق». */
const WIDE = '(min-width: 1100px)';

/** هل النافذة واسعة الآن. ما يعتمد عليه لا يُضاف للصفحة أصلًا تحت هذا العرض، لا يُخفى بالتنسيق. */
export const useWide = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      const query = matchMedia(WIDE);
      query.addEventListener('change', listener);
      return () => query.removeEventListener('change', listener);
    },
    () => matchMedia(WIDE).matches,
  );

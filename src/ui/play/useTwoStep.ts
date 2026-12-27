import { useEffect, useState } from 'react';

export const SURE_TEXT = 'متأكد؟';
const ARMED_MS = 3000;
/** ضغطة مزدوجة بالغلط أسرع من هذا، فلا تُحسب تأكيدًا. */
const DOUBLE_TAP_MS = 400;

/**
 * زر يحتاج ضغطتين: الأولى تحوّله إلى «متأكد؟» ثلاث ثوان، والثانية تنفّذ.
 * needed = false ينفّذ من أول ضغطة.
 */
export function useTwoStep(action: () => void, needed = true) {
  const [armedAt, setArmedAt] = useState<number | null>(null);
  useEffect(() => {
    if (armedAt === null) return;
    const timer = setTimeout(() => setArmedAt(null), ARMED_MS);
    return () => clearTimeout(timer);
  }, [armedAt]);

  const press = () => {
    if (needed && armedAt === null) {
      setArmedAt(performance.now());
      return;
    }
    if (needed && armedAt !== null && performance.now() - armedAt < DOUBLE_TAP_MS) return;
    setArmedAt(null);
    action();
  };
  return { armed: needed && armedAt !== null, press };
}

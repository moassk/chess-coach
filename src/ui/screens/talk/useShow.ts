import { useEffect, useState } from 'react';

/** كم تبقى كل نقلة قبل التي بعدها: تكفي لقراءة جملتها. */
export const SHOW_STEP_MS = 2600;

const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface Show {
  /** null: مقفولة */
  at: number | null;
  open: () => void;
  close: () => void;
  /** ضغطة على خطوة: يقف عندها */
  pick: (index: number) => void;
}

/** «ورّني وش يصير»: يمشي خطوة خطوة وحده ويقف عند آخرها. مع تقليل الحركة لا يمشي إلا بالضغط. */
export function useShow(length: number): Show {
  const [at, setAt] = useState<number | null>(null);
  const [plays, setPlays] = useState(false);
  useEffect(() => {
    if (!plays || at === null || at >= length - 1) return;
    const timer = setTimeout(() => setAt(at + 1), SHOW_STEP_MS);
    return () => clearTimeout(timer);
  }, [plays, at, length]);
  return {
    at,
    open: () => {
      setAt(0);
      setPlays(!isCalm());
    },
    close: () => setAt(null),
    pick: (index) => {
      setPlays(false);
      setAt(index);
    },
  };
}

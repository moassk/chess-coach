import { useMemo, useState } from 'react';
import { unguarded, type Unguarded } from '../../../coach/puzzles/hanging';
import { Scene } from '../../../engine/scene';
import type { BoardProps } from '../../board/Board';
import './unguarded.css';

export interface UnguardedView {
  isOn: boolean;
  toggle: () => void;
  /** null: مطفأة، أو ليس وقتها */
  squares: Unguarded | null;
}

/**
 * «القطع غير المحمية»، مفتاح يبقى إلى آخر الموقف. تُعرض ودورك أن تلعب فقط: لا تحكم على نقلة قبل أن تؤكدها.
 * القطعة المختارة والمظللة بالتلميح تبقيان بلونهما: ترتيب board.css.
 */
export function useUnguarded(board: BoardProps, isReady: boolean): UnguardedView {
  const [isOn, setOn] = useState(false);
  const { fen } = board;
  const isShown = isOn && isReady;
  const squares = useMemo(() => (isShown ? unguarded(new Scene(fen)) : null), [isShown, fen]);
  return { isOn, toggle: () => setOn(!isOn), squares };
}

/** سطر يشرح اللونين. */
export function UnguardedNote() {
  return (
    <p className="unguarded-note">
      <span className="unguarded-loose">بنفسجي: بلا حماية</span>
      <span className="unguarded-falling">أحمر: بتضيع</span>
    </p>
  );
}

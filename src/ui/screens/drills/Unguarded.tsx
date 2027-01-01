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
 * القطعة المختارة والمظللة بالتلميح تبقيان بلونهما.
 */
export function useUnguarded(board: BoardProps, isReady: boolean): UnguardedView {
  const [isOn, setOn] = useState(false);
  const { fen, selected, hint } = board;
  const isShown = isOn && isReady;
  const squares = useMemo(() => {
    if (!isShown) return null;
    const { loose, falling } = unguarded(new Scene(fen));
    const others = (names: readonly string[]) => names.filter((name) => name !== selected && name !== hint);
    return { loose: others(loose), falling: others(falling) };
  }, [isShown, fen, selected, hint]);
  return { isOn, toggle: () => setOn(!isOn), squares };
}

const rule = (names: readonly string[], color: string) =>
  names.length === 0
    ? ''
    : `${names.map((name) => `.play .board .square[data-square='${name}']`).join(',')}{background:var(${color});color:var(--piece-black)}`;

/** يلوّن مربعاتها تحت القطع. الرقعة المشتركة لا تعرف هذا اللون، فالقاعدة تُكتب بأسماء المربعات. */
export function UnguardedColors({ squares }: { squares: Unguarded | null }) {
  if (!squares) return null;
  return <style>{rule(squares.loose, '--unguarded-loose') + rule(squares.falling, '--unguarded-falling')}</style>;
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

import { useState } from 'react';
import { parseFen } from '../../engine/fen';
import type { Color } from '../../engine/game';
import { arrowCounts, countAt, type DrawnArrow } from '../board/arrowCounts';
import type { BoardProps } from '../board/Board';

interface Drawn {
  arrows: readonly DrawnArrow[];
  marks: readonly string[];
  /** أول ضغطة من الضغطتين */
  from: string | null;
}

export interface Drawing {
  /** وضع «أسهم»: القطع لا تتحرك */
  isOn: boolean;
  toggle: () => void;
  close: () => void;
  clear: () => void;
  isEmpty: boolean;
  /** آخر مربع وصله سهم، وكم سهم لي وله عليه. null: لا أسهم */
  last: { square: string; mine: number; his: number } | null;
  /** يضيف الرسم إلى رقعة، وفي وضع «أسهم» يأخذ الضغط بدل القطع */
  on: (board: BoardProps, flipped: boolean) => BoardProps;
}

const NOTHING: Drawn = { arrows: [], marks: [], from: null };
const without = <T,>(items: readonly T[], gone: T) => items.filter((item) => item !== gone);
const ignore = () => undefined;

/**
 * أسهم اللاعب ومربعاته أثناء اللعب. تُمسح مع أي نقلة، ولا تُحفظ، ولا تصل لأي محرك.
 * key يتغير مع كل نقلة وكل موقف معروض، وتغيّره يمسحها فعلًا: رجوع نقلة لا يرجّعها.
 */
export function useDrawing(key: string, playerColor: Color): Drawing {
  const [isOn, setOn] = useState(false);
  const [seen, setSeen] = useState(key);
  const [saved, setSaved] = useState<Drawn>(NOTHING);
  if (seen !== key) {
    setSeen(key);
    setSaved(NOTHING);
  }
  const { arrows, marks, from } = seen === key ? saved : NOTHING;
  const change = (next: Partial<Drawn>) => setSaved({ arrows, marks, from: null, ...next });
  const clear = () => change({ arrows: [], marks: [] });

  const on = (board: BoardProps, flipped: boolean): BoardProps => {
    const kindOf = (square: string): DrawnArrow['kind'] => {
      const piece = parseFen(board.fen).find(({ name }) => name === square)?.piece;
      if (!piece) return 'empty';
      return piece.white === (playerColor === 'w') ? 'mine' : 'his';
    };
    // رسم السهم نفسه مرة ثانية يمسحه، والجديد لا يمسح القديم
    const onArrow = (start: string, to: string) => {
      const same = arrows.find((arrow) => arrow.from === start && arrow.to === to);
      change({ arrows: same ? without(arrows, same) : [...arrows, { from: start, to, kind: kindOf(start) }] });
    };
    const onTap = (square: string) => {
      if (from === null) return change({ from: square });
      if (from === square) return change({});
      onArrow(from, square);
    };
    return {
      ...board,
      ...(isOn
        ? { input: { onTap, canGrab: () => false, onGrab: ignore, onDrop: ignore }, selected: from, targets: [] }
        : {}),
      arrows,
      marks,
      counts: arrowCounts(arrows, board.fen, flipped),
      draw: {
        isOn,
        kindOf,
        onArrow,
        onMark: (square) =>
          change({ marks: marks.includes(square) ? without(marks, square) : [...marks, square] }),
        onClear: () => {
          if (arrows.length > 0 || marks.length > 0) clear();
        },
      },
    };
  };

  const square = arrows[arrows.length - 1]?.to;
  return {
    isOn,
    toggle: () => {
      setOn(!isOn);
      change({});
    },
    close: () => setOn(false),
    clear,
    isEmpty: arrows.length === 0 && marks.length === 0,
    last: square ? { square, ...countAt(arrows, square) } : null,
    on,
  };
}

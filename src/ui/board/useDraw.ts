import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { DrawnArrow } from './arrowCounts';
import type { BoardHandlers } from './useDrag';

/** رسم الأسهم على الرقعة. بالزر الأيمن دائمًا، وبالأيسر أو الإصبع إذا كان الوضع شغالًا. */
export interface BoardDraw {
  /** وضع «أسهم»: السحب يرسم، والقطع لا تتحرك */
  isOn: boolean;
  /** لون سهم يبدأ من هذا المربع */
  kindOf: (from: string) => DrawnArrow['kind'];
  onArrow: (from: string, to: string) => void;
  /** نقرة يمين على مربع */
  onMark: (square: string) => void;
  /** نقرة يسار على مربع فاضي */
  onClear: () => void;
}

/** أقل من هذا تُعتبر ضغطة، مثل سحب القطعة. */
const DRAW_START_PX = 8;

interface Stroke {
  from: string;
  button: number;
  x: number;
  y: number;
  moving: boolean;
}

/** المربع تحت المؤشر، داخل هذه الرقعة. */
export function squareUnder(board: Element, x: number, y: number): string | null {
  const found = document
    .elementsFromPoint(x, y)
    .map((element) => element.closest<HTMLElement>('[data-square]'))
    .find((square) => square && board.contains(square));
  return found?.dataset.square ?? null;
}

/** يلفّ حركات الرقعة نفسها (drag): ما ليس رسمًا يمر إليها كما هو. draft السهم الذي يُرسم الآن. */
export function useDraw(draw: BoardDraw | undefined, drag: BoardHandlers) {
  const stroke = useRef<Stroke | null>(null);
  const skipClick = useRef(false);
  const [draft, setDraft] = useState<{ from: string; to: string } | null>(null);
  if (!draw) return { draft: null, handlers: drag };

  const stop = () => {
    stroke.current = null;
    setDraft(null);
  };
  const handlers: BoardHandlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      stop();
      skipClick.current = false;
      const draws = event.button === 2 || (draw.isOn && event.button === 0 && event.isPrimary);
      if (!draws) return drag.onPointerDown?.(event);
      const from = squareUnder(event.currentTarget, event.clientX, event.clientY);
      if (from) stroke.current = { from, button: event.button, x: event.clientX, y: event.clientY, moving: false };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const current = stroke.current;
      if (!current) return drag.onPointerMove?.(event);
      if (!event.isPrimary) return;
      if (!current.moving) {
        if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < DRAW_START_PX) return;
        current.moving = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      const to = squareUnder(event.currentTarget, event.clientX, event.clientY);
      const next = to && to !== current.from ? { from: current.from, to } : null;
      setDraft((now) => (now?.to === next?.to ? now : next));
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const current = stroke.current;
      if (!current) return drag.onPointerUp?.(event);
      stop();
      const to = squareUnder(event.currentTarget, event.clientX, event.clientY);
      if (current.moving) {
        skipClick.current = true;
        if (to && to !== current.from) draw.onArrow(current.from, to);
      } else if (current.button === 2 && to) {
        draw.onMark(to);
      }
    },
    onPointerCancel: () => {
      stop();
      drag.onPointerCancel?.();
    },
    // بعد السحب يرسل المتصفح ضغطة، وهي ليست من اللاعب
    onClickCapture: (event: MouseEvent) => {
      if (!skipClick.current) return drag.onClickCapture?.(event);
      skipClick.current = false;
      event.stopPropagation();
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (draw.isOn || (event.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') return;
      const square = (event.target as Element).closest('[data-square]');
      if (square && !square.querySelector('.piece')) draw.onClear();
    },
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
  };
  return { draft, handlers };
}

import { useRef, type MouseEvent, type PointerEvent } from 'react';

export interface BoardInput {
  /** ضغطة على مربع */
  onTap: (square: string) => void;
  /** هل في المربع قطعة يقدر اللاعب يحركها الآن */
  canGrab: (square: string) => boolean;
  /** بدأ السحب */
  onGrab: (square: string) => void;
  /** ترك القطعة. to هو null إذا تركها خارج الرقعة */
  onDrop: (from: string, to: string | null) => void;
}

/** حركات المؤشر على الرقعة كلها. */
export interface BoardHandlers {
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove?: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp?: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel?: () => void;
  onClickCapture?: (event: MouseEvent) => void;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  onContextMenu?: (event: MouseEvent) => void;
}

/** أقل من هذا تُعتبر ضغطة، لأن الإصبع يتحرك قليلًا حتى وهو يضغط. */
const DRAG_START_PX = 8;

interface Drag {
  square: HTMLElement;
  piece: SVGElement;
  x: number;
  y: number;
  moving: boolean;
}

/** السحب باللمس والماوس. القطعة تتبع الإصبع مباشرة بدون إعادة رسم الرقعة. */
export function useDrag(input: BoardInput | undefined): BoardHandlers {
  const drag = useRef<Drag | null>(null);
  const skipClick = useRef(false);
  if (!input) return {};

  const release = () => {
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    current.piece.style.transform = '';
    delete current.square.dataset.dragging;
  };

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      release();
      skipClick.current = false;
      if (!event.isPrimary || event.button !== 0) return;
      const square = (event.target as Element).closest<HTMLElement>('[data-square]');
      const piece = square?.querySelector<SVGElement>('.piece');
      if (!square || !piece || !input.canGrab(square.dataset.square ?? '')) return;
      drag.current = { square, piece, x: event.clientX, y: event.clientY, moving: false };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const current = drag.current;
      if (!current || !event.isPrimary) return;
      const x = event.clientX - current.x;
      const y = event.clientY - current.y;
      if (!current.moving) {
        if (Math.hypot(x, y) < DRAG_START_PX) return;
        current.moving = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        current.square.dataset.dragging = '';
        input.onGrab(current.square.dataset.square ?? '');
      }
      current.piece.style.transform = `translate(${x}px, ${y}px)`;
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const current = drag.current;
      release();
      if (!current?.moving) return;
      skipClick.current = true;
      const target = document
        .elementsFromPoint(event.clientX, event.clientY)
        .map((element) => element.closest<HTMLElement>('[data-square]'))
        .find((square) => square && event.currentTarget.contains(square));
      input.onDrop(current.square.dataset.square ?? '', target?.dataset.square ?? null);
    },
    onPointerCancel: release,
    // بعد السحب يرسل المتصفح ضغطة على المربع، وهي ليست من اللاعب
    onClickCapture: (event: MouseEvent) => {
      if (!skipClick.current) return;
      skipClick.current = false;
      event.stopPropagation();
    },
  };
}

import { useEffect } from 'react';
import type { Color } from '../../engine/game';
import type { BoardProps } from '../board/Board';
import type { Table } from './PlayTools';
import { useDrawing } from './useDrawing';
import type { PlayerMove } from './usePlayerMove';

interface TableOptions {
  /** نقلات المباراة: «e2e4» */
  moves: readonly string[];
  playerColor: Color;
  move: PlayerMove;
  /** ما يحتاجك فيه المدرب الآن. مع كل واحد جديد ينقفل الرسم، لأن الضغطة صارت جوابًا */
  needsYou?: string | null;
}

/** الرسم فوق رقعة أي مباراة. لا يلمسها: لا نقلة ولا سجل ولا طلب من محرك. */
export function useTable({ moves, playerColor, move, needsYou = null }: TableOptions) {
  const drawing = useDrawing(String(moves.length), playerColor);

  useEffect(() => {
    if (needsYou) drawing.close();
  }, [needsYou]);

  /** قطعة مختارة أو نقلة تنتظر التأكيد لا تبقى وأنت ترسم */
  const toggle = () => {
    move.reset();
    drawing.toggle();
  };
  const table: Table = { drawing: { ...drawing, toggle } };
  const isFlipped = playerColor === 'b';
  return {
    table,
    /** ما يُعرض: الموقف الحالي، وفوقه الرسم */
    boardOver: (live: BoardProps): BoardProps => ({ ...drawing.on(live, isFlipped), flipped: isFlipped }),
  };
}

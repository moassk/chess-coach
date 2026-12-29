import { useEffect } from 'react';
import type { Color } from '../../engine/game';
import type { BoardProps } from '../board/Board';
import type { Table } from './PlayTools';
import { useBrowse } from './useBrowse';
import { useDrawing } from './useDrawing';
import type { PlayerMove } from './usePlayerMove';

interface TableOptions {
  /** نقلات المباراة: «e2e4» */
  moves: readonly string[];
  playerColor: Color;
  move: PlayerMove;
  /** ما يحتاجك فيه المدرب الآن. مع كل واحد جديد يرجع للموقف الحالي وينقفل الرسم، لأن الضغطة صارت جوابًا */
  needsYou?: string | null;
}

/** الرسم والتفرج فوق رقعة أي مباراة. لا يلمسان المباراة: لا نقلة ولا سجل ولا طلب من محرك. */
export function useTable({ moves, playerColor, move, needsYou = null }: TableOptions) {
  const browse = useBrowse(moves, playerColor);
  const drawing = useDrawing(`${moves.length}-${browse.shown?.ply ?? 'live'}`, playerColor);

  useEffect(() => {
    if (!needsYou) return;
    browse.back();
    drawing.close();
  }, [needsYou]);

  /** قطعة مختارة أو نقلة تنتظر التأكيد لا تبقى وأنت تتفرج أو ترسم */
  const first = (action: (() => void) | null) =>
    action && (() => {
      move.reset();
      action();
    });
  const table: Table = {
    drawing: { ...drawing, toggle: first(drawing.toggle) ?? drawing.toggle },
    browse: {
      ...browse,
      goTo: (ply) => {
        move.reset();
        browse.goTo(ply);
      },
      moves: {
        first: first(browse.moves.first),
        previous: first(browse.moves.previous),
        next: first(browse.moves.next),
        last: first(browse.moves.last),
      },
    },
  };
  const isFlipped = playerColor === 'b';
  return {
    table,
    isBrowsing: browse.shown !== null,
    /** ما يُعرض: الموقف القديم أو الحالي، وفوقه الرسم */
    boardOver: (live: BoardProps): BoardProps => ({
      ...drawing.on(browse.shown?.board ?? live, isFlipped),
      flipped: isFlipped,
    }),
  };
}

import { useMemo, useState } from 'react';
import { Game } from '../../engine/game';
import type { BoardProps } from '../board/Board';
import type { Moves } from '../components/MoveButtons';

interface Browsing {
  /** كم نقلة لُعبت في الموقف المعروض. صفر: بداية المباراة */
  ply: number;
  /** كم نقلة كانت لما بدأ يتفرج */
  since: number;
}

export interface Browse {
  /** null: الرقعة على الموقف الحالي */
  shown: { ply: number; san: string | null; isYours: boolean; board: BoardProps } | null;
  /** الخصم رد وأنت تتفرج */
  hasReply: boolean;
  /** يعرض الموقف بعد هذا العدد من النقلات. آخر واحد هو الرجوع للمباراة */
  goTo: (ply: number) => void;
  back: () => void;
  moves: Moves;
}

/** التفرج على نقلة قديمة أثناء المباراة: عرض فقط. المباراة وسجلها لا يصلهما شيء من هنا. */
export function useBrowse(moves: readonly string[], playerColor: 'w' | 'b'): Browse {
  const [browsing, setBrowsing] = useState<Browsing | null>(null);
  const live = moves.length;
  // رجعت نقلات: ما كان يتفرج عليه قد لا يكون من المباراة
  const now = browsing && browsing.ply < live ? browsing : null;
  const ply = now?.ply ?? live;

  const shown = useMemo(() => {
    if (!now) return null;
    const { position } = new Game(moves.slice(0, now.ply));
    const [last] = position.lastSteps;
    const board: BoardProps = {
      fen: position.fen,
      last: last && [last.from, last.to],
      check: position.checkedKing,
      frame: 'browse',
    };
    const isWhite = now.ply % 2 === 1;
    return {
      ply: now.ply,
      san: position.sans[now.ply - 1] ?? null,
      isYours: isWhite === (playerColor === 'w'),
      board,
    };
  }, [moves, now?.ply, playerColor]);

  const goTo = (next: number) =>
    setBrowsing(next >= live ? null : { ply: Math.max(0, next), since: now?.since ?? live });
  const step = (to: number, isThere: boolean) => (isThere ? () => goTo(to) : null);
  return {
    shown,
    hasReply: now !== null && live > now.since,
    goTo,
    back: () => setBrowsing(null),
    moves: {
      first: step(0, ply > 0),
      previous: step(ply - 1, ply > 0),
      next: step(ply + 1, ply < live),
      last: step(live, ply < live),
    },
  };
}

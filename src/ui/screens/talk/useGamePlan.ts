import { useEffect, useState } from 'react';
import { planOfGame, type GamePlan } from '../../../coach/plan/review';
import type { GameRecord } from '../../../data/records';
import type { PositionLines, SearchLimit } from '../../../engine/stockfish/lines';

/** خطة نهاية الافتتاح لهذه المباراة. null إلى أن تُحسب، أو إذا لم تثبت. */
export function useGamePlan(
  { id, moves, playerColor, training }: GameRecord,
  probe: (fen: string, limit?: SearchLimit) => Promise<PositionLines | null>,
): GamePlan | null {
  const [plan, setPlan] = useState<GamePlan | null>(null);
  useEffect(() => {
    let isCurrent = true;
    void planOfGame({ moves, player: playerColor, training }, probe).then((found) => {
      if (isCurrent) setPlan(found);
    });
    return () => {
      isCurrent = false;
    };
    // الأجوبة تغيّر السجل، ولا تغيّر المباراة
  }, [id]);
  return plan;
}

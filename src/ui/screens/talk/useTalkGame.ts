import { useEffect, useMemo, useState } from 'react';
import type { Passes, TalkGame } from '../../../coach/talk/game';
import type { GameRecord } from '../../../data/records';
import { useAnalyses, type GameAnalysis } from '../../analyses';

/**
 * المباراة وتحليلها وتحليل «لو مرّرت دورك». null إلى أن يجهز كله.
 * إذا لم يجب المحرك تُراجع المباراة بلا تهديدات مؤكدة.
 */
export function useTalkGame(game: GameRecord, { state, review }: GameAnalysis): TalkGame | null {
  const analyses = useAnalyses();
  const [passes, setPasses] = useState<Passes | null>(null);
  const lines = state.status === 'ready' ? state.lines : null;
  useEffect(() => {
    if (!lines) return;
    let isCurrent = true;
    void analyses.passes(game, lines).then((found) => {
      if (isCurrent) setPasses(found ?? {});
    });
    return () => {
      isCurrent = false;
    };
    // الأجوبة تغيّر السجل، ولا تغيّر المباراة
  }, [analyses, game.id, lines]);

  const { playerColor: player, coachId } = game;
  return useMemo(
    () => (review && lines && passes ? { review, lines, passes, player, coachId } : null),
    [review, lines, passes, player, coachId],
  );
}

import { useEffect, useMemo, useState } from 'react';
import type { ReviewedMove } from '../../coach/gameReview';
import { Game, type Color } from '../../engine/game';
import { usePlayerMove } from '../play/usePlayerMove';

/** تبقى النقلة غير الصحيحة ظاهرة لحظة، ثم ترجع. */
const SHOW_WRONG_MS = 700;

export type TryResult = 'waiting' | 'wrong' | 'close' | 'best';

/**
 * «جرّبها بنفسك»: موقف مستقل قبل النقلة، يلعب فيه اللاعب ويُقارن بجواب المحرك.
 * لا يعرف المباراة المحفوظة ولا يلمسها.
 */
export function useTryMove(move: ReviewedMove, color: Color) {
  const [played, setPlayed] = useState<string | null>(null);
  const [result, setResult] = useState<TryResult>('waiting');
  const start = useMemo(() => new Game([], move.fenBefore), [move]);
  const position = useMemo(
    () => (played ? new Game([played], move.fenBefore).position : start.position),
    [played, move, start],
  );
  const solved = result === 'best' || result === 'close';

  // الغلط يرجع لمكانه، والرسالة تبقى إلى المحاولة الثانية
  useEffect(() => {
    if (!played || solved) return;
    const timer = setTimeout(() => setPlayed(null), SHOW_WRONG_MS);
    return () => clearTimeout(timer);
  }, [played, solved]);

  const judge = (uci: string): TryResult => {
    if (uci === move.bestUci) return 'best';
    // كش المات صحيح دائمًا، حتى لو اختار المحرك غيره
    if (new Game([uci], move.fenBefore).position.outcome?.reason === 'checkmate') return 'best';
    return uci === move.alsoGood ? 'close' : 'wrong';
  };

  const playable = {
    playerColor: color,
    preview: (from: string, to: string) => start.preview(from, to),
    play: (uci: string) => {
      setPlayed(uci);
      setResult(judge(uci));
    },
  };
  // بدون تأكيد: لا شيء يضيع هنا
  const playerMove = usePlayerMove(playable, { position, outcome: position.outcome }, false);
  return { result, playerMove };
}

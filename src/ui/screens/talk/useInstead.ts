import { useEffect, useMemo } from 'react';
import { parseFen } from '../../../engine/fen';
import { Game, type Position } from '../../../engine/game';
import { usePlayerMove, type PlayerMove } from '../../play/usePlayerMove';

/**
 * «التجربة من نقلتي»: الرقعة تعرض ما بعد النقلة، وتحريك قطعة لمن لعبها يعني نقلة بدالها، من الموقف قبلها.
 * القطعة التي تحركت تُمسك من مكانها الجديد، ونقلاتها من مكانها القديم. next تحريك صاحب الدور كما هو.
 * played نقلات المباراة إلى النقلة المعروضة. null: لا نقلة معروضة يُلعب بدالها.
 */
export function useInstead(
  played: readonly string[] | null,
  shown: Position,
  next: PlayerMove,
  onPlay: (uci: string) => void,
): PlayerMove {
  const key = played?.join(' ') ?? '';
  const before = useMemo(() => new Game(played?.slice(0, -1) ?? []), [key]);
  const { position } = before;
  const move = usePlayerMove(
    { playerColor: position.turn, preview: (from, to) => before.preview(from, to), play: onPlay },
    { position, outcome: null },
    false,
  );
  // موقف معروض غيره: القطعة المختارة كانت من الذي قبله
  useEffect(() => move.reset(), [key]);
  if (!played || !next.board.input || !move.board.input) return next;

  // التبييت فيه قطعتان تحركتا
  const steps = shown.lastSteps;
  const originOf = (square: string) => steps.find(({ to }) => to === square)?.from ?? square;
  const placeOf = (square: string) => steps.find(({ from }) => from === square)?.to ?? square;
  const isMover = (square: string) => {
    const piece = parseFen(shown.fen).find(({ name }) => name === square)?.piece;
    return piece !== undefined && piece !== null && piece.white === (position.turn === 'w');
  };
  const [ours, theirs] = [move.board.input, next.board.input];
  const selected = move.board.selected ?? null;
  const canReach = (to: string) => position.legal.some((one) => one.from === selected && one.to === to);
  const input = {
    onTap: (square: string) => {
      const isSame = selected !== null && placeOf(selected) === square;
      if (selected !== null && !isSame && canReach(square)) return ours.onTap(square);
      if (isMover(square)) {
        // قطعة لصاحب الدور مختارة، وهذه يقدر ياخذها
        if (next.board.targets?.some((target) => target.square === square)) return theirs.onTap(square);
        next.reset();
        return ours.onTap(originOf(square));
      }
      move.reset();
      theirs.onTap(square);
    },
    canGrab: (square: string) => (isMover(square) ? ours.canGrab(originOf(square)) : theirs.canGrab(square)),
    onGrab: (square: string) => {
      const isOurs = isMover(square);
      (isOurs ? next : move).reset();
      if (isOurs) ours.onGrab(originOf(square));
      else theirs.onGrab(square);
    },
    onDrop: (from: string, to: string | null) => {
      if (!isMover(from)) return theirs.onDrop(from, to);
      // رجعت لمكانها المعروض: ليست نقلة
      ours.onDrop(originOf(from), to === from ? null : to);
    },
  };
  // بيدق يترقى بدالها: الموقف قبل النقلة، وقطع الترقية تحت الرقعة
  if (move.pending) return move;
  if (selected === null) return { ...next, board: { ...next.board, input } };
  const targets = (move.board.targets ?? []).filter(({ square }) => square !== placeOf(selected));
  return { ...next, board: { ...next.board, selected: placeOf(selected), targets, input } };
}

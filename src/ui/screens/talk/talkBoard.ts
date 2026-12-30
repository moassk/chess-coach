import type { TalkGame } from '../../../coach/talk/game';
import { moveAt } from '../../../coach/talk/moveTalk';
import type { ShowStep, TalkSide } from '../../../coach/talk/showMe';
import { uciSquares } from '../../../coach/moves';
import { Game } from '../../../engine/game';
import type { BoardArrow, BoardProps } from '../../board/Board';
import { shownPly, type Stop } from './useTalk';

interface Shown {
  side: TalkSide;
  /** خطوة من «ورّني وش يصير» */
  step: (ShowStep & { key: string }) | null;
  /** السهم الأخضر. ليس قبل أن تجاوب، ولا وأنت قد تجرّب */
  showBest: boolean;
  focus: readonly string[];
}

export const arrow = (uci: string, kind: BoardArrow['kind']): BoardArrow => {
  const [from, to] = uciSquares(uci);
  return { from, to, kind };
};

/** خطوة من «ورّني وش يصير». key يفرق بين حركة وحركة. */
export function stepBoard({ fen, uci, isYours, threat, check, steps }: ShowStep, key: string): BoardProps {
  const [from, to] = uciSquares(uci);
  const kind = isYours ? 'best' : 'his';
  const arrows: BoardArrow[] = [arrow(uci, kind), ...(threat ? [{ from: to, to: threat, kind } as const] : [])];
  return { fen, last: [from, to], arrows, focus: threat ? [threat] : [], check, slide: { key, steps } };
}

/** الرقعة لما هو معروض: موقفها وأسهمها وشارتها معًا، من مكان واحد. */
export function boardFor(game: TalkGame, stop: Stop, { side, step, showBest, focus }: Shown): BoardProps {
  const move = moveAt(game, shownPly(game, stop));
  if (step) return stepBoard(step, step.key);
  const played: BoardProps = { fen: move.fenAfter, last: uciSquares(move.uci) };
  if (typeof stop !== 'number') return played;
  if (side === 'best') {
    const { position } = new Game([move.bestUci], move.fenBefore);
    const [from, to] = uciSquares(move.bestUci);
    return {
      fen: position.fen,
      last: [from, to],
      arrows: [arrow(move.bestUci, 'best')],
      badge: { square: to, label: 'best' },
      check: position.checkedKing,
      slide: { key: `best-${move.bestUci}`, steps: position.lastSteps },
    };
  }
  const [, to] = uciSquares(move.uci);
  const best = showBest && move.uci !== move.bestUci ? [arrow(move.bestUci, 'best')] : [];
  return {
    ...played,
    arrows: [...best, arrow(move.uci, 'played')],
    badge: { square: to, label: move.label },
    // الشارة تكفي مربع النقلة نفسه
    focus: focus.filter((square) => square !== to),
  };
}

/** فرصتك في الموقف المعروض، لشريط التقييم. الأفضل يبقيها كما كانت قبل النقلة. */
export function chanceFor(game: TalkGame, ply: number, side: TalkSide): number {
  const { side: mover, chanceBefore, chanceAfter } = moveAt(game, ply);
  const chance = side === 'best' ? chanceBefore : chanceAfter;
  return mover === game.player ? chance : 100 - chance;
}

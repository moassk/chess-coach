import { useState } from 'react';
import type { Color, Outcome, Position, PromotionPiece, Step } from '../../engine/game';
import type { BoardProps, BoardTarget } from '../board/Board';

/** نقلة على الرقعة لم تُلعب بعد: تنتظر التأكيد أو اختيار قطعة الترقية. */
interface PendingMove {
  from: string;
  to: string;
  promotion: boolean;
  /** بالضغط تنزلق القطعة، وبالسحب هي وصلت مع الإصبع */
  slides: boolean;
}

/** ما تُلعب عليه النقلة: مباراة ضد الخصم، أو موقف «جرّبها بنفسك». */
export interface Playable {
  readonly playerColor: Color;
  play(uci: string): void;
  preview(from: string, to: string): { fen: string; steps: readonly Step[] };
}

export interface PlayerMove {
  board: Pick<BoardProps, 'fen' | 'last' | 'check' | 'selected' | 'targets' | 'slide' | 'input'>;
  pending: PendingMove | null;
  /** «العبها» */
  confirm: () => void;
  /** «رجّعها» */
  takeBack: () => void;
  promote: (piece: PromotionPiece) => void;
  /** يلغي القطعة المختارة والنقلة المنتظرة */
  reset: () => void;
}

/** يحوّل الضغط والسحب إلى نقلات، ويعرض النقلة قبل تأكيدها. */
export function usePlayerMove(
  match: Playable,
  view: { position: Position; outcome: Outcome | null },
  confirmFirst: boolean,
): PlayerMove {
  const { position, outcome } = view;
  const [chosen, setSelected] = useState<string | null>(null);
  const [waiting, setPending] = useState<PendingMove | null>(null);
  // نقلة ظهرت مكانها من قبل (سحب أو تأكيد أو رجوع)، فلا تنزلق مرة ثانية
  const [settledPly, setSettledPly] = useState(position.sans.length);
  const [seenPly, setSeenPly] = useState(position.sans.length);
  if (seenPly !== position.sans.length) {
    setSeenPly(position.sans.length);
    // رجعت نقلات: آخر نقلة للخصم شفتها من قبل
    if (position.sans.length < seenPly) setSettledPly(position.sans.length);
  }

  const myTurn = !outcome && position.turn === match.playerColor;
  // انتهت المباراة وأنت تختار (استسلام، أو قطعة الترقية مفتوحة): ما لم يُلعب يُلغى، والرقعة للموقف القانوني
  const [selected, pending] = myTurn ? [chosen, waiting] : [null, null];
  if (!myTurn && (chosen !== null || waiting !== null)) {
    setSelected(null);
    setPending(null);
  }
  const movesFrom = (square: string) => position.legal.filter((move) => move.from === square);
  const canGrab = (square: string) => myTurn && movesFrom(square).length > 0;

  const play = (uci: string, settled: boolean) => {
    setPending(null);
    setSelected(null);
    if (settled) setSettledPly(position.sans.length + 1);
    match.play(uci);
  };

  const attempt = (from: string, to: string, slides: boolean) => {
    const move = movesFrom(from).find((candidate) => candidate.to === to);
    if (!move) return false;
    if (move.promotion || confirmFirst) {
      setSelected(null);
      setSettledPly(position.sans.length);
      setPending({ from, to, promotion: Boolean(move.promotion), slides });
    } else {
      play(move.uci, !slides);
    }
    return true;
  };

  const onTap = (square: string) => {
    if (!myTurn) return;
    // ضغطة على الرقعة أثناء الانتظار ترجّع القطعة
    setPending(null);
    if (!pending && selected && attempt(selected, square, true)) return;
    setSelected(square !== selected && canGrab(square) ? square : null);
  };

  const input = {
    onTap,
    canGrab: (square: string) => !pending && canGrab(square),
    onGrab: setSelected,
    onDrop: (from: string, to: string | null) => {
      if (to) attempt(from, to, false);
    },
  };

  const preview = pending && match.preview(pending.from, pending.to);
  const [lastStep] = position.lastSteps;
  const ply = position.sans.length;
  const targets: BoardTarget[] = selected
    ? movesFrom(selected).map(({ to, capture }) => ({ square: to, capture }))
    : [];

  const slide = () => {
    if (pending && preview) {
      if (!pending.slides) return null;
      return { key: `${ply}-${pending.from}${pending.to}`, steps: preview.steps };
    }
    return ply === settledPly ? null : { key: String(ply), steps: position.lastSteps };
  };

  return {
    board: {
      fen: preview?.fen ?? position.fen,
      last: pending ? [pending.from, pending.to] : lastStep && [lastStep.from, lastStep.to],
      check: pending ? null : position.checkedKing,
      selected,
      targets,
      slide: slide(),
      input,
    },
    pending,
    confirm: () => {
      if (pending && !pending.promotion) play(`${pending.from}${pending.to}`, true);
    },
    takeBack: () => setPending(null),
    reset: () => {
      setPending(null);
      setSelected(null);
    },
    promote: (piece) => {
      if (pending?.promotion) play(`${pending.from}${pending.to}${piece}`, true);
    },
  };
}

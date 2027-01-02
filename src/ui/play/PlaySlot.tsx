import type { ReactNode } from 'react';
import { moveCountText, outcomeText, VOIDED } from '../../coach/outcome';
import { MODES } from '../../data/modes';
import { isVoided, type PlayMode } from '../../data/records';
import { PROMOTION_PIECES, type Color } from '../../engine/game';
import type { MatchView } from '../../engine/match';
import { Piece } from '../board/Piece';
import { PIECE_NAMES } from '../board/pieceNames';
import { Button } from '../components/Button';
import { SaveWarning } from '../components/SaveWarning';
import { useSavedData } from '../data';
import { percent } from '../format';
import type { PlayerMove } from './usePlayerMove';
import './play-slot.css';

interface PlaySlotProps {
  mode: PlayMode;
  view: MatchView;
  move: PlayerMove;
  playerColor: Color;
  onRetry: () => void;
  onSeeResult: () => void;
  /** المباراة الملغاة لا نتيجة لها ولا مراجعة: بدلها مباراة جديدة في الوضع نفسه */
  onNewGame: () => void;
  /** إذا لا يوجد شيء ينتظر اللاعب */
  idle: ReactNode;
}

/** سطران من النص وزر بجانبهما. */
function Notice({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div className="page-end play-slot play-slot--notice" role="status">
      <div>
        <p className="play-slot-title">{title}</p>
        <p className="play-slot-note">{note}</p>
      </div>
      {children}
    </div>
  );
}

/** القطع الأربع للترقية، مكان الأزرار تحت الرقعة. */
export function PromotionChoices({ move, color }: { move: PlayerMove; color: Color }) {
  return (
    <div className="page-end play-slot play-slot--promotion" role="group" aria-label="رقّ البيدق إلى">
      {PROMOTION_PIECES.map((piece) => (
        <Button key={piece} aria-label={PIECE_NAMES[piece]} onClick={() => move.promote(piece)}>
          <Piece kind={piece} white={color === 'w'} />
        </Button>
      ))}
      <Button onClick={move.takeBack}>رجّعها</Button>
    </div>
  );
}

/**
 * المكان الواحد تحت الرقعة: النتيجة، أو الترقية، أو التأكيد، أو فشل الخصم، أو التحميل،
 * أو ما يخص الوضع (idle). لا يظهر شيء منها فوق الرقعة، والرقعة لا تتحرك بينها.
 */
export function PlaySlot(props: PlaySlotProps) {
  const { mode, view, move, playerColor, onRetry, onSeeResult, onNewGame, idle } = props;
  if (isVoided({ ...view, playerColor })) {
    return (
      <Notice title={VOIDED.name} note={VOIDED.note}>
        <Button look="primary" onClick={onNewGame}>
          لعبة جديدة
        </Button>
      </Notice>
    );
  }
  if (view.outcome) {
    return (
      <Notice
        title={outcomeText(view.outcome, playerColor)}
        note={`${moveCountText(view.position.sans.length)}، ${MODES[mode].name}`}
      >
        <Button look="primary" onClick={onSeeResult}>
          شوف النتيجة
        </Button>
      </Notice>
    );
  }
  if (move.pending?.promotion) {
    return <PromotionChoices move={move} color={playerColor} />;
  }
  if (move.pending) {
    return (
      <div className="page-end play-slot play-slot--confirm">
        <Button look="primary" onClick={move.confirm}>
          العبها
        </Button>
        <Button onClick={move.takeBack}>رجّعها</Button>
      </div>
    );
  }
  if (view.failed) {
    return (
      <Notice title="خصمك ما قدر يلعب" note="مباراتك في مكانها.">
        <Button look="primary" onClick={onRetry}>
          حاول مرة ثانية
        </Button>
      </Notice>
    );
  }
  if (view.download !== null) {
    return (
      <div className="page-end play-slot play-slot--download" role="status">
        <p className="play-slot-note">
          ينزل خصمك أول مرة: <span dir="ltr">{percent(Math.round(view.download * 100))}</span>
        </p>
        <progress max={1} value={view.download} aria-label="تحميل الخصم" />
      </div>
    );
  }
  return idle;
}

/** الهادي والمصنفة: تنبيه الحفظ، أو جملة الوضع. */
export function QuietSlot({ mode }: { mode: 'free' | 'rated' }) {
  const { saveFailed } = useSavedData();
  if (!saveFailed) return <p className="page-end quiet-note">{MODES[mode].note}</p>;
  return (
    <div className="page-end play-slot">
      <SaveWarning />
    </div>
  );
}

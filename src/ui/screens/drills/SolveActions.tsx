import type { ReactNode } from 'react';
import type { Color } from '../../../engine/game';
import { Button } from '../../components/Button';
import { PromotionChoices } from '../../play/PlaySlot';
import type { PlayerMove } from '../../play/usePlayerMove';
import type { Show } from '../talk/useShow';
import type { UnguardedView } from './Unguarded';

interface SolveActionsProps {
  move: PlayerMove;
  color: Color;
  /** «ورّني وش يصير» مفتوحة */
  show: Show | null;
  /** لم ينتهِ: التلميحان */
  isAsking: boolean;
  /** null: لا تلميح بعد هذا */
  hint: (() => void) | null;
  unguarded: UnguardedView;
  /** ضغط تلميحًا: يقفل الرسم */
  onUse: () => void;
  /** أزرار ما بعد الجواب */
  children: ReactNode;
}

/** ما تحت الرقعة في التمرين واللغز: الترقية، أو التأكيد، أو التلميحان، أو ما بعد الجواب. مكان واحد. */
export function SolveActions(props: SolveActionsProps) {
  const { move, color, show, isAsking, hint, unguarded, onUse, children } = props;
  if (move.pending?.promotion) return <PromotionChoices move={move} color={color} />;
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
  if (show) {
    return (
      <div className="page-end drill-actions drill-actions--two">
        <Button look="primary" onClick={show.close}>
          ارجع للجواب
        </Button>
        <Button onClick={show.open}>أعدها</Button>
      </div>
    );
  }
  if (!isAsking) return children;
  return (
    <div className="page-end drill-actions drill-actions--hints">
      <Button
        disabled={!hint}
        onClick={() => {
          onUse();
          hint?.();
        }}
      >
        لمّح لي
      </Button>
      <Button
        className="unguarded-button"
        aria-pressed={unguarded.isOn}
        onClick={() => {
          onUse();
          unguarded.toggle();
        }}
      >
        القطع غير المحمية
      </Button>
    </div>
  );
}

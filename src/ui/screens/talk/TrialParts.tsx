import type { Color } from '../../../engine/game';
import type { BoardProps } from '../../board/Board';
import { Button } from '../../components/Button';
import { PromotionChoices } from '../../play/PlaySlot';
import type { TrialControls, TrialState } from './useTrial';
import './trial.css';

/** عنوان المدرب طول التجربة، فلا تختلط بالمباراة. */
export const TRIAL_TITLE = <span className="trial-title">تجربة، والمباراة ما تتغير</span>;

/** رقعة التجربة: إطارها وسهم أقوى رد. focus ما يذكره الكلام. */
export function trialBoard({ move }: TrialControls, state: TrialState, focus: readonly string[]): BoardProps {
  const isIdle = move.board.selected === null && move.pending === null;
  const onto = move.board.last?.[1];
  return {
    ...move.board,
    frame: 'trial',
    // وأنت تختار نقلتك: النقاط وحدها
    arrows: isIdle ? state.arrows : [],
    focus: isIdle ? focus.filter((square) => square !== onto) : [],
  };
}

/** «العب رده» مكان المبدّل. وفي دورك أنت يلعب أقوى نقلة لك. وجنبه فرصتك بعد نقلة المباراة إذا جرّبت بدالها. */
export function TrialTools({ trial, state, player }: { trial: TrialControls; state: TrialState; player: Color }) {
  return (
    <div className={`talk-tools trial-tools ${state.played === null ? '' : 'trial-tools--instead'}`}>
      {state.played !== null && (
        <p className="trial-played">
          في المباراة صارت <strong dir="ltr">{Math.round(state.played)}%</strong>
        </p>
      )}
      <Button className="trial-reply" disabled={!state.reply} onClick={trial.playReply}>
        {state.position.turn === player ? 'العب أقوى نقلة لي' : 'العب رده'}
      </Button>
    </div>
  );
}

/** الأزرار تحت الرقعة في التجربة، أو قطع الترقية. */
export function TrialActions({ trial, state }: { trial: TrialControls; state: TrialState | null }) {
  const { move } = trial;
  if (move.pending?.promotion) {
    // لون البيدق: صاحب الدور، ليس دائمًا أنت
    const color = move.board.fen.split(' ')[1] === 'w' ? 'b' : 'w';
    return <PromotionChoices move={move} color={color} />;
  }
  return (
    <div className="page-end talk-actions trial-actions">
      <Button disabled={!state?.trial.tried.length} onClick={trial.undo}>
        رجّع نقلة
      </Button>
      <Button look="primary" onClick={trial.close}>
        ارجع للمباراة
      </Button>
    </div>
  );
}

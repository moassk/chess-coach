import type { ReviewedMove } from '../../coach/gameReview';
import { describeMove, type Side } from '../../coach/moves';
import { Button } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { MoveBadge } from '../components/MoveBadge';
import { PromotionChoices } from '../play/PlaySlot';
import { useTryMove, type TryResult } from './useTryMove';

const TEXTS: Record<TryResult, (best: string) => { title: string; note: string }> = {
  waiting: () => ({ title: 'جرّبها بنفسك', note: 'رجعنا لموقفك. وش أفضل نقلة؟' }),
  wrong: () => ({ title: 'فيه أفضل منها', note: 'رجّعناها. جرّب مرة ثانية.' }),
  close: (best) => ({ title: 'نقلة قوية', note: `قريبة جدًا من الأفضل: ${best}.` }),
  best: () => ({ title: 'صح عليك', note: 'هذي أفضل نقلة في الموقف.' }),
};

interface TryMoveProps {
  move: ReviewedMove;
  player: Side;
  onClose: () => void;
}

/** مكان الحكم والرقعة والأزرار في شاشة التحليل، بدون أي أثر للجواب قبل أن يصيب. */
export function TryMove({ move, player, onClose }: TryMoveProps) {
  const { result, playerMove } = useTryMove(move, player);
  const solved = result === 'best' || result === 'close';
  const { title, note } = TEXTS[result](describeMove(move.bestSan));
  return (
    <>
      <section className="verdict" aria-live="polite">
        <MoveBadge label={solved ? 'best' : move.label} size="title" />
        <div>
          <h2 className={solved ? 'label-text--best' : ''}>{title}</h2>
          <p>{note}</p>
        </div>
      </section>
      <GameBoard {...playerMove.board} flipped={player === 'b'} />
      {playerMove.pending?.promotion ? (
        <PromotionChoices move={playerMove} color={player} />
      ) : (
        <div className="page-end">
          <Button className="review-back" look={solved ? 'primary' : 'surface'} onClick={onClose}>
            ارجع للتحليل
          </Button>
        </div>
      )}
    </>
  );
}

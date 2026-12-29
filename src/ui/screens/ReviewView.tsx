import { useState } from 'react';
import type { GameReview, ReviewedMove } from '../../coach/gameReview';
import { describeMove, MOVE_LABELS, type Side } from '../../coach/moves';
import { momentsText, type ReviewView as View } from '../../coach/review';
import { Button } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { MoveBadge } from '../components/MoveBadge';
import { moveNames } from '../components/MovesTable';
import { counter } from '../format';
import { MomentStrip } from './MomentStrip';
import { ReviewFrame } from './ReviewFrame';
import { ReviewTable } from './ReviewTable';
import { TryMove } from './TryMove';
import { arrowsFor, useReview } from './useReview';

function MoveCard({ title, san, kind }: { title: string; san: string; kind: 'played' | 'best' }) {
  return (
    <div className={`move-card move-card--${kind}`}>
      <span className="move-card-text">
        {title}
        <strong>{describeMove(san)}</strong>
      </span>
    </div>
  );
}

interface ReviewViewProps {
  review: GameReview;
  player: Side;
  opponent: string;
}

/** شاشة التحليل كما في الصورتين 05 و12، للمباراة الحقيقية ومباراة المثال. */
export function ReviewView({ review, player, opponent }: ReviewViewProps) {
  const { view, moves, move, index, previous, next, select, changeView } = useReview(review);
  const [trying, setTrying] = useState<ReviewedMove | null>(null);
  const views: [View, string][] = [
    ['key', momentsText(review.moments.length)],
    ['all', `كل النقلات ${review.mine.length}`],
  ];
  const tabs = (
    <div className="segments" role="group" aria-label="أي نقلات تشوف">
      {views
        .filter(([name]) => name === 'all' || review.moments.length > 0)
        .map(([name, text]) => (
          <button
            key={name}
            type="button"
            aria-pressed={view === name}
            onClick={() => {
              setTrying(null);
              changeView(name);
            }}
          >
            {text}
          </button>
        ))}
    </div>
  );

  if (trying === move) {
    return (
      <ReviewFrame tabs={tabs}>
        <TryMove key={move.n} move={move} player={player} onClose={() => setTrying(null)} />
      </ReviewFrame>
    );
  }
  return (
    <ReviewFrame tabs={tabs}>
      <section className="verdict" aria-live="polite">
        <MoveBadge label={move.label} size="title" />
        <div>
          <h2 className={`label-text--${move.label}`}>{MOVE_LABELS[move.label]}</h2>
          <p>{move.explanation?.text}</p>
        </div>
      </section>
      <GameBoard
        fen={move.fenAfter}
        focus={move.explanation?.focus ?? []}
        arrows={arrowsFor(move)}
        flipped={player === 'b'}
      />
      <div className="move-cards">
        <MoveCard title="لعبت" san={move.san} kind={move.uci === move.bestUci ? 'best' : 'played'} />
        <MoveCard title="الأفضل" san={move.bestSan} kind="best" />
      </div>
      <MomentStrip moves={moves} current={move} onSelect={select} />
      <ReviewTable game={review.moves} current={move} {...moveNames(player, opponent)} />
      <div className="page-end review-actions">
        <Button
          className="review-previous"
          disabled={!previous}
          onClick={() => previous && select(previous.n)}
        >
          السابق
        </Button>
        <span className="review-count">{counter(index + 1, moves.length)}</span>
        <Button look="primary" className="review-try" onClick={() => setTrying(move)}>
          جرّبها بنفسك
        </Button>
        <Button className="review-next" disabled={!next} onClick={() => next && select(next.n)}>
          التالي
        </Button>
      </div>
    </ReviewFrame>
  );
}

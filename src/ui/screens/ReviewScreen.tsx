import { describeMove, MOVE_LABELS } from '../../coach/moves';
import type { ReviewView } from '../../coach/review';
import { sampleGame } from '../../data/sampleGame';
import { Button } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { MoveBadge } from '../components/MoveBadge';
import { CloseButton } from '../components/TopBar';
import { counter } from '../format';
import { navigate } from '../router';
import { MomentStrip } from './MomentStrip';
import { ReviewTable } from './ReviewTable';
import { useReview } from './useReview';
import './review.css';
import './review-stages.css';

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

export function ReviewScreen() {
  const review = useReview();
  const { move, moves, index, moment, previous, next, counts } = review;
  const views: [ReviewView, string][] = [
    ['key', `أهم ${counts.key} لحظات`],
    ['all', `كل النقلات ${counts.all}`],
  ];
  return (
    <main className="fit">
      <div className="fit-body review">
        <header className="review-header">
          <h1 className="review-title">تحليل المباراة</h1>
          <CloseButton label="خروج" onClick={() => navigate('/')} />
          <div className="segments" role="group" aria-label="أي نقلات تشوف">
            {views.map(([view, text]) => (
              <button
                key={view}
                type="button"
                aria-pressed={review.view === view}
                onClick={() => review.changeView(view)}
              >
                {text}
              </button>
            ))}
          </div>
        </header>
        <section className="verdict" aria-live="polite">
          <MoveBadge label={move.label} size="title" />
          <div>
            <h2 className={`label-text--${move.label}`}>{MOVE_LABELS[move.label]}</h2>
            <p>{moment?.text}</p>
          </div>
        </section>
        <GameBoard fen={move.fenAfter} focus={moment?.focus ?? []} arrows={review.arrows} />
        <div className="move-cards">
          <MoveCard
            title="لعبت"
            san={move.san}
            kind={move.uci === move.bestUci ? 'best' : 'played'}
          />
          <MoveCard title="الأفضل" san={move.bestSan} kind="best" />
        </div>
        <MomentStrip moves={moves} current={move} onSelect={review.select} />
        <ReviewTable game={sampleGame.moves} current={move} />
        <div className="page-end review-actions">
          <Button
            className="review-previous"
            disabled={!previous}
            onClick={() => previous && review.select(previous.n)}
          >
            السابق
          </Button>
          <span className="review-count">{counter(index + 1, moves.length)}</span>
          <Button look="primary" className="review-try" disabled>
            جرّبها بنفسك
          </Button>
          <Button
            className="review-next"
            disabled={!next}
            onClick={() => next && review.select(next.n)}
          >
            التالي
          </Button>
        </div>
      </div>
    </main>
  );
}

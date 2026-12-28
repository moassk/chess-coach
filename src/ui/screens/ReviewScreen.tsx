import type { GameRecord } from '../../data/records';
import { useGameAnalysis } from '../analyses';
import { AnalysisStatus } from '../components/AnalysisStatus';
import { useSavedData } from '../data';
import { ReviewFrame } from './ReviewFrame';
import { ReviewView } from './ReviewView';

/** تحليل آخر مباراة مكتملة. بدونها يرجع App للرئيسية. */
export function ReviewScreen() {
  const { lastFinished } = useSavedData();
  return lastFinished && <FinishedReview key={lastFinished.id} game={lastFinished} />;
}

function FinishedReview({ game }: { game: GameRecord }) {
  const { state, review, retry } = useGameAnalysis(game);
  if (review && review.mine.length > 0) {
    return <ReviewView review={review} player={game.playerColor} />;
  }
  return (
    <ReviewFrame>
      <div className="review-waiting">
        {review ? (
          <p className="review-empty">المباراة انتهت قبل أول نقلة لك.</p>
        ) : (
          <AnalysisStatus state={state} retry={retry} />
        )}
      </div>
    </ReviewFrame>
  );
}

import type { GameRecord } from '../../data/records';
import { useAnalyses, useGameAnalysis } from '../analyses';
import { AnalysisStatus } from '../components/AnalysisStatus';
import { useLocalData } from '../data';
import { useFinishedGame } from '../finished';
import { navigate } from '../router';
import { ReviewFrame } from './ReviewFrame';
import { TalkView } from './talk/TalkView';
import { useTalkGame } from './talk/useTalkGame';
import './talk/trial.css';

/** «ناقشني»: المباراة التي في الرابط، أو آخر مباراة مكتملة. بدونها يرجع App للرئيسية. */
export function ReviewScreen() {
  const { game, exit, pathTo } = useFinishedGame();
  if (!game) return null;
  const done = () => navigate(pathTo('/result'));
  return <FinishedReview key={game.id} game={game} onExit={exit} onDone={done} />;
}

/** لا رقعة ولا تجربة قبله: مقارنة النقلات تحتاج تحليل المباراة كلها. */
const WAIT = 'انتظر يخلص تحليل المباراة.';

interface FinishedReviewProps {
  game: GameRecord;
  onExit: () => void;
  onDone: () => void;
}

function FinishedReview({ game, onExit, onDone }: FinishedReviewProps) {
  const data = useLocalData();
  const analyses = useAnalyses();
  const analysis = useGameAnalysis(game);
  const talk = useTalkGame(game, analysis);
  if (talk && talk.review.mine.length > 0) {
    return (
      <TalkView
        game={talk}
        record={game}
        probe={(fen, limit) => analyses.study(game, talk.lines, fen, limit)}
        onAnswer={(answer) => data.saveAnswer(game.id, answer)}
        onExit={onExit}
        onDone={onDone}
      />
    );
  }
  const { state, review, retry } = analysis;
  const waiting = () => {
    if (!review) {
      return (
        <>
          <AnalysisStatus state={state} retry={retry} />
          {state.status === 'running' && <p className="review-wait-trial">{WAIT}</p>}
        </>
      );
    }
    if (review.mine.length === 0) {
      return <p className="review-empty">المباراة انتهت قبل أول نقلة لك.</p>;
    }
    return (
      <p className="review-preparing" role="status">
        أجهّز كلامي عن المباراة… {WAIT}
      </p>
    );
  };
  return (
    <ReviewFrame onExit={onExit}>
      <div className="review-waiting">{waiting()}</div>
    </ReviewFrame>
  );
}

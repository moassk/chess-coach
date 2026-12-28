import { COACHES } from '../../coach/coaches';
import { uciSquares, type AnalyzedMove } from '../../coach/moves';
import { moveCountText } from '../../coach/outcome';
import { MODES } from '../../data/modes';
import { sampleGame, sampleReview } from '../../data/sampleGame';
import { toPgn } from '../../engine/pgn';
import { GameBoard } from '../components/GameBoard';
import { navigate } from '../router';
import { ResultView } from './ResultView';

/** شاشة النهاية بمباراة المثال، للمقارنة بالصورتين 04 و13. في وضع التطوير فقط. */

const OPPONENT = COACHES[sampleGame.opponent];
const LAST_MOVE = sampleGame.moves[sampleGame.moves.length - 1] as AnalyzedMove;
const MODE = MODES[sampleGame.mode];

export function SampleResultScreen() {
  return (
    <ResultView
      title={sampleGame.headline}
      note={`${moveCountText(sampleGame.moves.length)}، ${MODE.name}`}
      pgn={toPgn({
        event: MODE.name,
        date: null,
        white: 'أنت',
        black: OPPONENT.name,
        outcome: { winner: 'w', reason: 'checkmate' },
        ending: sampleGame.headline,
        sans: sampleGame.moves.map((move) => move.san),
      })}
      coach={OPPONENT}
      player="w"
      review={sampleReview}
      board={<GameBoard fen={LAST_MOVE.fenAfter} last={uciSquares(LAST_MOVE.uci)} />}
      reviewPath="/review"
      onNewGame={() => navigate(MODE.path)}
    />
  );
}

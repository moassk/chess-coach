import { COACHES } from '../../coach/coaches';
import { uciSquares, type AnalyzedMove } from '../../coach/moves';
import { moveCountText } from '../../coach/outcome';
import { MODES } from '../../data/modes';
import { sampleGame } from '../../data/sampleGame';
import { toPgn } from '../../engine/pgn';
import { Button, SmallButton } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { navigate } from '../router';
import { ResultTable } from './ResultTable';
import { useCopyGame } from './useCopyGame';
import './result.css';

const OPPONENT = COACHES[sampleGame.opponent];
const LAST_MOVE = sampleGame.moves[sampleGame.moves.length - 1] as AnalyzedMove;

const PGN = toPgn({
  event: MODES[sampleGame.mode].name,
  date: null,
  white: 'أنت',
  black: OPPONENT.name,
  outcome: { winner: 'w', reason: 'checkmate' },
  ending: sampleGame.headline,
  sans: sampleGame.moves.map((move) => move.san),
});

/**
 * شاشة النهاية كما في الصورتين 04 و13، بمباراة المثال. في وضع التطوير فقط.
 * الجدول والدرس يدخلان الشاشة الحقيقية (ResultScreen) في الخطوة 4.
 */
export function SampleResultScreen() {
  const { copy, text } = useCopyGame(PGN);
  return (
    <main className="page result result--full">
      <header className="result-header">
        <div>
          <h1>{sampleGame.headline}</h1>
          <p>
            {moveCountText(sampleGame.moves.length)}، {MODES[sampleGame.mode].name}
          </p>
        </div>
        <SmallButton className="result-copy" onClick={copy} aria-live="polite">
          {text}
        </SmallButton>
      </header>
      <ResultTable moves={sampleGame.moves} opponent={OPPONENT} />
      <div className="result-board">
        <GameBoard fen={LAST_MOVE.fenAfter} last={uciSquares(LAST_MOVE.uci)} />
      </div>
      <p className="result-lesson">
        <strong>درسك:</strong> {sampleGame.lesson}
      </p>
      <div className="page-end result-actions">
        <Button look="primary" onClick={() => navigate('/review')}>
          حلّل المباراة
        </Button>
        <Button onClick={() => navigate(MODES[sampleGame.mode].path)}>لعبة جديدة</Button>
        <Button className="result-copy-desktop" onClick={copy} aria-live="polite">
          {text}
        </Button>
      </div>
    </main>
  );
}

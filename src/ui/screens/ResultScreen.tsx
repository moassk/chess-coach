import { useState } from 'react';
import { COACHES } from '../../coach/coaches';
import { uciSquares, type AnalyzedMove } from '../../coach/moves';
import { moveCountText } from '../../coach/outcome';
import { MODES } from '../../data/modes';
import { sampleGame } from '../../data/sampleGame';
import { toPgn } from '../../engine/pgn';
import { Button, SmallButton } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { copyText } from '../copyText';
import { navigate } from '../router';
import { ResultTable } from './ResultTable';
import './result.css';

const OPPONENT = COACHES[sampleGame.opponent];
const LAST_MOVE = sampleGame.moves[sampleGame.moves.length - 1] as AnalyzedMove;

const PGN = toPgn({
  white: 'أنت',
  black: OPPONENT.name,
  result: sampleGame.result,
  moves: sampleGame.moves.map((move) => move.san),
});

/** نص الزر يتغيّر لحظة بعد النسخ، عشان تعرف إنه نجح. */
function useCopyGame() {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    setStatus((await copyText(PGN)) ? 'copied' : 'failed');
    window.setTimeout(() => setStatus('idle'), 2000);
  };
  const text = { idle: 'نسخ المباراة', copied: 'تم النسخ', failed: 'ما انتسخت' }[status];
  return { copy, text };
}

export function ResultScreen() {
  const { copy, text } = useCopyGame();
  return (
    <main className="page result">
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

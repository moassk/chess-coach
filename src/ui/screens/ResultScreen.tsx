import { useMemo } from 'react';
import { COACHES } from '../../coach/coaches';
import { moveCountText, outcomeText } from '../../coach/outcome';
import { MODES } from '../../data/modes';
import type { GameRecord } from '../../data/records';
import { Game } from '../../engine/game';
import { toPgn } from '../../engine/pgn';
import { Avatar } from '../components/Avatar';
import { Button, SmallButton } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { SaveWarning } from '../components/SaveWarning';
import { useSavedData } from '../data';
import { useMatchStore } from '../play/MatchProvider';
import { navigate } from '../router';
import { useAppState } from '../state';
import { CoachName } from './PlayParts';
import { useCopyGame } from './useCopyGame';
import './result.css';

/** نهاية آخر مباراة مكتملة. بدونها يرجع App للرئيسية. */
export function ResultScreen() {
  const { lastFinished } = useSavedData();
  return lastFinished && <FinishedGame key={lastFinished.id} game={lastFinished} />;
}

/** إلى الخطوة 4: النتيجة والموقف الأخير فقط، بدون دقة ولا تصنيفات ولا درس. */
function FinishedGame({ game }: { game: GameRecord }) {
  const { store } = useMatchStore();
  const { coachId, strengthOf } = useAppState();
  const { moves, playerColor, strength, outcome } = game;
  const coach = COACHES[game.coachId];
  const position = useMemo(() => new Game(moves).position, [moves]);
  const title = outcome ? outcomeText(outcome, playerColor) : '';
  const mode = MODES[game.mode].name;
  const names = playerColor === 'w' ? ['أنت', coach.name] : [coach.name, 'أنت'];
  const { copy, text } = useCopyGame(
    toPgn({
      event: mode,
      date: new Date(game.startedAt),
      white: names[0] ?? '',
      black: names[1] ?? '',
      outcome: outcome ?? { winner: null, reason: 'resignation' },
      ending: title,
      sans: position.sans,
    }),
  );
  const [lastStep] = position.lastSteps;

  return (
    <main className="page result result--plain">
      <header className="result-header">
        <div>
          <h1>{title}</h1>
          <p>
            {moveCountText(moves.length)}، {mode}
          </p>
        </div>
        <SmallButton className="result-copy" onClick={copy} aria-live="polite">
          {text}
        </SmallButton>
      </header>
      <section className="result-coach">
        <Avatar coach={coach} size="medium" />
        <CoachName coach={coach} strength={strength} />
      </section>
      <div className="result-board">
        <GameBoard
          fen={position.fen}
          last={lastStep && [lastStep.from, lastStep.to]}
          check={position.checkedKing}
          flipped={playerColor === 'b'}
        />
      </div>
      <SaveWarning />
      <div className="page-end result-actions">
        <Button disabled>حلّل المباراة</Button>
        <Button
          look="primary"
          onClick={() => {
            store.startNew({ coachId, strength: strengthOf(coachId).value });
            navigate('/play/free');
          }}
        >
          لعبة جديدة
        </Button>
        <Button className="result-copy-desktop" onClick={copy} aria-live="polite">
          {text}
        </Button>
      </div>
    </main>
  );
}

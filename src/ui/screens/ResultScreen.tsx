import { useMemo } from 'react';
import { COACHES, TRAINING_COACH } from '../../coach/coaches';
import { moveCountText, outcomeText } from '../../coach/outcome';
import { MODES } from '../../data/modes';
import type { GameRecord } from '../../data/records';
import { Game } from '../../engine/game';
import { toPgn } from '../../engine/pgn';
import { useGameAnalysis } from '../analyses';
import { AnalysisStatus } from '../components/AnalysisStatus';
import { GameBoard } from '../components/GameBoard';
import { useSavedData } from '../data';
import { useMatchStore } from '../play/MatchProvider';
import { navigate } from '../router';
import { useAppState } from '../state';
import { ResultView } from './ResultView';

/** نهاية آخر مباراة مكتملة. بدونها يرجع App للرئيسية. */
export function ResultScreen() {
  const { lastFinished } = useSavedData();
  return lastFinished && <FinishedGame key={lastFinished.id} game={lastFinished} />;
}

/** النتيجة ظاهرة دائمًا، والجدول والدرس يظهران لما يكتمل التحليل. */
function FinishedGame({ game }: { game: GameRecord }) {
  const { store } = useMatchStore();
  const { coachId, strengthOf } = useAppState();
  const { state, review, retry } = useGameAnalysis(game);
  const { moves, playerColor, outcome } = game;
  const coach = COACHES[game.coachId];
  const position = useMemo(() => new Game(moves).position, [moves]);
  const title = outcome ? outcomeText(outcome, playerColor) : '';
  const mode = MODES[game.mode].name;
  const names = playerColor === 'w' ? ['أنت', coach.name] : [coach.name, 'أنت'];
  const [lastStep] = position.lastSteps;

  return (
    <ResultView
      title={title}
      note={`${moveCountText(moves.length)}، ${mode}`}
      pgn={toPgn({
        event: mode,
        date: new Date(game.startedAt),
        white: names[0] ?? '',
        black: names[1] ?? '',
        outcome: outcome ?? { winner: null, reason: 'resignation' },
        ending: title,
        sans: position.sans,
      })}
      coach={coach}
      player={playerColor}
      review={review}
      waiting={<AnalysisStatus state={state} retry={retry} />}
      board={
        <GameBoard
          fen={position.fen}
          last={lastStep && [lastStep.from, lastStep.to]}
          check={position.checkedKing}
          flipped={playerColor === 'b'}
        />
      }
      reviewPath="/review"
      onNewGame={() => {
        // في الوضع نفسه
        const next = game.mode === 'training' ? TRAINING_COACH : coachId;
        store.startNew({ mode: game.mode, coachId: next, strength: strengthOf(next).value });
        navigate(MODES[game.mode].path);
      }}
    />
  );
}

import { useMemo } from 'react';
import { newDrillsOf } from '../../coach/drills/collect';
import { newDrillsText } from '../../coach/drills/words';
import { COACHES, TRAINING_COACH } from '../../coach/coaches';
import { moveCountText, outcomeText } from '../../coach/outcome';
import { pointsChangeText, unsettledText } from '../../coach/rating';
import { MODES } from '../../data/modes';
import { pointsAt } from '../../data/playerRating';
import type { GameRecord } from '../../data/records';
import { Game } from '../../engine/game';
import { toPgn } from '../../engine/pgn';
import { useGameAnalysis } from '../analyses';
import { AnalysisStatus } from '../components/AnalysisStatus';
import { GameBoard } from '../components/GameBoard';
import { useFinishedGame } from '../finished';
import { useSavedData } from '../data';
import { useDrillShelf } from '../drills';
import { useMatchStore } from '../play/MatchProvider';
import { navigate } from '../router';
import { useAppState } from '../state';
import { unfinishedNote } from '../unfinishedNote';
import { ResultView } from './ResultView';

/** نهاية المباراة التي في الرابط، أو آخر مباراة مكتملة. بدونها يرجع App للرئيسية. */
export function ResultScreen() {
  const { game, exit, pathTo } = useFinishedGame();
  if (!game) return null;
  return <FinishedGame key={game.id} game={game} onExit={exit} reviewPath={pathTo('/review')} />;
}

interface FinishedGameProps {
  game: GameRecord;
  onExit: () => void;
  reviewPath: string;
}

/** النتيجة ظاهرة دائمًا، والجدول والدرس يظهران لما يكتمل التحليل. */
function FinishedGame({ game, onExit, reviewPath }: FinishedGameProps) {
  const { store } = useMatchStore();
  const { coachId, strengthOf } = useAppState();
  const { rating, games, placements, unfinished } = useSavedData();
  // المصنفة الناقصة تُكمل دائمًا، بلا سؤال
  const waitingGame = game.mode === 'rated' ? null : unfinished[game.mode];
  const step = rating.steps.get(game.id);
  const { state, review, retry } = useGameAnalysis(game);
  const shelf = useDrillShelf();
  const isCounted = review !== null && shelf.games.some(({ id }) => id === game.id);
  const { moves, playerColor, outcome } = game;
  const coach = COACHES[game.coachId];
  const position = useMemo(() => new Game(moves).position, [moves]);
  const title = outcome ? outcomeText(outcome, playerColor) : '';
  const mode = MODES[game.mode].name;
  const names = playerColor === 'w' ? ['أنت', coach.name] : [coach.name, 'أنت'];
  const yourPoints = useMemo(() => pointsAt(game, games, placements), [game, games, placements]);
  const [lastStep] = position.lastSteps;

  return (
    <ResultView
      title={title}
      note={`${moveCountText(moves.length)}، ${mode}`}
      points={step && pointsChangeText(step, step.n === rating.ratedGames)}
      unsettled={step && unsettledText(step)}
      pgn={toPgn({
        event: mode,
        date: new Date(game.startedAt),
        white: names[0] ?? '',
        black: names[1] ?? '',
        whiteElo: playerColor === 'w' ? yourPoints : game.strength,
        blackElo: playerColor === 'w' ? game.strength : yourPoints,
        outcome: outcome ?? { winner: null, reason: 'resignation' },
        ending: title,
        sans: position.sans,
      })}
      coach={coach}
      strength={game.strength}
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
      reviewPath={reviewPath}
      onExit={onExit}
      drills={isCounted ? newDrillsText(newDrillsOf(shelf.drills, game.id)) : null}
      unfinished={
        waitingGame
          ? { note: unfinishedNote(waitingGame), onContinue: () => navigate(MODES[game.mode].path) }
          : undefined
      }
      onNewGame={() => {
        // في الوضع نفسه
        const next = game.mode === 'training' ? TRAINING_COACH : coachId;
        store.startNew({ mode: game.mode, coachId: next, strength: strengthOf(next).value });
        navigate(MODES[game.mode].path);
      }}
    />
  );
}

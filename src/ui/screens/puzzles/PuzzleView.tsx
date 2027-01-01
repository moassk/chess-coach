import type { CoachId } from '../../../coach/coaches';
import type { PuzzleResult } from '../../../coach/puzzles/level';
import { solverOf, type Puzzle } from '../../../coach/puzzles/puzzle';
import { solutionLine } from '../../../coach/puzzles/why';
import { useAnalyses } from '../../analyses';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { PlayIcon } from '../../components/icons';
import { counter } from '../../format';
import { ArrowsButton, DrawNotice } from '../../play/PlayTools';
import { useDrawing } from '../../play/useDrawing';
import { useAppState } from '../../state';
import { DrillFrame } from '../drills/DrillFrame';
import { SolveActions } from '../drills/SolveActions';
import { UnguardedColors, UnguardedNote, useUnguarded } from '../drills/Unguarded';
import { stepBoard } from '../talk/talkBoard';
import { useShow } from '../talk/useShow';
import { leavePuzzles, PUZZLES_TITLE } from './puzzleNames';
import { usePuzzle } from './usePuzzle';

interface PuzzleViewProps {
  puzzle: Puzzle;
  coachId: CoachId;
  count: string;
  isLast: boolean;
  solved: boolean | undefined;
  settle: (result: PuzzleResult) => void;
  finish: (isSolved: boolean) => void;
  onNext: () => void;
}

/** لغز واحد على الشاشة، بترتيب شاشة التمرين نفسه: الرقعة والأزرار في مكانها بين كل حالاته. */
export function PuzzleView({ puzzle, coachId, count, isLast, solved, settle, finish, onNext }: PuzzleViewProps) {
  const analyses = useAnalyses();
  const { settings } = useAppState();
  const color = solverOf(puzzle);
  const state = usePuzzle({
    puzzle,
    coachId,
    confirmFirst: settings.confirmMove,
    // الألغاز ليست مباراة: مباراة فاضية باسمها، فيقبل المحرك مواقف خارجها
    probe: (fen) => analyses.study({ id: 'puzzle', moves: [] }, [[solutionLine(puzzle)]], fen),
    settle,
    finish,
    solved,
  });
  const { phase, move, steps } = state;
  const isAsking = phase === 'ask';
  const isOver = phase === 'right' || phase === 'answer';
  const isFlipped = color === 'b';
  const drawing = useDrawing(`${puzzle.id}-${phase}`, color);
  const unguarded = useUnguarded(state.board, isAsking && !move.pending);
  const show = useShow(steps.length);
  const step = show.at === null ? null : (steps[show.at] ?? null);
  const board = step ? stepBoard(step, `show-${show.at}`) : isAsking ? drawing.on(state.board, isFlipped) : state.board;
  return (
    <DrillFrame
      title={PUZZLES_TITLE}
      onLeave={leavePuzzles}
      count={step ? counter((show.at ?? 0) + 1, steps.length) : count}
      coachId={coachId}
      text={step?.text ?? state.text}
    >
      <UnguardedColors squares={unguarded.squares} />
      <GameBoard {...board} flipped={isFlipped} />
      <div className="player-row drill-row">
        <div className="drill-notes">
          {state.note && <span className="drill-note">{state.note}</span>}
          {unguarded.squares && <UnguardedNote />}
        </div>
        <div className="play-tools">{isAsking && <ArrowsButton drawing={drawing} />}</div>
      </div>
      {isAsking && drawing.isOn && <DrawNotice drawing={drawing} />}
      <SolveActions
        move={move}
        color={color}
        show={step ? show : null}
        isAsking={!isOver}
        hint={state.hint}
        unguarded={{
          ...unguarded,
          toggle: () => {
            state.color();
            unguarded.toggle();
          },
        }}
        onUse={drawing.close}
      >
        <div className={`page-end drill-actions ${steps.length > 0 ? 'drill-actions--two' : ''}`}>
          <Button look="primary" onClick={onNext}>
            {isLast ? 'الختام' : 'التالي'}
          </Button>
          {steps.length > 0 && (
            <Button className="drill-show" onClick={show.open}>
              <PlayIcon />
              ورّني وش يصير
            </Button>
          )}
        </div>
      </SolveActions>
    </DrillFrame>
  );
}

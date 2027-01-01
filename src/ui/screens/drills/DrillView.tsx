import { COACHES, type CoachId } from '../../../coach/coaches';
import type { Drill } from '../../../coach/drills/collect';
import { playedThen } from '../../../coach/drills/words';
import type { GameRecord } from '../../../data/records';
import { replay } from '../../../engine/replay';
import type { Color } from '../../../engine/game';
import type { PositionLines } from '../../../engine/stockfish/lines';
import { useAnalyses } from '../../analyses';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { PlayIcon } from '../../components/icons';
import { useSavedData } from '../../data';
import type { DrillEnd } from '../../drills';
import { gamePath } from '../../finished';
import { counter, dateText } from '../../format';
import { ArrowsButton, DrawNotice } from '../../play/PlayTools';
import { useDrawing } from '../../play/useDrawing';
import { navigate } from '../../router';
import { useAppState } from '../../state';
import { stepBoard } from '../talk/talkBoard';
import { useShow } from '../talk/useShow';
import { DrillFrame } from './DrillFrame';
import { SolveActions } from './SolveActions';
import { UnguardedColors, UnguardedNote, useUnguarded } from './Unguarded';
import { useDrill } from './useDrill';

interface DrillViewProps {
  drill: Drill;
  game: GameRecord;
  lines: readonly PositionLines[];
  count: string;
  variant: number;
  isLast: boolean;
  ended: DrillEnd | undefined;
  settle: (clean: boolean) => void;
  onEnd: (end: DrillEnd) => void;
  onNext: () => void;
  /** في «متدرجة»: سؤالها وعنوانها وخروجها */
  /** من يتكلم. بدونه: مدرب المباراة */
  coachId?: CoachId;
  ask?: (turn: Color) => string;
  title?: string;
  onLeave?: () => void;
}

/** تمرين واحد على الشاشة. الرقعة والأزرار في مكانها بين كل حالاته. */
export function DrillView(props: DrillViewProps) {
  const { drill, game, lines, count, variant, isLast, ended, settle, onEnd, onNext, ask, title, onLeave } = props;
  const coachId = props.coachId ?? game.coachId;
  const analyses = useAnalyses();
  const { games } = useSavedData();
  const { settings } = useAppState();
  const played = drill.sources.flatMap(({ gameId, ply }) => games.find(({ id }) => id === gameId)?.moves[ply] ?? []);
  const state = useDrill({
    drill,
    game,
    lines,
    played,
    variant,
    confirmFirst: settings.confirmMove,
    probe: (fen, limit) => analyses.study(game, lines, fen, limit),
    settle,
    onEnd,
    ended,
    coachId,
    ask,
  });
  const { phase, move, steps } = state;
  const isAsking = phase === 'ask';
  const isOver = phase === 'right' || phase === 'answer';
  const isFlipped = game.playerColor === 'b';
  const drawing = useDrawing(`${drill.key}-${phase}`, game.playerColor);
  const unguarded = useUnguarded(state.board, isAsking && !move.pending);
  const show = useShow(steps.length);
  const step = show.at === null ? null : (steps[show.at] ?? null);
  const board = step ? stepBoard(step, `show-${show.at}`) : isAsking ? drawing.on(state.board, isFlipped) : state.board;
  const ply = drill.sources[0]?.ply ?? 0;
  const san = replay(game.moves.slice(0, ply + 1))[ply]?.san ?? '';

  return (
    <DrillFrame
      count={step ? counter((show.at ?? 0) + 1, steps.length) : count}
      coachId={coachId}
      text={step?.text ?? state.text}
      title={title}
      onLeave={onLeave}
    >
      <UnguardedColors squares={unguarded.squares} />
      <GameBoard {...board} flipped={isFlipped} />
      <div className="player-row drill-row">
        {isOver ? (
          <p className="drill-source">
            من مباراتك يوم {dateText(game.startedAt)} ضد {COACHES[game.coachId].name}. {playedThen(san)}
          </p>
        ) : (
          <>
            <div className="drill-notes">
              {state.note && <span className="drill-note">{state.note}</span>}
              {unguarded.squares && <UnguardedNote />}
            </div>
            <div className="play-tools">{isAsking && <ArrowsButton drawing={drawing} />}</div>
          </>
        )}
      </div>
      {isAsking && drawing.isOn && <DrawNotice drawing={drawing} />}
      <SolveActions
        move={move}
        color={game.playerColor}
        show={step ? show : null}
        isAsking={!isOver}
        hint={state.hint}
        unguarded={unguarded}
        onUse={drawing.close}
      >
        <div className={`page-end drill-actions ${steps.length > 0 ? 'drill-actions--three' : 'drill-actions--two'}`}>
          <Button look="primary" onClick={onNext}>
            {isLast ? 'الختام' : 'التالي'}
          </Button>
          {steps.length > 0 && (
            <Button className="drill-show" onClick={show.open}>
              <PlayIcon />
              ورّني وش يصير
            </Button>
          )}
          <Button onClick={() => navigate(`${gamePath('/review', game.id)}&view=all&at=${ply + 1}`)}>شوف مراجعتها</Button>
        </div>
      </SolveActions>
    </DrillFrame>
  );
}

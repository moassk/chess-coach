import type { ReactNode } from 'react';
import type { CoachId } from '../../../coach/coaches';
import type { SessionItem } from '../../../coach/puzzles/session';
import { askPuzzle, LOAD_FAILED, LOADING, puzzleSummary } from '../../../coach/puzzles/words';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { SaveWarning } from '../../components/SaveWarning';
import { useSavedData } from '../../data';
import { counter } from '../../format';
import { DrillFrame } from '../drills/DrillFrame';
import { START_FEN, useSavedLines } from '../drills/DrillsScreen';
import { DrillView } from '../drills/DrillView';
import { leavePuzzles, PUZZLES_TITLE } from './puzzleNames';
import { usePuzzleBank, usePuzzleSession } from './puzzleSession';
import { PuzzleView } from './PuzzleView';

const PREPARING = 'أجهّز ألغازك…';

/** جلسة «متدرجة»: 5 مواقف، ثم مستواك في الألغاز. */
export function PuzzlePlayScreen() {
  const bank = usePuzzleBank();
  const playing = usePuzzleSession(bank.status === 'ready' ? bank.bank : null);
  const { choices } = useSavedData();
  const { coachId } = choices;
  const { session, item } = playing;
  if (!session) {
    const text = { loading: LOADING, failed: LOAD_FAILED, ready: PREPARING }[bank.status];
    return (
      <Message coachId={coachId} text={text}>
        {bank.status === 'failed' && (
          <Button look="primary" onClick={bank.retry}>
            حاول مرة ثانية
          </Button>
        )}
      </Message>
    );
  }
  if (!item) return <SessionEnd {...playing} coachId={coachId} />;
  const shared = {
    count: counter(session.at + 1, session.items.length),
    isLast: session.at + 1 === session.items.length,
    onNext: playing.next,
  };
  if (item.kind === 'mistake') return <Mistake key={item.drill.key} item={item} playing={playing} {...shared} />;
  const { puzzle } = item;
  return (
    <PuzzleView
      key={puzzle.id}
      puzzle={puzzle}
      coachId={coachId}
      solved={session.solved.get(`puzzle:${puzzle.id}`)}
      settle={playing.settle}
      finish={playing.finish}
      {...shared}
    />
  );
}

type Playing = ReturnType<typeof usePuzzleSession>;

interface MistakeProps {
  item: Extract<SessionItem, { kind: 'mistake' }>;
  playing: Playing;
  count: string;
  isLast: boolean;
  onNext: () => void;
}

/** موقف من غلطاتك داخل الجلسة: تمرين «غلطاتي» نفسه وسجله، بسؤال اللغز. وبعد الجواب يُقال إنه من مباراتك. */
function Mistake({ item: { drill }, playing, count, ...shared }: MistakeProps) {
  const { games, choices } = useSavedData();
  const gameId = drill.sources[0]?.gameId;
  const game = games.find(({ id }) => id === gameId);
  const lines = useSavedLines(gameId);
  if (!game || !lines) return <Message count={count} coachId={choices.coachId} text={PREPARING} />;
  return (
    <DrillView
      drill={drill}
      game={game}
      lines={lines}
      count={count}
      coachId={choices.coachId}
      variant={0}
      ended={playing.session?.ended.get(drill.key)}
      settle={(clean) => playing.settle(clean ? 'clean' : 'wrong')}
      onEnd={playing.end}
      ask={askPuzzle}
      title={PUZZLES_TITLE}
      onLeave={leavePuzzles}
      {...shared}
    />
  );
}

interface MessageProps {
  count?: string;
  coachId: CoachId;
  text: string;
  children?: ReactNode;
}

function Message({ count, coachId, text, children }: MessageProps) {
  return (
    <DrillFrame title={PUZZLES_TITLE} onLeave={leavePuzzles} count={count} coachId={coachId} text={text}>
      <GameBoard fen={START_FEN} />
      <div className="page-end drill-actions">{children}</div>
    </DrillFrame>
  );
}

/** الختام: كم صح من أول مرة، ومستواك في الألغاز. */
function SessionEnd({ session, level, restart, coachId }: Playing & { coachId: CoachId }) {
  const results = [...(session?.results.values() ?? [])];
  const clean = results.filter((result) => result === 'clean' || result === 'colored').length;
  return (
    <DrillFrame
      title={PUZZLES_TITLE}
      onLeave={leavePuzzles}
      coachId={coachId}
      text={puzzleSummary(clean, session?.items.length ?? 0, level())}
    >
      <GameBoard fen={START_FEN} />
      <SaveWarning />
      <div className="page-end drill-actions drill-actions--two">
        <Button look="primary" onClick={leavePuzzles}>
          خلصنا
        </Button>
        <Button onClick={restart}>جلسة ثانية</Button>
      </div>
    </DrillFrame>
  );
}

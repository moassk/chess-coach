import { useEffect, useState } from 'react';
import type { CoachId } from '../../../coach/coaches';
import { isKind } from '../../../coach/drills/tally';
import { sessionSummary } from '../../../coach/drills/words';
import type { PositionLines } from '../../../engine/stockfish/lines';
import { useAnalyses } from '../../analyses';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { SaveWarning } from '../../components/SaveWarning';
import { useSavedData } from '../../data';
import { useCloseSession, useDrillSession, useDrillShelf } from '../../drills';
import { counter } from '../../format';
import { navigate, useQuery } from '../../router';
import { DrillFrame, DRILLS_HOME } from './DrillFrame';
import { DrillView } from './DrillView';

/** رقعة البداية وراء ختام الجلسة، فلا تتحرك الشاشة */
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** «درّبني على غلطاتي»: جلسة من 5 أو أقل، من مبارياتك أنت. */
export function DrillsScreen() {
  const asked = useQuery().get('kind');
  const kind = isKind(asked) ? asked : null;
  const { games, choices } = useSavedData();
  const drilling = useDrillSession(kind);
  const { session, drill } = drilling;
  const source = drill?.sources[0];
  const game = games.find(({ id }) => id === source?.gameId);
  const lines = useSavedLines(source?.gameId);
  if (!session) return <Message coachId={choices.coachId} text="أشوف مبارياتك…" />;
  if (!drill) return <SessionEnd {...drilling} coachId={choices.coachId} />;
  const count = counter(session.at + 1, session.drills.length);
  if (!game || !lines) return <Message count={count} coachId={choices.coachId} text="أشوف مبارياتك…" />;
  return (
    <DrillView
      key={drill.key}
      drill={drill}
      game={game}
      lines={lines}
      count={count}
      variant={session.at}
      isLast={session.at + 1 === session.drills.length}
      ended={session.ended.get(drill.key)}
      settle={drilling.settle}
      onEnd={drilling.end}
      onNext={drilling.next}
    />
  );
}

/** تحليل المباراة المحفوظ. null إلى أن يُقرأ. */
export function useSavedLines(id: string | undefined): readonly PositionLines[] | null {
  const analyses = useAnalyses();
  const { games } = useSavedData();
  const [found, setFound] = useState<{ id: string; lines: readonly PositionLines[] } | null>(null);
  const game = games.find((one) => one.id === id);
  useEffect(() => {
    if (!game) return;
    let isCurrent = true;
    void analyses.saved(game).then((lines) => isCurrent && lines && setFound({ id: game.id, lines }));
    return () => {
      isCurrent = false;
    };
  }, [analyses, id]);
  return found && found.id === id ? found.lines : null;
}

function Message({ count, coachId, text }: { count?: string; coachId: CoachId; text: string }) {
  return (
    <DrillFrame count={count} coachId={coachId} text={text}>
      <GameBoard fen={START_FEN} />
    </DrillFrame>
  );
}

type SessionEndProps = ReturnType<typeof useDrillSession> & { coachId: CoachId };

/** الختام: كم صح من أول مرة، ومتى يرجع الباقي. وجلسة ثانية إذا بقي شيء. */
function SessionEnd({ session, restart, coachId }: SessionEndProps) {
  const { ready } = useDrillShelf();
  const close = useCloseSession();
  const total = session?.drills.length ?? 0;
  const clean = [...(session?.clean.values() ?? [])].filter(Boolean).length;
  const done = () => {
    navigate(DRILLS_HOME);
    close();
  };
  return (
    <DrillFrame coachId={coachId} text={total === 0 ? 'ما فيه تمرين حان وقته الحين.' : sessionSummary(clean, total)}>
      <GameBoard fen={START_FEN} />
      <SaveWarning />
      <div className={`page-end drill-actions ${total > 0 && ready.length > 0 ? 'drill-actions--two' : ''}`}>
        <Button look="primary" onClick={done}>
          خلصنا
        </Button>
        {total > 0 && ready.length > 0 && <Button onClick={restart}>جلسة ثانية</Button>}
      </div>
    </DrillFrame>
  );
}

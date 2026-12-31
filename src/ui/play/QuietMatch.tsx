import { useEffect, useSyncExternalStore } from 'react';
import { COACHES } from '../../coach/coaches';
import { VOIDED } from '../../coach/outcome';
import { MODES } from '../../data/modes';
import { wouldBeVoided } from '../../data/records';
import { SmallButton } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { CloseButton } from '../components/TopBar';
import { useSavedData } from '../data';
import { navigate } from '../router';
import { useAppState } from '../state';
import { useMatchStore } from './MatchProvider';
import type { MatchSession } from './matchStore';
import { PlaySlot, QuietSlot } from './PlaySlot';
import { QuietLayout } from './QuietLayout';
import { usePlayerMove } from './usePlayerMove';
import { useTable } from './useTable';
import { SURE_TEXT, useTwoStep } from './useTwoStep';

/**
 * مباراة كاملة ضد Maia، هادية أو مصنفة. المدرب ساكت، ولا يظهر أي أثر للتحليل.
 * بعد النهاية تبقى الرقعة على الموقف الأخير، واللاعب يفتح النتيجة بنفسه.
 */
export function QuietMatch({ mode }: { mode: 'free' | 'rated' }) {
  const { session, store } = useMatchStore();
  const { coachId, strengthOf } = useAppState();
  const strength = strengthOf(coachId).value;

  // عند فتح الشاشة فقط: يكمل المباراة الموجودة أو يبدأ وحدة
  useEffect(() => {
    store.open({ mode, coachId, strength });
  }, []);

  if (session?.mode !== mode) return null;
  return (
    <LiveMatch
      key={session.id}
      mode={mode}
      session={session}
      onExit={() => {
        navigate('/');
        store.leave();
      }}
      // open لا startNew: ناقصة أقدم في الوضع نفسه تُكمل، ولا تُنهى بلا سؤال
      onNewGame={() => store.open({ mode, coachId, strength })}
    />
  );
}

interface LiveMatchProps {
  mode: 'free' | 'rated';
  session: MatchSession;
  onExit: () => void;
  onNewGame: () => void;
}

function LiveMatch({ mode, session: { match, coachId }, onExit, onNewGame }: LiveMatchProps) {
  const view = useSyncExternalStore(match.subscribe, () => match.view);
  const { settings } = useAppState();
  const move = usePlayerMove(match, view, settings.confirmMove);
  const { table, boardOver } = useTable({ moves: view.moves, playerColor: match.playerColor, move });
  const { position, outcome, thinking, failed } = view;

  // المباراة محفوظة ويكملها زر الرئيسية. نسأل فقط إذا الحفظ لا يعمل والخروج قد يضيّعها
  const { saveFailed } = useSavedData();
  const exit = useTwoStep(onExit, saveFailed && position.sans.length > 0 && !outcome);
  const resign = useTwoStep(() => match.resign());
  const isVoid = wouldBeVoided({ moves: view.moves, playerColor: match.playerColor });
  const myTurn = !outcome && !thinking && !failed;

  return (
    <QuietLayout
      title={MODES[mode].name}
      start={<CloseButton label="خروج" onClick={exit.press} armed={exit.armed} />}
      end={
        outcome ? undefined : (
          <SmallButton
            className="resign"
            look={resign.armed ? 'danger' : 'surface'}
            onClick={resign.press}
          >
            {resign.armed ? (isVoid ? `${VOIDED.action}؟` : SURE_TEXT) : 'استسلام'}
          </SmallButton>
        )
      }
      coach={COACHES[coachId]}
      strength={match.strength}
      opponentNote={thinking ? 'يفكّر' : undefined}
      board={<GameBoard {...boardOver(move.board)} />}
      table={table}
      playerNote={myTurn ? 'دورك' : undefined}
      moves={position.sans}
      playerColor={match.playerColor}
      slot={
        <PlaySlot
          mode={mode}
          view={view}
          move={move}
          playerColor={match.playerColor}
          onRetry={() => match.retry()}
          onSeeResult={() => navigate('/result')}
          onNewGame={onNewGame}
          idle={<QuietSlot mode={mode} />}
        />
      }
    />
  );
}

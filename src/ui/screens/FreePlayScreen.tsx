import { useEffect, useSyncExternalStore } from 'react';
import { COACHES } from '../../coach/coaches';
import { MODES } from '../../data/modes';
import { SmallButton } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { CloseButton } from '../components/TopBar';
import { useSavedData } from '../data';
import { useMatchStore } from '../play/MatchProvider';
import type { MatchSession } from '../play/matchStore';
import { PlaySlot, QuietSlot } from '../play/PlaySlot';
import { QuietLayout } from '../play/QuietLayout';
import { usePlayerMove } from '../play/usePlayerMove';
import { SURE_TEXT, useTwoStep } from '../play/useTwoStep';
import { navigate } from '../router';
import { useAppState } from '../state';

/**
 * مباراة كاملة ضد Maia. المدرب ساكت، ولا يظهر أي أثر للتحليل.
 * بعد النهاية تبقى الرقعة على الموقف الأخير، واللاعب يفتح النتيجة بنفسه.
 */
export function FreePlayScreen() {
  const { session, store } = useMatchStore();
  const { coachId, strengthOf } = useAppState();
  const strength = strengthOf(coachId).value;

  // عند فتح الشاشة فقط: يكمل المباراة الموجودة أو يبدأ وحدة
  useEffect(() => {
    store.open({ mode: 'free', coachId, strength });
  }, []);

  if (session?.mode !== 'free') return null;
  return (
    <LiveMatch
      key={session.id}
      session={session}
      onExit={() => {
        navigate('/');
        store.leave();
      }}
    />
  );
}

interface LiveMatchProps {
  session: MatchSession;
  onExit: () => void;
}

function LiveMatch({ session: { match, coachId }, onExit }: LiveMatchProps) {
  const view = useSyncExternalStore(match.subscribe, () => match.view);
  const { settings } = useAppState();
  const move = usePlayerMove(match, view, settings.confirmMove);
  const { position, outcome, thinking, failed } = view;

  // المباراة محفوظة ويكملها زر الرئيسية. نسأل فقط إذا الحفظ لا يعمل والخروج قد يضيّعها
  const { saveFailed } = useSavedData();
  const exit = useTwoStep(onExit, saveFailed && position.sans.length > 0 && !outcome);
  const resign = useTwoStep(() => match.resign());
  const myTurn = !outcome && !thinking && !failed;

  return (
    <QuietLayout
      title={MODES.free.name}
      start={<CloseButton label="خروج" onClick={exit.press} armed={exit.armed} />}
      end={
        outcome ? undefined : (
          <SmallButton
            className="resign"
            look={resign.armed ? 'danger' : 'surface'}
            onClick={resign.press}
          >
            {resign.armed ? SURE_TEXT : 'استسلام'}
          </SmallButton>
        )
      }
      coach={COACHES[coachId]}
      strength={match.strength}
      opponentNote={thinking ? 'يفكّر' : undefined}
      board={<GameBoard {...move.board} flipped={match.playerColor === 'b'} />}
      playerNote={myTurn ? 'دورك' : undefined}
      moves={position.sans}
      slot={
        <PlaySlot
          mode="free"
          view={view}
          move={move}
          playerColor={match.playerColor}
          onRetry={() => match.retry()}
          onSeeResult={() => navigate('/result')}
          idle={<QuietSlot />}
        />
      }
    />
  );
}

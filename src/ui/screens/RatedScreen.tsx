import { COACHES } from '../../coach/coaches';
import { MODES } from '../../data/modes';
import { QUIET_GAME } from '../../data/positions';
import { SmallButton } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { CloseButton } from '../components/TopBar';
import { QuietLayout } from '../play/QuietLayout';
import { navigate } from '../router';
import { useAppState } from '../state';

/** المصنفة بموقف ثابت إلى الخطوة 7. */
export function RatedScreen() {
  const { coachId, strengthOf } = useAppState();
  return (
    <QuietLayout
      title={MODES.rated.name}
      start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
      end={
        <SmallButton className="resign" disabled>
          استسلام
        </SmallButton>
      }
      coach={COACHES[coachId]}
      strength={strengthOf(coachId).value}
      board={<GameBoard fen={QUIET_GAME.fen} last={QUIET_GAME.last} />}
      playerNote="دورك"
      moves={QUIET_GAME.moves}
      slot={<p className="page-end quiet-note">{MODES.rated.note}</p>}
    />
  );
}

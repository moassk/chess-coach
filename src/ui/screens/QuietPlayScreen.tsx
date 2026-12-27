import { COACHES } from '../../coach/coaches';
import { MODES } from '../../data/modes';
import { QUIET_GAME } from '../../data/positions';
import { Avatar } from '../components/Avatar';
import { SmallButton } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { MovesTable } from '../components/MovesTable';
import { RecentMoves } from '../components/RecentMoves';
import { CloseButton, TopBar } from '../components/TopBar';
import { navigate } from '../router';
import { useAppState } from '../state';
import { CoachName, PlayerRow } from './PlayParts';
import './play.css';

/** اللعب الحر والمصنفة: المدرب ساكت. */
export function QuietPlayScreen({ mode }: { mode: 'free' | 'rated' }) {
  const { coachId, strengthOf } = useAppState();
  const { name, note } = MODES[mode];
  const coach = COACHES[coachId];
  return (
    <main className="fit">
      <div className="fit-body play play--quiet">
        <TopBar
          title={name}
          start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
          end={<SmallButton className="resign" disabled>استسلام</SmallButton>}
        />
        <section className="opponent">
          <Avatar coach={coach} size="small" />
          <CoachName coach={coach} strength={strengthOf(coachId).value} />
        </section>
        <GameBoard fen={QUIET_GAME.fen} last={QUIET_GAME.last} />
        <PlayerRow note="دورك" />
        <RecentMoves moves={QUIET_GAME.moves} />
        <MovesTable moves={QUIET_GAME.moves} />
        <p className="page-end quiet-note">{note}</p>
      </div>
    </main>
  );
}

import { COACHES } from '../../coach/coaches';
import { pointsText, ratedGamesLeft } from '../../coach/rating';
import { MODES } from '../../data/modes';
import { player } from '../../data/player';
import { Avatar } from '../components/Avatar';
import { ChoiceButton, SmallButton } from '../components/Button';
import { StrengthSlider } from '../components/StrengthSlider';
import { SettingsButton } from '../components/TopBar';
import { navigate } from '../router';
import { useAppState } from '../state';
import './home.css';

export function HomeScreen() {
  const { coachId } = useAppState();
  const coach = COACHES[coachId];
  const modes = Object.values(MODES);
  // الزر الأساسي هو أول وضع جاهز: الحر الآن، والتدريب من الخطوة 6
  const main = modes.find((mode) => mode.ready);
  const gamesLeft = ratedGamesLeft(player.ratedGames);
  return (
    <main className="page home">
      <div className="home-settings">
        <SettingsButton />
      </div>
      <header className="home-header">
        <div>
          <h1>نقاطك</h1>
          <div className="home-points">{pointsText(player.points, player.ratedGames)}</div>
        </div>
        {gamesLeft > 0 && <p>باقي {gamesLeft} مباريات مصنفة ويثبت رقمك</p>}
      </header>
      <section className="home-coach">
        <div className="coach-line">
          <Avatar coach={coach} size="medium" />
          <div className="coach-line-text">
            <div className="coach-line-name">{coach.name}</div>
            <div className="coach-line-note">{coach.homeLine}</div>
          </div>
          <SmallButton look="outline" onClick={() => navigate('/coaches')}>
            غيّر
          </SmallButton>
        </div>
        <StrengthSlider coachId={coachId} label={coach.strengthLabel} />
      </section>
      <div className="page-end home-modes">
        {modes.map((mode) => (
          <ChoiceButton
            key={mode.path}
            primary={mode === main}
            disabled={!mode.ready}
            title={mode.name}
            note={mode.homeLine}
            onClick={() => navigate(mode.path)}
          />
        ))}
      </div>
    </main>
  );
}

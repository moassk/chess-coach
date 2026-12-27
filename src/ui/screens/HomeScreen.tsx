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

function Skills() {
  return (
    <div className="skills">
      {player.skills.map(({ name, percent, level }) => (
        <div key={name} className="skill">
          <span>{name}</span>
          <div className="skill-bar">
            <div style={{ width: `${percent}%` }} />
          </div>
          <span className="skill-level">{level}</span>
        </div>
      ))}
    </div>
  );
}

function Goal() {
  const { text, progressLabel, done, total } = player.goal;
  return (
    <section className="goal">
      <h2>{text}</h2>
      <div className="goal-progress" role="img" aria-label={progressLabel}>
        {Array.from({ length: total }, (_, i) => (
          <div key={i} className={i < done ? 'is-done' : ''} />
        ))}
      </div>
    </section>
  );
}

export function HomeScreen() {
  const { coachId } = useAppState();
  const coach = COACHES[coachId];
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
      <Skills />
      <Goal />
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
        {Object.values(MODES).map(({ name, homeLine, path }, i) => (
          <ChoiceButton
            key={path}
            primary={i === 0}
            title={name}
            note={homeLine}
            onClick={() => navigate(path)}
          />
        ))}
      </div>
    </main>
  );
}

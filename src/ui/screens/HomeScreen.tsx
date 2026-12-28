import { COACHES } from '../../coach/coaches';
import { moveCountText } from '../../coach/outcome';
import { pointsText, ratedGamesLeft } from '../../coach/rating';
import { MODES } from '../../data/modes';
import { player } from '../../data/player';
import type { GameRecord } from '../../data/records';
import { Avatar } from '../components/Avatar';
import { ChoiceButton, SmallButton } from '../components/Button';
import { StrengthSlider } from '../components/StrengthSlider';
import { SettingsButton } from '../components/TopBar';
import { SaveWarning } from '../components/SaveWarning';
import { useSavedData } from '../data';
import { navigate } from '../router';
import { useAppState } from '../state';
import './home.css';

/** «ضد أبو صالح، 12 نقلة». المدرب من المباراة نفسها، لا المدرب المختار الآن. */
const unfinishedNote = ({ coachId, moves }: GameRecord) =>
  `ضد ${COACHES[coachId].name}، ${moveCountText(moves.length)}`;

export function HomeScreen() {
  const { unfinished } = useSavedData();
  const { coachId } = useAppState();
  const coach = COACHES[coachId];
  const modes = Object.values(MODES);
  // الزر الأساسي هو أول وضع جاهز
  const main = modes.find((mode) => mode.ready);
  const gamesLeft = ratedGamesLeft(player.ratedGames);
  return (
    <main className="page home">
      <div className="home-top">
        <SmallButton onClick={() => navigate('/games')}>مبارياتي</SmallButton>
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
      <SaveWarning />
      <div className="page-end home-modes">
        {modes.map((mode) => {
          const game = 'resume' in mode ? unfinished[mode.id] : null;
          return (
            <ChoiceButton
              key={mode.path}
              primary={mode === main}
              disabled={!mode.ready}
              title={game && 'resume' in mode ? mode.resume : mode.name}
              note={game ? unfinishedNote(game) : mode.homeLine}
              onClick={() => navigate(mode.path)}
            />
          );
        })}
      </div>
    </main>
  );
}

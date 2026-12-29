import { COACHES } from '../../coach/coaches';
import { moveCountText } from '../../coach/outcome';
import { pointsText, settleText } from '../../coach/rating';
import { MODES } from '../../data/modes';
import type { GameRecord } from '../../data/records';
import { Avatar } from '../components/Avatar';
import { ChoiceButton, SmallButton } from '../components/Button';
import { Skills } from '../components/Skills';
import { StrengthSlider } from '../components/StrengthSlider';
import { SettingsButton } from '../components/TopBar';
import { SaveWarning } from '../components/SaveWarning';
import { TestRow } from './TestRow';
import { useSavedData } from '../data';
import { navigate } from '../router';
import { useAppState } from '../state';
import './home.css';

/** «ضد أبو صالح، 12 نقلة». المدرب من المباراة نفسها، لا المدرب المختار الآن. */
const unfinishedNote = ({ coachId, moves }: GameRecord) =>
  `ضد ${COACHES[coachId].name}، ${moveCountText(moves.length)}`;

export function HomeScreen() {
  const { unfinished, rating } = useSavedData();
  const { coachId } = useAppState();
  const coach = COACHES[coachId];
  const modes = Object.values(MODES);
  const settle = settleText(rating.ratedGames);
  return (
    <main className="page home">
      <div className="home-top">
        <SmallButton onClick={() => navigate('/games')}>مبارياتي</SmallButton>
        <SettingsButton />
      </div>
      <header className="home-header">
        <div>
          <h1>نقاطك</h1>
          <div className="home-points">{pointsText(rating.points, rating.ratedGames)}</div>
        </div>
        {settle && <p>{settle}</p>}
      </header>
      <Skills />
      <TestRow />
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
          const game = unfinished[mode.id];
          return (
            <ChoiceButton
              key={mode.path}
              // الأول هو الأساسي
              primary={mode === modes[0]}
              title={game ? mode.resume : mode.name}
              note={game ? unfinishedNote(game) : mode.homeLine}
              onClick={() => navigate(mode.path)}
            />
          );
        })}
      </div>
    </main>
  );
}

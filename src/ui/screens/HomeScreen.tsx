import { pointsText, settleText } from '../../coach/rating';
import { MODES, SLOTS, type Slot } from '../../data/modes';
import { ChoiceButton, SmallButton } from '../components/Button';
import { SaveWarning } from '../components/SaveWarning';
import { Skills } from '../components/Skills';
import { SettingsButton } from '../components/TopBar';
import { useSavedData } from '../data';
import { navigate } from '../router';
import { unfinishedNote } from '../unfinishedNote';
import './home.css';

/**
 * زر الخانة. فيها مباراة ناقصة: «كمّل…» يفتحها مباشرة، واسم الخانة جنبه يفتح شاشتها.
 * ناقصتان في الخانة: آخر واحدة لعبتها، والاثنتان في شاشتها.
 */
function SlotButton({ slot, primary }: { slot: Slot; primary: boolean }) {
  const { unfinished } = useSavedData();
  const [game] = slot.modes
    .flatMap((mode) => unfinished[mode] ?? [])
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  if (!game) {
    return <ChoiceButton primary={primary} title={slot.name} note={slot.homeLine} onClick={() => navigate(slot.path)} />;
  }
  const mode = MODES[game.mode];
  return (
    <div className="home-slot">
      <ChoiceButton primary={primary} title={mode.resume} note={unfinishedNote(game)} onClick={() => navigate(mode.path)} />
      <button type="button" className="home-slot-open" onClick={() => navigate(slot.path)}>
        {slot.name}
      </button>
    </div>
  );
}

export function HomeScreen() {
  const { rating } = useSavedData();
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
      <SaveWarning />
      <div className="page-end home-slots">
        {Object.values(SLOTS).map((slot) => (
          <SlotButton key={slot.path} slot={slot} primary={slot === SLOTS.training} />
        ))}
      </div>
    </main>
  );
}

import { inDays, winsReadyText } from '../../../coach/wins/words';
import { nextWinDay } from '../../../coach/wins/schedule';
import { SmallButton } from '../../components/Button';
import { useSavedData } from '../../data';
import { useBacklog } from '../../drills';
import { navigate } from '../../router';
import { BacklogRow } from '../drills/BacklogRow';
import '../drills/drill-row.css';
import { winPath } from './puzzleNames';
import { useWins } from './useWin';

/** تبويب «كمّل الفوز»: مواقف كنت فيها فايزًا في مبارياتك وما فزت. لا شيء: السبب مكانه. */
export function WinsTab() {
  const { wins, ready, waiting, isReady, today } = useWins();
  const { practice } = useSavedData();
  const { progress } = useBacklog();
  const [first] = ready;
  if (progress || (isReady && !first && waiting.length > 0)) {
    return (
      <section className="drill-offer">
        <BacklogRow />
      </section>
    );
  }
  const reason = () => {
    if (!isReady) return 'أشوف مبارياتك…';
    const due = nextWinDay(wins, practice);
    if (due) return `أقربها يرجع لك ${inDays(today, due)}`;
    return wins.length > 0 ? 'كملت كل اللي عندك' : 'تطلع من مباراة كنت فايز فيها وما فزت';
  };
  return (
    <section className="drill-offer">
      <p>{first ? winsReadyText(ready.length) : reason()}</p>
      {first && (
        <SmallButton look="primary" onClick={() => navigate(winPath(first.gameId))}>
          كمّلها
        </SmallButton>
      )}
    </section>
  );
}

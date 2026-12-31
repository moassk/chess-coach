import { Soon } from '../../components/Soon';
import { CloseButton, TopBar } from '../../components/TopBar';
import { navigate } from '../../router';
import './win-play.css';

/** «كمّل الفوز» على الرقعة. تستبدلها جلسة claude/puzzles. */
export function WinPlayScreen() {
  return (
    <main className="page win-play">
      <TopBar title="كمّل الفوز" start={<CloseButton label="خروج" onClick={() => navigate('/puzzles?tab=wins')} />} />
      <Soon />
    </main>
  );
}

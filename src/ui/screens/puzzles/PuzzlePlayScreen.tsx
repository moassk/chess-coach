import { Soon } from '../../components/Soon';
import { CloseButton, TopBar } from '../../components/TopBar';
import { navigate } from '../../router';
import './puzzle-play.css';

/** لغز واحد على الرقعة. تستبدلها جلسة claude/puzzles. */
export function PuzzlePlayScreen() {
  return (
    <main className="page puzzle-play">
      <TopBar title="لغز" start={<CloseButton label="خروج" onClick={() => navigate('/puzzles?tab=graded')} />} />
      <Soon />
    </main>
  );
}

import { Soon } from '../../components/Soon';
import { CloseButton, TopBar } from '../../components/TopBar';
import { navigate } from '../../router';
import './opening-learn.css';

/** تعلّم خط واحد على الرقعة. تستبدلها جلسة claude/coach. */
export function OpeningLearnScreen() {
  return (
    <main className="page opening-learn">
      <TopBar title="خط الافتتاحية" start={<CloseButton label="خروج" onClick={() => navigate('/openings')} />} />
      <Soon />
    </main>
  );
}

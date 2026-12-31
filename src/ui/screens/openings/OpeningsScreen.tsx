import { Soon } from '../../components/Soon';
import { CloseButton, TopBar } from '../../components/TopBar';
import { navigate } from '../../router';
import './openings.css';

/** قائمة الافتتاحيات. تستبدلها جلسة claude/coach. */
export function OpeningsScreen() {
  return (
    <main className="page openings">
      <TopBar title="تعلّم الافتتاحيات" start={<CloseButton label="خروج" onClick={() => navigate('/train')} />} />
      <Soon />
    </main>
  );
}

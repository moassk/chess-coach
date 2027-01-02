import { SESSION_SIZE } from '../../../coach/drills/session';
import { SmallButton } from '../../components/Button';
import { useDrilling } from '../../drills';
import { navigate } from '../../router';
import '../drills/drill-row.css';
import { BankNotice } from './BankNotice';
import { usePuzzleBank } from './puzzleSession';

/** تبويب «متدرجة»: ألغاز على مستواك. فتحه هو الذي ينزّل البنك. */
export function GradedTab() {
  const bank = usePuzzleBank();
  const { setPuzzles } = useDrilling();
  if (bank.status !== 'ready') return <BankNotice hasFailed={bank.status === 'failed'} onRetry={bank.retry} />;
  return (
    <section className="drill-offer">
      <p>{SESSION_SIZE} ألغاز على مستواك</p>
      <SmallButton
        look="primary"
        onClick={() => {
          setPuzzles(null);
          navigate('/puzzles/play');
        }}
      >
        ابدأ
      </SmallButton>
    </section>
  );
}

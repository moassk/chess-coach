import { LOAD_FAILED, LOADING } from '../../../coach/puzzles/words';
import { SmallButton } from '../../components/Button';

/** التحميل أو فشله، ومعه الإعادة. */
export function BankNotice({ hasFailed, onRetry }: { hasFailed: boolean; onRetry: () => void }) {
  return (
    <section className="drill-offer" role="status">
      <p>{hasFailed ? LOAD_FAILED : LOADING}</p>
      {hasFailed && <SmallButton onClick={onRetry}>حاول مرة ثانية</SmallButton>}
    </section>
  );
}

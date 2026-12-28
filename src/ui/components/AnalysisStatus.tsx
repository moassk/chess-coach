import type { GameAnalysis } from '../analyses';
import { counter } from '../format';
import { SmallButton } from './Button';
import './analysis-status.css';

/** مكان التحليل إلى أن يكتمل: التقدم بالأرقام، أو الفشل وزر الإعادة. */
export function AnalysisStatus({ state, retry }: Pick<GameAnalysis, 'state' | 'retry'>) {
  if (state.status === 'failed') {
    return (
      <div className="analysis-status analysis-status--failed" role="alert">
        <div>
          <p className="analysis-status-title">ما قدرنا نحلّل المباراة</p>
          <p className="analysis-status-note">مباراتك ونتيجتها محفوظة.</p>
        </div>
        <SmallButton look="primary" onClick={retry}>
          حاول مرة ثانية
        </SmallButton>
      </div>
    );
  }
  // القراءة من المحفوظ لحظية، فلا نعرض أرقامًا قبل أن نعرفها
  if (state.status !== 'running') return <div className="analysis-status" aria-hidden="true" />;
  const { done, total } = state;
  return (
    <div className="analysis-status" role="status">
      <p className="analysis-status-title">المدرب يحلّل مباراتك</p>
      <p className="analysis-status-note">{counter(done, total)} موقف</p>
      <progress max={total} value={done} aria-label="تقدم التحليل" />
    </div>
  );
}

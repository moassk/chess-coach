import { PLACEMENT_QUESTION } from '../../data/positions';
import { Button } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { CloseButton, TopBar } from '../components/TopBar';
import { counter } from '../format';
import { navigate } from '../router';
import './placement.css';

export function PlacementScreen() {
  const { number, total, title, hint, fen, last } = PLACEMENT_QUESTION;
  return (
    <main className="page">
      <TopBar
        title="اختبار المستوى"
        start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
        end={<span className="placement-count">{counter(number, total)}</span>}
      />
      <div
        className="placement-progress"
        role="img"
        aria-label={`السؤال ${counter(number, total)}`}
      >
        {Array.from({ length: total }, (_, i) => (
          <div key={i} className={i < number ? 'is-done' : ''} />
        ))}
      </div>
      <div className="placement-question">
        <h2>{title}</h2>
        <p>{hint}</p>
      </div>
      <GameBoard fen={fen} last={last} />
      <p className="placement-note">ما نقول لك الصح والخطأ الحين. تشوف النتيجة بعد ما تخلص.</p>
      <div className="page-end placement-actions">
        <Button className="placement-skip" disabled>
          ما أدري، التالي
        </Button>
      </div>
    </main>
  );
}

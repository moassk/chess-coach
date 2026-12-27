import { COACH_LIST, type Coach } from '../../coach/coaches';
import { Avatar } from '../components/Avatar';
import { SmallButton } from '../components/Button';
import { StrengthSlider } from '../components/StrengthSlider';
import { CloseButton, TopBar } from '../components/TopBar';
import { goBack } from '../router';
import { useAppState } from '../state';
import './coaches.css';

function CoachCard({ coach }: { coach: Coach }) {
  const { coachId, chooseCoach } = useAppState();
  const chosen = coachId === coach.id;
  return (
    <section className={`coach-card ${chosen ? 'is-chosen' : ''}`}>
      <div className="coach-card-top">
        <Avatar coach={coach} size="large" />
        <div className="coach-card-name">
          <h2>{coach.name}</h2>
          <p>{coach.style}</p>
        </div>
        {chosen ? (
          <span className="coach-card-current">{coach.currentLabel}</span>
        ) : (
          <SmallButton look="primary" onClick={() => chooseCoach(coach.id)}>
            {coach.chooseLabel}
          </SmallButton>
        )}
      </div>
      <p className="coach-card-teaches">{coach.teaches}</p>
      <StrengthSlider coachId={coach.id} label="القوة" />
    </section>
  );
}

export function CoachesScreen() {
  return (
    <main className="page">
      <TopBar title="المدربين" start={<CloseButton label="رجوع" onClick={goBack} />} />
      <div className="coach-cards">
        {COACH_LIST.map((coach) => (
          <CoachCard key={coach.id} coach={coach} />
        ))}
        <p className="coach-cards-note">
          «تلقائي» يعني المدرب يقوى معك كل ما زادت نقاطك. حرّك الشريط إذا تبي أصعب أو أسهل.
        </p>
      </div>
    </main>
  );
}

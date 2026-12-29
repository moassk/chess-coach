import { useState, type FormEvent } from 'react';
import { LEAST_POINTS, STARTING_CHOICES } from '../../../coach/rating';
import { Button, ChoiceButton } from '../../components/Button';
import { CloseButton, TopBar } from '../../components/TopBar';
import { usePlacement } from '../../play/MatchProvider';
import { navigate } from '../../router';
import { PLACEMENT_TITLE } from './PlacementScreen';

/** أعلى تصنيف يُكتب. فوقه لا يوجد خصم هنا يختبره */
const MOST_POINTS = 2000;

/** قبل الاختبار: من أين نبدأ. الاختبار يعدّل الرقم بعدها. */
export function PlacementStart() {
  const { tests } = usePlacement();
  const [typing, setTyping] = useState(false);
  const [refused, setRefused] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const points = Number(new FormData(event.currentTarget).get('points'));
    if (Number.isInteger(points) && points >= LEAST_POINTS && points <= MOST_POINTS) {
      void tests.start(points);
    } else {
      setRefused(true);
    }
  };

  return (
    <main className="page placement-start">
      <TopBar
        title={PLACEMENT_TITLE}
        start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
      />
      <div className="placement-question">
        <h2>كم تلعب شطرنج؟</h2>
        <p>نبدأ من هنا. بعدها 8 مواقف ومباراة قصيرة، حوالي 10 دقائق.</p>
      </div>
      <div className="choices placement-choices">
        {STARTING_CHOICES.map(({ title, points }) => (
          <ChoiceButton
            key={title}
            title={title}
            note={`نبدأ من ${points}`}
            onClick={() => void tests.start(points)}
          />
        ))}
        {typing ? (
          <form className="placement-rating" onSubmit={submit} noValidate>
            <label htmlFor="placement-points">تصنيفك</label>
            <input
              id="placement-points"
              name="points"
              type="text"
              inputMode="numeric"
              maxLength={4}
              autoFocus
              aria-describedby="placement-points-note"
            />
            <Button type="submit" look="primary">
              ابدأ
            </Button>
            <p id="placement-points-note" className={refused ? 'is-refused' : ''} role="status">
              اكتب رقم من {LEAST_POINTS} إلى {MOST_POINTS}
            </p>
          </form>
        ) : (
          <ChoiceButton
            title="أعرف تصنيفي"
            note="تكتبه، ونبدأ منه"
            onClick={() => setTyping(true)}
          />
        )}
      </div>
    </main>
  );
}

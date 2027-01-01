import { dayOf } from '../../../coach/drills/schedule';
import { OPENINGS } from '../../../coach/openings/book';
import { progressOf, progressText } from '../../../coach/openings/progress';
import { SaveWarning } from '../../components/SaveWarning';
import { CloseButton, TopBar } from '../../components/TopBar';
import { useSavedData } from '../../data';
import { navigate } from '../../router';
import './openings.css';

/** الافتتاحيات الثلاث: حالة كل واحدة، وكم خط حان وقته. */
export function OpeningsScreen() {
  const { practice } = useSavedData();
  const today = dayOf(new Date());
  return (
    <main className="page openings">
      <TopBar title="تعلّم الافتتاحيات" start={<CloseButton label="خروج" onClick={() => navigate('/train')} />} />
      <ul className="openings-list">
        {OPENINGS.map((opening) => {
          const progress = progressOf(opening, practice, today);
          return (
            <li key={opening.id}>
              <button
                type="button"
                className={`opening ${progress.due > 0 ? 'opening--due' : ''}`}
                onClick={() => navigate(`/openings/learn?opening=${opening.id}`)}
              >
                <span className="opening-name">
                  {opening.name}
                  <small>{opening.side === 'w' ? 'بالأبيض' : 'بالأسود'}</small>
                </span>
                <span className="opening-idea">{opening.idea}</span>
                <span className="opening-state">{progressText(opening, progress)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <SaveWarning />
    </main>
  );
}

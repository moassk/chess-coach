import { SKILL_NAMES } from '../../../coach/placement/explain';
import { answerOf, SKILLS, type PlacementItem, type Skill } from '../../../coach/placement/item';
import { pointsText, settleText } from '../../../coach/rating';
import { MODES } from '../../../data/modes';
import { startingTest } from '../../../data/playerRating';
import type { PlacementRecord } from '../../../data/records';
import { Button } from '../../components/Button';
import { SaveWarning } from '../../components/SaveWarning';
import { CloseButton, TopBar } from '../../components/TopBar';
import { useSavedData } from '../../data';
import { counter } from '../../format';
import { navigate } from '../../router';
import { usePlacementBank } from './PlacementPosition';
import { PLACEMENT_TITLE } from './PlacementScreen';

/** كم حليت من مواقف كل مهارة. */
function solvedBySkill(record: PlacementRecord, bank: readonly PlacementItem[]) {
  const asked = record.items.flatMap((id, i) => {
    const item = bank.find((one) => one.id === id);
    return item ? [{ skill: item.skill, right: record.answers[i] === answerOf(item) }] : [];
  });
  return (skill: Skill) => {
    const own = asked.filter((one) => one.skill === skill);
    return { right: own.filter(({ right }) => right).length, total: own.length };
  };
}

/** ثلاثة مواقف لا تكفي للحكم، فنذكر ما حليته فقط. */
function SolvedNote({ right, total }: { right: number; total: number }) {
  return (
    <>
      حليت {counter(right, total)}
    </>
  );
}

/** نتيجة الاختبار: رقمك، وأنه تقدير أولي، والمهارات، ثم أول مصنفة. */
export function PlacementResultView({ record }: { record: PlacementRecord }) {
  const { games, placements, rating, unfinished } = useSavedData();
  const bank = usePlacementBank();
  const { result } = record;
  if (!result) return null;
  // أول اختبار يحدد رقم البداية. ما بعده يقارنك بنفسك
  const setsPoints = startingTest(games, placements)?.id === record.id;
  const previous = placements.filter((one) => one.result && one.startedAt < record.startedAt).at(-1);
  const solved = bank && solvedBySkill(record, bank);
  const isFirstRated = rating.ratedGames === 0 && !unfinished.rated;
  return (
    <main className="page placement-result">
      <TopBar
        title={PLACEMENT_TITLE}
        start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
      />
      <section className="placement-points">
        <h2>{setsPoints ? 'نقاطك' : 'مستواك في هذا الاختبار'}</h2>
        <div className="home-points">
          {setsPoints ? pointsText(rating.points, rating.ratedGames) : result.level}
        </div>
        {setsPoints ? (
          <>
            <p>{settleText(rating.ratedGames)}</p>
            <p className="placement-estimate">هذا تقدير أولي، والمصنفة هي اللي تضبطه.</p>
          </>
        ) : (
          <>
            {previous?.result && <p>الاختبار اللي قبله: {previous.result.level}</p>}
            <p className="placement-estimate">
              نقاطك {pointsText(rating.points, rating.ratedGames)} تبقى كما هي. الاختبار يقارنك بنفسك
              بس.
            </p>
          </>
        )}
      </section>
      <ul className="placement-skills">
        {SKILLS.map((skill) => (
          <li key={skill}>
            <span>{SKILL_NAMES[skill]}</span>
            <span>{solved && <SolvedNote {...solved(skill)} />}</span>
          </li>
        ))}
      </ul>
      <SaveWarning />
      <div className="page-end placement-result-actions">
        <Button look="primary" onClick={() => navigate(MODES.rated.path)}>
          {isFirstRated ? 'ابدأ أول مصنفة' : unfinished.rated ? MODES.rated.resume : 'العب مصنفة'}
        </Button>
        <Button onClick={() => navigate(`/test?result=${record.id}&review=1`)}>راجع المواقف</Button>
      </div>
    </main>
  );
}

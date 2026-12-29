import { RATED_GAMES_TO_SETTLE } from '../../coach/rating';
import { SmallButton } from '../components/Button';
import { useSavedData } from '../data';
import { counter } from '../format';
import { navigate } from '../router';

/** نص السطر وزره في الرئيسية. null: اختبرت، ولا حان وقت المقارنة. */
function useTestOffer(): { note: string; action: string } | null {
  const { games, placements } = useSavedData();
  const open = placements.findLast(({ result }) => !result);
  if (open) {
    const { answers, items } = open;
    const left = answers.length < items.length;
    const place = left ? `الموقف ${counter(answers.length + 1, items.length)}` : 'المباراة القصيرة';
    return { note: `اختبار المستوى واقف عند ${place}`, action: 'كمّله' };
  }
  const last = placements.findLast(({ result }) => result)?.result;
  if (!last) return { note: '10 دقائق، ويقرّب نقاطك من مستواك', action: 'اعرف مستواي' };
  const since = games.filter(
    ({ mode, outcome, startedAt }) => mode === 'rated' && outcome && startedAt > last.finishedAt,
  ).length;
  if (since < RATED_GAMES_TO_SETTLE) return null;
  return { note: `لعبت ${since} مصنفة بعد اختبارك. قارن نفسك`, action: 'اختبار جديد' };
}

/** الاختبار في الرئيسية: معروض، ولا يُجبر عليه أحد. */
export function TestRow() {
  const offer = useTestOffer();
  if (!offer) return null;
  return (
    <section className="home-test">
      <p>{offer.note}</p>
      <SmallButton onClick={() => navigate('/test')}>{offer.action}</SmallButton>
    </section>
  );
}

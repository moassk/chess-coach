import { useSavedData } from '../../data';
import { useQuery } from '../../router';
import { PlacementGame } from './PlacementGame';
import { PlacementPosition } from './PlacementPosition';
import { PlacementResultView } from './PlacementResultView';
import { PlacementReview } from './PlacementReview';
import { PlacementStart } from './PlacementStart';
import './placement.css';

export const PLACEMENT_TITLE = 'اختبار المستوى';

/**
 * «اعرف مستواي»: اختيار الرقم، ثم 8 مواقف، ثم 20 نقلة، ثم النتيجة ومراجعة المواقف.
 * المرحلة من السجل المحفوظ نفسه، فالخروج والتحديث يرجعان لنفس المكان.
 */
export function PlacementScreen() {
  const { placements } = useSavedData();
  const query = useQuery();
  const finished = placements.find(({ id, result }) => result && id === query.get('result'));
  if (finished) {
    return query.has('review') ? (
      <PlacementReview record={finished} />
    ) : (
      <PlacementResultView record={finished} />
    );
  }
  const open = placements.findLast(({ result }) => !result);
  if (!open) return <PlacementStart />;
  const { answers, items } = open;
  return answers.length < items.length ? (
    <PlacementPosition key={`${open.id}-${answers.length}`} record={open} />
  ) : (
    <PlacementGame key={open.id} record={open} />
  );
}

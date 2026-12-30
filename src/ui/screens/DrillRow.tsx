import { readyText } from '../../coach/drills/words';
import { daysBetween } from '../../coach/drills/schedule';
import { countText } from '../../coach/countText';
import { SmallButton } from '../components/Button';
import { useSavedData } from '../data';
import { useCloseSession, useDrillShelf } from '../drills';
import { navigate } from '../router';

const daysText = (count: number) =>
  count === 1 ? 'بكرة' : `بعد ${countText(count, { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' })}`;

/** ليش الزر معطّل، بنصه. */
function useWaiting(): string {
  const { games, drills, isReady, today } = useDrillShelf();
  const { drills: records } = useSavedData();
  if (!isReady) return 'أشوف مبارياتك…';
  if (games.length === 0) return 'تطلع من مبارياتك بعد ما تلعب';
  const dues = drills.flatMap(({ key }) => records.get(key)?.due ?? []).sort();
  if (dues[0]) return `أقربها يرجع لك ${daysText(daysBetween(today, dues[0]))}`;
  return drills.length > 0 ? 'أتقنت كل اللي عندك' : 'ما لقيت غلطة تصلح تمرين';
}

/** «درّبني على غلطاتي» في الرئيسية، مع عدد ما حان وقته. لا شيء: معطّل، والسبب جنبه. */
export function DrillRow() {
  const { ready } = useDrillShelf();
  const waiting = useWaiting();
  const close = useCloseSession();
  return (
    <section className="home-drills">
      <p>{ready.length > 0 ? readyText(ready.length) : waiting}</p>
      <SmallButton
        disabled={ready.length === 0}
        onClick={() => {
          close();
          navigate('/drills');
        }}
      >
        درّبني على غلطاتي
      </SmallButton>
    </section>
  );
}

import { readyText } from '../../../coach/drills/words';
import { daysBetween } from '../../../coach/drills/schedule';
import { countText } from '../../../coach/countText';
import { SmallButton } from '../../components/Button';
import { useSavedData } from '../../data';
import { useBacklog, useCloseSession, useDrillShelf } from '../../drills';
import { BacklogRow } from './BacklogRow';
import { navigate } from '../../router';
import { DRILLS_TITLE } from './DrillFrame';
import './drill-row.css';

const daysText = (count: number) =>
  count === 1 ? 'بكرة' : `بعد ${countText(count, { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' })}`;

/** ليش الزر معطّل، بنصه. */
function useReason(): string {
  const { games, waiting, drills, isReady, today } = useDrillShelf();
  const { drills: records } = useSavedData();
  if (!isReady) return 'أشوف مبارياتك…';
  if (games.length === 0 && waiting.length === 0) return 'تطلع من مبارياتك بعد ما تلعب';
  const dues = drills.flatMap(({ key }) => records.get(key)?.due ?? []).sort();
  if (dues[0]) return `أقربها يرجع لك ${daysText(daysBetween(today, dues[0]))}`;
  return drills.length > 0 ? 'أتقنت كل اللي عندك' : 'ما لقيت غلطة تصلح تمرين';
}

/** «درّبني على غلطاتي» في تبويب «غلطاتي»، مع عدد ما حان وقته. لا شيء: معطّل، والسبب جنبه. */
export function DrillRow() {
  const { ready, waiting, isReady } = useDrillShelf();
  const { progress } = useBacklog();
  const reason = useReason();
  const close = useCloseSession();
  // وهو يحلل يبقى التقدم، حتى لو جهز تمرين من أول مباراة
  if (progress || (isReady && ready.length === 0 && waiting.length > 0)) {
    return (
      <section className="drill-offer">
        <BacklogRow />
      </section>
    );
  }
  return (
    <section className="drill-offer">
      <p>{ready.length > 0 ? readyText(ready.length) : reason}</p>
      <SmallButton
        disabled={ready.length === 0}
        onClick={() => {
          close();
          navigate('/drills');
        }}
      >
        {DRILLS_TITLE}
      </SmallButton>
    </section>
  );
}

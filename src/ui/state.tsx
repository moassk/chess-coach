import type { CoachId } from '../coach/coaches';
import { autoStrength } from '../coach/strength';
import type { Settings } from '../data/records';
import { useLocalData, useSavedData } from './data';

/** اختيارات اللاعب. كل تغيير ينحفظ على الجهاز مباشرة. */
export function useAppState() {
  const data = useLocalData();
  const { choices, rating } = useSavedData();
  const { coachId, strengths, settings, coachQuiet } = choices;
  const auto = autoStrength(rating.points);

  return {
    coachId,
    chooseCoach: (id: CoachId) => data.changeChoices({ coachId: id }),
    strengthOf: (id: CoachId) => ({
      value: strengths[id] ?? auto,
      auto: strengths[id] === undefined,
    }),
    // الرجوع لرقم «تلقائي» يرجّع الوضع التلقائي
    setStrength: (id: CoachId, value: number) => {
      const { [id]: _old, ...others } = strengths;
      data.changeChoices({ strengths: value === auto ? others : { ...others, [id]: value } });
    },
    /** «المدرب ساكت» لمباراة التدريب الجديدة */
    coachQuiet,
    setCoachQuiet: (quiet: boolean) => data.changeChoices({ coachQuiet: quiet }),
    settings,
    changeSettings: (change: Partial<Settings>) =>
      data.changeChoices({ settings: { ...settings, ...change } }),
  };
}

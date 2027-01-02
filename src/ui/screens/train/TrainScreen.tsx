import { COACHES, TRAINING_COACH } from '../../../coach/coaches';
import { MODES, SLOTS } from '../../../data/modes';
import { ChoiceButton, SmallButton } from '../../components/Button';
import { CoachLine } from '../../components/CoachLine';
import { SaveWarning } from '../../components/SaveWarning';
import { StrengthSlider } from '../../components/StrengthSlider';
import { Switch } from '../../components/Switch';
import { CloseButton, TopBar } from '../../components/TopBar';
import { useSavedData } from '../../data';
import { navigate } from '../../router';
import { useAppState } from '../../state';
import { unfinishedNote } from '../../unfinishedNote';
import './train.css';

const QUIET = 'المدرب ساكت';

/**
 * خانة «تدريب»: مباراة مع المدرب، أو وهو ساكت (الوضع free). والافتتاحيات.
 * مباراة ناقصة من كل نوع: تظهران معًا مهما كان المفتاح.
 */
export function TrainScreen() {
  const { unfinished } = useSavedData();
  const { coachId, coachQuiet, setCoachQuiet, strengthOf } = useAppState();
  const coach = COACHES[coachId];
  const talker = COACHES[TRAINING_COACH];
  // الوضع الذي يختاره المفتاح أولًا
  const [mode, other] = coachQuiet ? [MODES.free, MODES.training] : [MODES.training, MODES.free];
  const [game, otherGame] = [unfinished[mode.id], unfinished[other.id]];
  return (
    <main className="page train">
      <TopBar title={SLOTS.training.name} start={<CloseButton label="خروج" onClick={() => navigate('/')} />} />
      <section className="train-coach">
        <CoachLine coach={coach} note={coach.homeLine}>
          <SmallButton look="outline" onClick={() => navigate('/coaches')}>
            غيّر
          </SmallButton>
        </CoachLine>
        <StrengthSlider coachId={coachId} label={coach.strengthLabel} />
      </section>
      <section className="train-quiet">
        <div>
          <h2>{QUIET}</h2>
          <p>بلا توقفات ولا أسئلة ولا تعليقات</p>
        </div>
        <Switch label={QUIET} on={coachQuiet} onChange={setCoachQuiet} />
      </section>
      {!coachQuiet && coachId !== TRAINING_COACH && (
        <p className="train-note" role="status">
          اللي يتكلم في التدريب {talker.name} وحده، وقوته {strengthOf(TRAINING_COACH).value}. إذا تبي تلعب ضد {coach.name}، فعّل
          «{QUIET}».
        </p>
      )}
      <SaveWarning />
      <div className="page-end train-actions">
        <ChoiceButton
          primary
          title={game ? mode.resume : 'مباراة تدريب'}
          note={game ? unfinishedNote(game) : mode.startLine}
          onClick={() => navigate(mode.path)}
        />
        {otherGame && (
          <ChoiceButton title={other.resume} note={unfinishedNote(otherGame)} onClick={() => navigate(other.path)} />
        )}
        <ChoiceButton title="تعلّم الافتتاحيات" note="أول نقلات المباراة" onClick={() => navigate('/openings')} />
      </div>
    </main>
  );
}

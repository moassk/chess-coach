import { COACHES } from '../../../coach/coaches';
import { autoStrength } from '../../../coach/strength';
import { MODES, SLOTS } from '../../../data/modes';
import { ChoiceButton } from '../../components/Button';
import { CoachLine } from '../../components/CoachLine';
import { SaveWarning } from '../../components/SaveWarning';
import { CloseButton, TopBar } from '../../components/TopBar';
import { useSavedData } from '../../data';
import { navigate } from '../../router';
import { useAppState } from '../../state';
import { unfinishedNote } from '../../unfinishedNote';
import { TestRow } from './TestRow';
import './rated.css';

const MODE = MODES.rated;

/** خانة «مصنّف»: من خصمك وكم قوته، وبدء المصنفة أو إكمالها، و«اعرف مستواي». */
export function RatedScreen() {
  const { unfinished, rating } = useSavedData();
  const { coachId } = useAppState();
  const game = unfinished.rated;
  // الناقصة بخصمها وقوته وقت بدأت
  const coach = COACHES[game?.coachId ?? coachId];
  const strength = game?.strength ?? autoStrength(rating.points);
  return (
    <main className="page rated">
      <TopBar title={SLOTS.rated.name} start={<CloseButton label="خروج" onClick={() => navigate('/')} />} />
      <section className="rated-opponent" aria-label="خصمك">
        <CoachLine coach={coach} note="خصمك، وهو ساكت">
          <span className="rated-strength">{strength}</span>
        </CoachLine>
        <p>قوته أقرب 100 لنقاطك. القوة اللي تختارها في التدريب ما تغيّرها.</p>
      </section>
      <TestRow />
      <SaveWarning />
      <div className="page-end rated-actions">
        <ChoiceButton
          primary
          title={game ? MODE.resume : 'ابدأ المصنفة'}
          note={game ? unfinishedNote(game) : MODE.startLine}
          onClick={() => navigate(MODE.path)}
        />
      </div>
    </main>
  );
}

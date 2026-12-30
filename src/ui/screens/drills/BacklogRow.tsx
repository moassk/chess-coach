import { ANALYSIS_STOPPED, analyzingText, waitingText } from '../../../coach/drills/words';
import { SmallButton } from '../../components/Button';
import { useBacklog, useDrillShelf } from '../../drills';

/** «عندك 3 مباريات ما تحللت» و«حلّلها»، ثم التقدم مكانها. يقف مع خروج الشاشة. */
export function BacklogRow() {
  const { waiting } = useDrillShelf();
  const { progress, start } = useBacklog();
  const isRunning = progress !== null && !progress.failed;
  const text = progress?.failed ? ANALYSIS_STOPPED : progress ? analyzingText(progress.at, progress.total) : waitingText(waiting.length);
  return (
    <>
      <p role="status">{text}</p>
      <SmallButton disabled={isRunning} onClick={start}>
        حلّلها
      </SmallButton>
    </>
  );
}

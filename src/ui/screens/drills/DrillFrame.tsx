import type { ReactNode } from 'react';
import { COACHES, type CoachId } from '../../../coach/coaches';
import { Avatar } from '../../components/Avatar';
import { CloseButton, TopBar } from '../../components/TopBar';
import { useCloseSession } from '../../drills';
import { navigate } from '../../router';
import '../play.css';
import '../training.css';
import './drills.css';

export const DRILLS_TITLE = 'درّبني على غلطاتي';
/** تبويب «غلطاتي»: منه تبدأ الجلسة، وإليه ترجع */
export const DRILLS_HOME = '/puzzles?tab=mistakes';

interface FrameProps {
  count?: string | undefined;
  coachId: CoachId;
  text: string;
  children: ReactNode;
  title?: string | undefined;
  /** زر الخروج. بدونه: يقفل جلسة «غلطاتي» ويرجع لتبويبها */
  onLeave?: (() => void) | undefined;
}

/** أعلى التمرين: العنوان والعدد، والمدرب وكلامه في مكان سطرين. الباقي للشاشة. */
export function DrillFrame({ count, coachId, text, children, title = DRILLS_TITLE, onLeave }: FrameProps) {
  const close = useCloseSession();
  const leave = () => {
    navigate(DRILLS_HOME);
    close();
  };
  const coach = COACHES[coachId];
  return (
    <main className="fit">
      <div className="fit-body play play--training drill">
        <TopBar
          title={title}
          start={<CloseButton label="خروج" onClick={onLeave ?? leave} />}
          end={count ? <span className="drill-count">{count}</span> : undefined}
        />
        <section className="coach-talk">
          <Avatar coach={coach} size="medium" />
          <div className="play-name">
            <span className="play-name-text">{coach.name}</span>
          </div>
          <div className="speech" aria-live="polite">
            <p className="speech-text">{text}</p>
          </div>
        </section>
        {children}
      </div>
    </main>
  );
}

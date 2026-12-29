import type { ReactNode } from 'react';
import { COACHES, type CoachId } from '../../../coach/coaches';
import { Avatar } from '../../components/Avatar';

interface TalkHeadProps {
  coachId: CoachId;
  title: ReactNode;
  /** الطرف الثاني من سطر العنوان: «90% ← 47%»، أو «1 من 3» */
  aside?: ReactNode;
  /** الكلام: نص، أو TalkText إذا كان له بقية */
  children: ReactNode;
}

/** المدرب وكلامه فوق الرقعة. مكان سطرين محجوز دائمًا، فالرقعة لا تتحرك. */
export function TalkHead({ coachId, title, aside, children }: TalkHeadProps) {
  return (
    <section className="verdict talk" aria-live="polite">
      <Avatar coach={COACHES[coachId]} size="small" />
      <div>
        <div className="talk-title">
          <h2>{title}</h2>
          {aside && <span className="talk-aside">{aside}</span>}
        </div>
        {children}
      </div>
    </section>
  );
}

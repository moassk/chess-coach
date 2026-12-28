import type { ReactNode } from 'react';
import { COACHES, type CoachId } from '../../../coach/coaches';
import { Avatar } from '../../components/Avatar';

interface TalkHeadProps {
  coachId: CoachId;
  title: ReactNode;
  /** «2 من 3» */
  count?: string | undefined;
  text: string;
}

/** المدرب وكلامه فوق الرقعة. مكان سطرين محجوز دائمًا، فالرقعة لا تتحرك. */
export function TalkHead({ coachId, title, count, text }: TalkHeadProps) {
  return (
    <section className="verdict talk" aria-live="polite">
      <Avatar coach={COACHES[coachId]} size="small" />
      <div>
        <div className="talk-title">
          <h2>{title}</h2>
          {count && <span className="talk-count">{count}</span>}
        </div>
        <p>{text}</p>
      </div>
    </section>
  );
}

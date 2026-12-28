import type { ReactNode } from 'react';
import { COACHES, type CoachId } from '../../../coach/coaches';
import { Avatar } from '../../components/Avatar';

interface TalkHeadProps {
  coachId: CoachId;
  title: ReactNode;
  /** «2 من 3» */
  count?: string | undefined;
  /** الضغط على العدّاد يرجع جملة. بدونه هذي أول جملة */
  onBack?: (() => void) | undefined;
  text: string;
}

/** المدرب وكلامه فوق الرقعة. مكان سطرين محجوز دائمًا، فالرقعة لا تتحرك. */
export function TalkHead({ coachId, title, count, onBack, text }: TalkHeadProps) {
  return (
    <section className="verdict talk" aria-live="polite">
      <Avatar coach={COACHES[coachId]} size="small" />
      <div>
        <div className="talk-title">
          <h2>{title}</h2>
          {count && !onBack && <span className="talk-count">{count}</span>}
          {count && onBack && (
            <button
              type="button"
              className="talk-count"
              aria-label={`${count}، ارجع للجملة السابقة`}
              onClick={onBack}
            >
              <span>{count}</span>
            </button>
          )}
        </div>
        <p>{text}</p>
      </div>
    </section>
  );
}

import type { Coach } from '../../coach/coaches';
import './avatar.css';

/** حرف المدرب داخل دائرة. */
export function Avatar({ coach, size }: { coach: Coach; size: 'small' | 'medium' | 'large' }) {
  return (
    <div className={`avatar avatar--${size}`} aria-hidden="true">
      {coach.letter}
    </div>
  );
}

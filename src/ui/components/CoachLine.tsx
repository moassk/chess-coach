import type { ReactNode } from 'react';
import type { Coach } from '../../coach/coaches';
import { Avatar } from './Avatar';
import './coach-line.css';

/** المدرب في سطر: حرفه واسمه وجملة عنه، وزر على اليسار. */
export function CoachLine({ coach, note, children }: { coach: Coach; note: string; children?: ReactNode }) {
  return (
    <div className="coach-line">
      <Avatar coach={coach} size="medium" />
      <div className="coach-line-text">
        <div className="coach-line-name">{coach.name}</div>
        <div className="coach-line-note">{note}</div>
      </div>
      {children}
    </div>
  );
}

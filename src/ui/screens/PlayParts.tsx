import type { ReactNode } from 'react';
import type { Coach } from '../../coach/coaches';
import { pointsText } from '../../coach/rating';
import { useSavedData } from '../data';

/** اسم المدرب وقوته، في التدريب والتدريب الهادي والمصنفة. */
export function CoachName({ coach, strength }: { coach: Coach; strength: number }) {
  return (
    <div className="play-name">
      <span className="play-name-text">{coach.name}</span>
      <span className="play-name-points">{strength}</span>
    </div>
  );
}

interface PlayerRowProps {
  note?: string | undefined;
  /** السابقة والتالية و«أسهم» */
  tools?: ReactNode;
}

/** سطر «أنت» تحت الرقعة: دورك أو تلميح، وأزرار الرقعة على يساره. */
export function PlayerRow({ note, tools }: PlayerRowProps) {
  const { rating } = useSavedData();
  return (
    <div className="player-row">
      <div className="play-name">
        <span className="play-name-text">أنت</span>
        <span className="play-name-points">{pointsText(rating.points, rating.ratedGames)}</span>
      </div>
      {note && <span className="player-row-note">{note}</span>}
      {tools}
    </div>
  );
}

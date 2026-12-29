import type { Coach } from '../../coach/coaches';
import { pointsText } from '../../coach/rating';
import { useSavedData } from '../data';

/** اسم المدرب وقوته، في التدريب واللعب الحر والمصنفة. */
export function CoachName({ coach, strength }: { coach: Coach; strength: number }) {
  return (
    <div className="play-name">
      <span className="play-name-text">{coach.name}</span>
      <span className="play-name-points">{strength}</span>
    </div>
  );
}

/** سطر «أنت» تحت الرقعة، وعلى يساره دورك أو تلميح. */
export function PlayerRow({ note }: { note?: string | undefined }) {
  const { rating } = useSavedData();
  return (
    <div className="player-row">
      <div className="play-name">
        <span className="play-name-text">أنت</span>
        <span className="play-name-points">{pointsText(rating.points, rating.ratedGames)}</span>
      </div>
      {note && <span className="player-row-note">{note}</span>}
    </div>
  );
}

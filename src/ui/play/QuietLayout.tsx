import type { ReactNode } from 'react';
import type { Coach } from '../../coach/coaches';
import { Avatar } from '../components/Avatar';
import { MovesTable } from '../components/MovesTable';
import { RecentMoves } from '../components/RecentMoves';
import { TopBar } from '../components/TopBar';
import { CoachName, PlayerRow } from '../screens/PlayParts';
import '../screens/play.css';

interface QuietLayoutProps {
  title: string;
  /** زر الخروج */
  start: ReactNode;
  /** زر الاستسلام */
  end?: ReactNode;
  coach: Coach;
  strength: number;
  opponentNote?: string | undefined;
  board: ReactNode;
  playerNote?: string | undefined;
  moves: readonly string[];
  /** المكان تحت الرقعة */
  slot: ReactNode;
}

/** شكل اللعب الحر والمصنفة: المدرب ساكت. */
export function QuietLayout(props: QuietLayoutProps) {
  const { title, start, end, coach, strength, opponentNote, board, playerNote, moves } = props;
  return (
    <main className="fit">
      <div className="fit-body play play--quiet">
        <TopBar title={title} start={start} end={end} />
        <section className="opponent">
          <Avatar coach={coach} size="small" />
          <CoachName coach={coach} strength={strength} />
          {opponentNote && <span className="opponent-note">{opponentNote}</span>}
        </section>
        {board}
        <PlayerRow note={playerNote} />
        <RecentMoves moves={moves} />
        <MovesTable moves={moves} />
        {props.slot}
      </div>
    </main>
  );
}

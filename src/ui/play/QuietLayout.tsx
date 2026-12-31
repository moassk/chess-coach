import type { ReactNode } from 'react';
import type { Coach } from '../../coach/coaches';
import { Avatar } from '../components/Avatar';
import type { Color } from '../../engine/game';
import { moveNames, MovesTable } from '../components/MovesTable';
import { RecentMoves } from '../components/RecentMoves';
import { TopBar } from '../components/TopBar';
import { CoachName, PlayerRow } from '../screens/PlayParts';
import '../screens/play.css';
import { PlayNotice, PlayTools, type Table } from './PlayTools';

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
  playerColor: Color;
  /** الرسم والتفرج */
  table: Table;
  /** المكان تحت الرقعة */
  slot: ReactNode;
}

/** شكل التدريب الهادي والمصنفة: المدرب ساكت. */
export function QuietLayout(props: QuietLayoutProps) {
  const { title, start, end, coach, strength, opponentNote, board, playerNote, moves, playerColor, table } = props;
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
        <PlayerRow note={playerNote} tools={<PlayTools {...table} />} />
        {table.browse.shown || table.drawing.isOn ? (
          <PlayNotice {...table} opponent={coach.name} />
        ) : (
          <RecentMoves moves={moves} />
        )}
        <MovesTable
          moves={moves}
          {...moveNames(playerColor, coach.name)}
          shown={table.browse.shown?.ply ?? null}
          onPick={table.browse.goTo}
        />
        {props.slot}
      </div>
    </main>
  );
}

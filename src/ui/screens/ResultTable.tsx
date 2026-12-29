import type { ReactNode } from 'react';
import type { Coach } from '../../coach/coaches';
import { LABEL_ORDER, MOVE_LABELS } from '../../coach/moves';
import { PHASE_ORDER, PHASES, weakestPhase, type SideSummary } from '../../coach/summary';
import { MoveBadge } from '../components/MoveBadge';
import { percent } from '../format';

interface RowProps {
  title: string;
  mine: ReactNode;
  badge?: ReactNode;
  theirs: ReactNode;
  className?: string;
  /** سطر أصغر تحت الصف كله */
  note?: string;
}

function Row({ title, mine, badge, theirs, className = '', note }: RowProps) {
  return (
    <div role="row" className={`result-row ${className}`}>
      <span role="rowheader">{title}</span>
      <span role="cell">{mine}</span>
      <span className="result-badge">{badge}</span>
      <span role="cell">{theirs}</span>
      {note && <span className="result-note">{note}</span>}
    </div>
  );
}

interface PlayerCellProps {
  letter: string;
  name: string;
  me?: boolean;
  strength?: number | undefined;
}

function PlayerCell({ letter, name, me = false, strength }: PlayerCellProps) {
  return (
    <span className="result-player">
      <span className={`result-letter ${me ? 'result-letter--me' : ''}`} aria-hidden="true">
        {letter}
      </span>
      <span>
        {name}
        {strength && <span className="result-strength"> {strength}</span>}
      </span>
    </span>
  );
}

interface ResultTableProps {
  mine: SideSummary;
  theirs: SideSummary;
  opponent: Coach;
  strength?: number | undefined;
}

/** مقارنة نقلاتك ونقلات خصمك. كل الأرقام من summarizeSide. */
export function ResultTable({ mine, theirs, opponent, strength }: ResultTableProps) {
  const weakest = weakestPhase(mine);
  return (
    <div role="table" aria-label={`مقارنة نقلاتك ونقلات ${opponent.name}`} className="result-table">
      <Row
        title="اللاعبين"
        mine={<PlayerCell me letter="أ" name="أنت" />}
        theirs={<PlayerCell letter={opponent.letter} name={opponent.name} strength={strength} />}
      />
      <Row
        className="result-row--accuracy"
        title="الدقة"
        mine={<strong dir="ltr">{percent(mine.accuracy)}</strong>}
        theirs={<strong dir="ltr">{percent(theirs.accuracy)}</strong>}
      />
      <Row
        className="result-row--performance"
        title="مستوى الأداء"
        mine={<strong dir="ltr">{mine.performance ?? '-'}</strong>}
        theirs={<strong dir="ltr">{theirs.performance ?? '-'}</strong>}
        note="تقدير من مباراة وحدة، وما يغيّر نقاطك"
      />
      <div className="result-group" role="rowgroup">
        {LABEL_ORDER.map((label) => (
          <Row
            key={label}
            className="result-row--count"
            title={MOVE_LABELS[label]}
            mine={<strong className={`label-text--${label}`}>{mine.counts[label]}</strong>}
            badge={<MoveBadge label={label} size="table" />}
            theirs={<strong className={`label-text--${label}`}>{theirs.counts[label]}</strong>}
          />
        ))}
      </div>
      <div className="result-group" role="rowgroup">
        {PHASE_ORDER.map((phase) => (
          <Row
            key={phase}
            className={`result-row--phase ${phase === weakest ? 'is-weakest' : ''}`}
            title={PHASES[phase].name}
            mine={<strong dir="ltr">{percent(mine.phases[phase])}</strong>}
            theirs={<strong dir="ltr">{percent(theirs.phases[phase])}</strong>}
          />
        ))}
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import type { Coach } from '../../coach/coaches';
import { LABEL_ORDER, MOVE_LABELS, type AnalyzedMove } from '../../coach/moves';
import { PHASE_ORDER, PHASES, summarizeSide, weakestPhase } from '../../coach/summary';
import { MoveBadge } from '../components/MoveBadge';
import { percent } from '../format';

interface RowProps {
  title: string;
  mine: ReactNode;
  badge?: ReactNode;
  theirs: ReactNode;
  className?: string;
}

function Row({ title, mine, badge, theirs, className = '' }: RowProps) {
  return (
    <div role="row" className={`result-row ${className}`}>
      <span role="rowheader">{title}</span>
      <span role="cell">{mine}</span>
      <span className="result-badge">{badge}</span>
      <span role="cell">{theirs}</span>
    </div>
  );
}

function PlayerCell({ letter, name, me = false }: { letter: string; name: string; me?: boolean }) {
  return (
    <span className="result-player">
      <span className={`result-letter ${me ? 'result-letter--me' : ''}`} aria-hidden="true">
        {letter}
      </span>
      {name}
    </span>
  );
}

/** مقارنة نقلاتك ونقلات خصمك. كل الأرقام من summarizeSide. */
export function ResultTable({ moves, opponent }: { moves: AnalyzedMove[]; opponent: Coach }) {
  const mine = summarizeSide(moves, 'w');
  const theirs = summarizeSide(moves, 'b');
  const weakest = weakestPhase(mine);
  return (
    <div role="table" aria-label={`مقارنة نقلاتك ونقلات ${opponent.name}`} className="result-table">
      <Row
        title="اللاعبين"
        mine={<PlayerCell me letter="أ" name="أنت" />}
        theirs={<PlayerCell letter={opponent.letter} name={opponent.name} />}
      />
      <Row
        className="result-row--accuracy"
        title="الدقة"
        mine={<strong dir="ltr">{percent(mine.accuracy)}</strong>}
        theirs={<strong dir="ltr">{percent(theirs.accuracy)}</strong>}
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

import { useEffect, useRef } from 'react';
import { MOVE_LABELS, type AnalyzedMove } from '../../coach/moves';
import { MoveBadge } from '../components/MoveBadge';

interface MomentStripProps {
  moves: readonly AnalyzedMove[];
  current: AnalyzedMove;
  onSelect: (n: number) => void;
}

/** أزرار النقلات. إذا كانت أكثر من 5 يتمرر الشريط أفقيًا ويلحق النقلة الحالية. */
export function MomentStrip({ moves, current, onSelect }: MomentStripProps) {
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = strip.current;
    const chip = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box || !chip) return;
    box.scrollLeft = chip.offsetLeft - (box.clientWidth - chip.offsetWidth) / 2;
  }, [current, moves]);

  return (
    <div className="moments" ref={strip}>
      {moves.map((move) => (
        <button
          key={move.n}
          type="button"
          className="moment"
          aria-label={`نقلة ${move.n}: ${MOVE_LABELS[move.label]}`}
          aria-current={move === current ? 'true' : undefined}
          onClick={() => onSelect(move.n)}
        >
          <MoveBadge label={move.label} size="chip" />
          <span>{move.n}</span>
        </button>
      ))}
    </div>
  );
}

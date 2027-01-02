import { useEffect, useRef } from 'react';
import { MOVE_LABELS } from '../../../coach/moves';
import type { TalkGame } from '../../../coach/talk/game';
import { moveAt } from '../../../coach/talk/moveTalk';
import { MoveBadge } from '../../components/MoveBadge';
import type { Stop } from './useTalk';

interface TalkStripProps {
  game: TalkGame;
  stops: readonly Stop[];
  current: Stop;
  /** نقلة الخصم التي بعدها خطتك */
  planAt: number | null;
  onSelect: (stop: Stop) => void;
}

/** أزرار المراجعة بترتيبها: البداية، والنقلات، والختام. يتمرر أفقيًا ويلحق الحالي. */
export function TalkStrip({ game, stops, current, planAt, onSelect }: TalkStripProps) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = strip.current;
    const chip = box?.querySelector<HTMLElement>('[aria-current]');
    if (box && chip) box.scrollLeft = chip.offsetLeft - (box.clientWidth - chip.offsetWidth) / 2;
  }, [current, stops.length]);
  // في «أهم اللحظات» كلها نقلاتك، فالرقم يكفي
  const both = new Set(stops.map((stop) => typeof stop === 'number' && stop !== planAt && moveAt(game, stop).side)).size > 2;

  return (
    <div className="moments" ref={strip}>
      {stops.map((stop) => {
        const isCurrent = stop === current ? 'true' : undefined;
        if (typeof stop !== 'number' || stop === planAt) {
          return (
            <button
              key={stop}
              type="button"
              className="moment"
              aria-current={isCurrent}
              onClick={() => onSelect(stop)}
            >
              {stop === 'start' ? 'البداية' : stop === 'end' ? 'الختام' : 'الخطة'}
            </button>
          );
        }
        const { n, side, label } = moveAt(game, stop);
        const who = side === game.player ? 'نقلتك' : 'نقلة خصمك';
        return (
          <button
            key={stop}
            type="button"
            className="moment"
            aria-label={`${who} ${n}: ${MOVE_LABELS[label]}`}
            aria-current={isCurrent}
            onClick={() => onSelect(stop)}
          >
            <MoveBadge label={label} size="chip" />
            <span dir="ltr">{both && side === 'b' ? `${n}…` : n}</span>
          </button>
        );
      })}
    </div>
  );
}

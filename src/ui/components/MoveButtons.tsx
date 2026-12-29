import { FirstIcon, LastIcon, NextIcon, PreviousIcon } from './icons';
import './move-buttons.css';

export interface Moves {
  first: (() => void) | null;
  previous: (() => void) | null;
  next: (() => void) | null;
  last: (() => void) | null;
}

/**
 * أزرار التنقل بين النقلات، بترتيبها من اليمين. أول المباراة وآخرها على الكمبيوتر فقط.
 * null: لا شيء في هذا الاتجاه.
 */
export function MoveButtons({ first, previous, next, last }: Moves) {
  const all = [
    ['أول المباراة', first, <FirstIcon key="first" />, 'square-button--end'],
    ['النقلة السابقة', previous, <PreviousIcon key="previous" />, ''],
    ['النقلة التالية', next, <NextIcon key="next" />, ''],
    ['آخر المباراة', last, <LastIcon key="last" />, 'square-button--end'],
  ] as const;
  return (
    <div className="move-buttons">
      {all.map(([label, go, icon, kind]) => (
        <button
          key={label}
          type="button"
          className={`square-button ${kind}`}
          aria-label={label}
          disabled={!go}
          onClick={() => go?.()}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}

import type { KeyboardEvent, MouseEvent } from 'react';
import type { MoveLabel } from '../../../coach/moves';

interface ChanceChartProps {
  /** فرصتك في كل موقف، من البداية إلى آخر نقلة */
  chances: readonly number[];
  /** أخطاؤك: الموقف بعد النقلة، ولونها */
  dots: readonly { at: number; label: MoveLabel }[];
  /** الموقف المعروض */
  at: number;
  onPick: (at: number) => void;
}

/** أقرب نقطة خطأ إلى الإصبع تُختار إذا كانت أقرب من هذا، بالبكسل. */
const DOT_REACH = 14;

/**
 * فرصتك على طول المباراة، أولها يمين مثل شريط اللحظات وأزرار التنقل. فوق النص أنت أفضل.
 * الخط SVG يتمدد مع العرض، والنقاط عناصر فوقه حتى تبقى دوائر.
 */
export function ChanceChart({ chances, dots, at, onPick }: ChanceChartProps) {
  const last = Math.max(1, chances.length - 1);
  const left = (position: number) => 100 - (position / last) * 100;
  const line = chances.map((chance, i) => `${left(i)},${100 - chance}`).join(' ');
  const now = Math.round(chances[at] ?? 50);

  const pick = (event: MouseEvent<HTMLElement>) => {
    const { x, width } = event.currentTarget.getBoundingClientRect();
    const touched = Math.min(1, Math.max(0, (x + width - event.clientX) / width)) * last;
    const [nearest] = [...dots].sort((a, b) => Math.abs(a.at - touched) - Math.abs(b.at - touched));
    const reach = (DOT_REACH / width) * last;
    onPick(nearest && Math.abs(nearest.at - touched) <= reach ? nearest.at : Math.round(touched));
  };
  const step = (event: KeyboardEvent) => {
    const move = { ArrowRight: -1, ArrowDown: -1, ArrowLeft: 1, ArrowUp: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    onPick(Math.min(last, Math.max(0, at + move)));
  };

  return (
    <div
      className="chart"
      dir="ltr"
      role="slider"
      tabIndex={0}
      aria-label="فرصتك على طول المباراة"
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={at}
      aria-valuetext={`فرصتك ${now}%`}
      onClick={pick}
      onKeyDown={step}
    >
      <div className="chart-area">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polygon className="chart-fill" points={`100,100 ${line} 0,100`} />
          <line className="chart-half" x1="0" x2="100" y1="50" y2="50" />
          <polyline className="chart-line" points={line} />
        </svg>
        <i className="chart-now" style={{ left: `${left(at)}%` }} />
        {dots.map((dot) => (
          <i
            key={dot.at}
            className={`chart-dot badge--${dot.label}`}
            style={{ left: `${left(dot.at)}%`, top: `${100 - (chances[dot.at] ?? 50)}%` }}
          />
        ))}
      </div>
    </div>
  );
}

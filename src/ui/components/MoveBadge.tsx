import type { ReactNode } from 'react';
import type { MoveLabel } from '../../coach/moves';
import { CheckIcon, StarIcon } from './icons';
import './badge.css';

const SYMBOLS: Record<MoveLabel, ReactNode> = {
  great: '!!',
  best: <StarIcon />,
  good: <CheckIcon />,
  weak: '?!',
  mistake: '?',
  miss: '×',
  blunder: '??',
};

/** دائرة التصنيف. المقاسات: صف الكمبيوتر، زر اللحظة، جدول النهاية، عنوان التحليل، زاوية المربع. */
export type BadgeSize = 'row' | 'chip' | 'table' | 'title' | 'board';

export function MoveBadge({ label, size }: { label: MoveLabel; size: BadgeSize }) {
  return (
    <span className={`badge badge--${size} badge--${label}`} dir="ltr" aria-hidden="true">
      {SYMBOLS[label]}
    </span>
  );
}

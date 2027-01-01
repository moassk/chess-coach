import type { Color } from '../../engine/game';
import type { CoachId } from '../coaches';
import type { Puzzle } from './puzzle';
import { whyWorks } from './why';

const COLOR = { w: 'بالأبيض', b: 'بالأسود' } as const;
export const askPuzzle = (turn: Color): string => `دورك ${COLOR[turn]}. العب أقوى نقلة.`;
/** نقلة صح والحل لم يكتمل: الخصم يرد ثم الدور لك. */
export const KEEP_GOING = 'صح. كمّل.';

/** أقصر من صيغ المراجعة: السبب بعدها جملة كاملة، والاثنتان في سطرين. */
const SOLVED: Record<CoachId, string> = { 'abu-saleh': 'صح عليك.', noura: 'قوية!' };
/** بعد الحل: صح، ولماذا نجح. */
export const solvedText = (puzzle: Puzzle, coachId: CoachId): string => `${SOLVED[coachId]} ${whyWorks(puzzle)}`;

export const LOADING = 'أحمّل الألغاز…';
export const LOAD_FAILED = 'ما قدرت أحمّل الألغاز';

export const levelText = (level: number): string => `مستواك في الألغاز ${Math.round(level)}`;

/** آخر الجلسة: كم صح من أول مرة، والمستوى. */
export function puzzleSummary(clean: number, total: number, level: number): string {
  const rest = clean === total ? '' : clean === 0 ? '، وترجع لك بكرة' : '، والباقي يرجع لك بكرة';
  return `صح من أول مرة: ${clean} من ${total}${rest}. ${levelText(level)}.`;
}

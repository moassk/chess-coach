import type { PositionLines } from '../../engine/stockfish/lines';
import { abuSalehSays } from '../abuSaleh';
import { positionKey } from '../drills/mistakes';
import { findMistake } from '../explain';
import { describeMove } from '../moves';
import { yours } from '../pieceText';
import type { Opening, OpeningLine } from './book';
import checked from './checked.json' with { type: 'json' };
import { movesOf, type BookMove } from './lines';

/** ما قاله المحرك الكامل عن موقف في الخط. */
interface Checked {
  /** نقلات أقل من 5% عن الأفضل */
  good: readonly string[];
  /** منها ما يكلّف بيدقًا أو أكثر في خط المحرك */
  costs: readonly string[];
  best: PositionLines;
}
const CHECKED = checked as unknown as Readonly<Record<string, Checked>>;
export const checkedAt = (fen: string): Checked | null => CHECKED[positionKey(fen)] ?? null;

/** book نقلة الخط. fine خارجه وزينة. costly مثلها عند المحرك لكنها تكلّف بيدقًا. الاثنتان لا تُحسبان غلطًا. wrong أضعف. */
export type Verdict = 'book' | 'fine' | 'costly' | 'wrong';

export function judgeBookMove({ fen, uci: book }: BookMove, uci: string): Verdict {
  if (uci === book) return 'book';
  const known = checkedAt(fen);
  if (known?.costs.includes(uci)) return 'costly';
  return known?.good.includes(uci) ? 'fine' : 'wrong';
}

/** لماذا هي أضعف: السبب المثبت، وإلا أقوى رد. after تحليل الموقف بعدها، وفاضي إذا لم يجب المحرك. */
export function whyWeaker(fen: string, uci: string, after: PositionLines): string {
  const before = checkedAt(fen)?.best ?? [];
  const found = before.length > 0 && after.length > 0 ? findMistake({ fenBefore: fen, uci, before, after }) : null;
  if (!found) return LESSON_WORDS.weaker;
  if (found.kind !== 'reply') return abuSalehSays(found);
  const { san, capture, check } = found;
  const took = capture ? `، وآخذ ${yours(capture.lost)}` : check ? '، كش' : '';
  return `بعدها ${describeMove(san)}${took}، ويصير موقفك أضعف.`;
}

export const LESSON_WORDS = {
  weaker: 'هذي أضعف من نقلة الخط.',
  fine: 'زينة، بس نتعلم الحين خط ثاني.',
  costly: 'تنلعب، بس يروح فيها بيدق. نتعلم الحين خط ثاني.',
  recall: ({ side }: Opening) => (side === 'w' ? 'من ذاكرتك هالمرة. ابدأ أنت.' : 'من ذاكرتك هالمرة. أنا أبدأ.'),
  yourTurn: 'دورك. وش نقلة الخط؟',
  /** المحرك يحسب ما بعد نقلتك */
  thinking: 'لحظة، أشوف نقلتك.',
  done: (clean: boolean, back: string) => `${clean ? 'زين عليك، الخط كله صح.' : 'خلصنا الخط.'} ${back}`,
  title: ({ name }: Opening) => `تعلّم: ${name}`,
};

/** نقلات الخط كلها بترتيبها، بصيغة المحرك: منها تكمل المباراة. */
export const lineMoves = (opening: Opening, line: OpeningLine): string[] => movesOf(line, opening.side).map(({ uci }) => uci);

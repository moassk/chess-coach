import type { PieceCode } from '../../engine/fen';
import { otherColor, type Color, type Outcome } from '../../engine/game';
import { Scene } from '../../engine/scene';
import { countText } from '../countText';
import { daysBetween, type Day } from '../drills/schedule';
import { outcomeText } from '../outcome';

const NAMES: Record<Exclude<PieceCode, 'k'>, { one: string; two: string; few: string; many: string; feminine?: true }> = {
  q: { one: 'وزير', two: 'وزيرين', few: 'وزراء', many: 'وزير' },
  r: { one: 'قلعة', two: 'قلعتين', few: 'قلاع', many: 'قلعة' },
  b: { one: 'فيل', two: 'فيلين', few: 'أفيال', many: 'فيل' },
  n: { one: 'حصان', two: 'حصانين', few: 'أحصنة', many: 'حصان' },
  p: { one: 'بيدق', two: 'بيدقين', few: 'بيادق', many: 'بيدق' },
};
const ORDER = ['q', 'r', 'b', 'n', 'p'] as const;

const countOf = (scene: Scene, color: Color, kind: PieceCode) =>
  scene.pieces(color).filter((piece) => piece.kind === kind).length;

const listed = (counts: readonly [kind: (typeof ORDER)[number], count: number][]) =>
  counts.map(([kind, count]) => countText(count, NAMES[kind])).join(' و');

/** كم أنت متقدم وبماذا، من عدد القطع على الرقعة: «عندك قلعة زيادة.» و«عندك وزير وبيدقين مقابل فيل.» */
export function advantageText(fen: string, player: Color): string {
  const scene = new Scene(fen);
  const difference = ORDER.map((kind) => [kind, countOf(scene, player, kind) - countOf(scene, otherColor(player), kind)] as const);
  const more = difference.flatMap(([kind, count]): [(typeof ORDER)[number], number][] => (count > 0 ? [[kind, count]] : []));
  const less = difference.flatMap(([kind, count]): [(typeof ORDER)[number], number][] => (count < 0 ? [[kind, -count]] : []));
  if (scene.balance(player) <= 0) return 'موقفك أقوى بكثير، مع إنك مو متقدم بالقطع.';
  return less.length > 0 ? `عندك ${listed(more)} مقابل ${listed(less)}.` : `عندك ${listed(more)} زيادة.`;
}

/** قطع خصمك غير الملك والبيادق. */
const armyOf = (scene: Scene, color: Color) =>
  scene.pieces(color).filter(({ kind }) => kind !== 'k' && kind !== 'p').length;

/**
 * نصيحة تناسب الموقف: التبديل إذا كنت متقدمًا وعند خصمك ما يُبدّل، والجمود إذا قلّت قطعه.
 */
export function adviceText(fen: string, player: Color): string {
  const scene = new Scene(fen);
  const army = armyOf(scene, otherColor(player));
  const trade = scene.balance(player) > 0 && army > 0;
  const stalemate = army <= 2;
  if (trade && stalemate) return 'بدّل القطع، وانتبه من الجمود.';
  if (trade) return 'بدّل القطع، وانتبه لكل كش عليك.';
  return stalemate ? 'انتبه من الجمود.' : 'انتبه لكل كش عليك.';
}

export const introText = (fen: string, player: Color): string => `${advantageText(fen, player)} ${adviceText(fen, player)}`;

export const PLAY_ON = 'كمّلها إلى كش المات.';
export const LOST_TITLE = 'ضاع الفوز هنا';
export const WON_TITLE = 'كملتها';

/** انتهت بلا فوز ولا سبب مثبت: كيف انتهت. */
export const endedText = (outcome: Outcome, player: Color): string => `${outcomeText(outcome, player)}.`;

const retries = { one: 'إعادة وحدة', two: 'إعادتين', few: 'إعادات', many: 'إعادة' };
export const retriesText = (left: number): string => `باقي لك ${countText(left, retries)}`;

const days = { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' };
export const inDays = (from: Day, to: Day): string => {
  const count = daysBetween(from, to);
  return count <= 1 ? 'بكرة' : `بعد ${countText(count, days)}`;
};

/** بعد الفوز: متى يرجع. */
export const wonNote = (today: Day, due: Day | null): string => (due ? `يرجع لك ${inDays(today, due)}` : 'أتقنته، وما يرجع لك');

export const winsReadyText = (count: number): string =>
  countText(count, { one: 'موقف كنت فايز فيه', two: 'موقفين كنت فايز فيهم', few: 'مواقف كنت فايز فيها', many: 'موقف كنت فايز فيه' });

import { Scene } from '../engine/scene';
import { countText } from './countText';
import type { AnalyzedMove, LabeledMove, Side } from './moves';

/** ملاحظات عن المباراة كلها في ختام المراجعة. معلومات لا أسباب: لا تدخل «درسك» ولا التصنيف. */

/** أقل من هذا: استعجال. */
export const HURRY_MS = 3000;
const LEAST_HURRIED = 2;

/** «خطأين كبار»، «3 أخطاء كبار»، «11 خطأ كبير». */
const blundersText = (count: number) =>
  countText(count, { one: 'خطأ كبير', two: 'خطأين كبار', few: 'أخطاء كبار', many: 'خطأ كبير' });

/**
 * خطآن كبيران أو أكثر بأقل من 3 ثوانٍ لكل واحد. times زمن كل نقلة لك بترتيبها. null: لا شيء يُقال، ومنها أزمنة
 * ناقصة عن النقلات. لا يقول إن الاستعجال هو السبب.
 */
export function hurryNote(
  mine: readonly LabeledMove[],
  times: readonly (number | null)[] | undefined,
): string | null {
  if (!times || times.length !== mine.length) return null;
  const count = mine.filter(({ label }, i) => {
    const time = times[i];
    return label === 'blunder' && typeof time === 'number' && time < HURRY_MS;
  }).length;
  if (count < LEAST_HURRIED) return null;
  return `لعبت ${blundersText(count)} في أقل من 3 ثواني. خذ نفس وشوف تهديده قبل ما تلعب.`;
}

/** لُعبت هذه النقلة بلا تبييت: تأخر. */
export const CASTLE_BY = 12;

const canCastle = (fen: string) => {
  const scene = new Scene(fen);
  return scene
    .replies()
    .some((uci) => /^e([18])[gc]\1$/.test(uci) && scene.at(uci.slice(0, 2))?.kind === 'k');
};

/** لعبت النقلة 12 وما بيّتّ، وكان التبييت قانونيًا في موقف لك قبلها. */
export function castleNote(moves: readonly AnalyzedMove[], player: Side): string | null {
  const early = moves.filter(({ side, n }) => side === player && n <= CASTLE_BY);
  if (early[early.length - 1]?.n !== CASTLE_BY || early.some(({ san }) => san.startsWith('O-'))) return null;
  const could = early.find(({ n, fenBefore }) => n < CASTLE_BY && canCastle(fenBefore));
  if (!could) return null;
  return `لاحظ: تأخرت في التبييت. لعبت ${CASTLE_BY} نقلة وما بيّتّ، وكنت تقدر من النقلة ${could.n}.`;
}

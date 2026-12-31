import type { PositionLines } from '../../engine/stockfish/lines';
import { classifyGame } from '../classify';
import { explainMistake, isReason, type ReasonKind } from '../explain';
import type { MoveLabel, Side } from '../moves';
import { CLEAR_GAP } from '../placement/item';
import { winChance } from '../winChance';

/** أقل من هذا قبل النقلة: الموقف ضايع، ولا جواب ينقذه. */
export const HOPELESS = 5;

/** يزيد مع أي تغيير في التصنيف أو الأسباب أو شرط التمرين، فلا يبقى المحفوظ على الحكم القديم. */
export const MISTAKES_VERSION = 2;

/** ok تمرين. hopeless فرصتك قبلها أقل من 5%. unclear: لا سبب مثبت، والثاني قريب من الأفضل. */
export type DrillFit = 'ok' | 'hopeless' | 'unclear';

/** غلطة لك في مباراة منتهية. منها التمارين، وعدّاد «أكثر أخطائك». */
export interface GameMistake {
  /** رقم النقلة في المباراة من صفر */
  ply: number;
  label: MoveLabel;
  /** null: لا سبب مثبت */
  kind: ReasonKind | null;
  loss: number;
  /** فرصة فوزك قبلها وبعدها، من 0 إلى 100 */
  chanceBefore: number;
  chanceAfter: number;
  /** الموقف قبلها، بلا عدّاد النقلات: positionKey */
  key: string;
  fit: DrillFit;
}

/** «ضعيفة» ليست منها: فرقها أقل من 10%. */
const COUNTED = new Set<MoveLabel>(['mistake', 'blunder', 'miss']);

/** الموقف نفسه من مباراتين له مفتاح واحد: القطع والدور والتبييت والأخذ بالمرور. */
export const positionKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

/** جوابه واضح: كش مات فاتك، أو سبب مثبت، أو الأفضل يسبق الثاني بـ10% أو أكثر. */
function fitOf(chanceBefore: number, kind: ReasonKind | null, [best, second]: PositionLines): DrillFit {
  if (chanceBefore < HOPELESS) return 'hopeless';
  const gap = best && second ? winChance(best.score) - winChance(second.score) : 0;
  return kind !== null || gap >= CLEAR_GAP ? 'ok' : 'unclear';
}

/** «خطأ» و«خطأ كبير» و«فرصة ضائعة» لك، بترتيب المباراة، بتصنيف المراجعة وأسبابها. */
export function gameMistakes(
  moves: readonly string[],
  lines: readonly PositionLines[],
  player: Side,
): GameMistake[] {
  return classifyGame(moves, lines).flatMap(({ side, fenBefore, uci, label, loss, chanceBefore, chanceAfter }, ply) => {
    if (side !== player || !COUNTED.has(label)) return [];
    const [before, after] = [lines[ply] ?? [], lines[ply + 1] ?? []];
    const explanation = explainMistake({ fenBefore, uci, before, after });
    const kind = isReason(explanation) ? explanation.kind : null;
    const fit = fitOf(chanceBefore, kind, before);
    return [{ ply, label, kind, loss, chanceBefore, chanceAfter, key: positionKey(fenBefore), fit }];
  });
}

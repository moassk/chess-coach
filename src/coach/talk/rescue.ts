import { Scene, type ScenePiece } from '../../engine/scene';
import type { EngineLine, PositionLines } from '../../engine/stockfish/lines';
import { follow } from '../facts';
import { confirmedThreats } from '../hisMove';
import { by, mine, yourName } from '../pieceText';
import type { MoveBenefit } from './benefit';

/** القطعة التي تحركت كانت ستضيع لو بقيت، والنقلة أنقذتها. ومعها ما كسبته النقلة فوق ذلك. */
export interface Rescue {
  piece: ScenePiece;
  extra: Extract<MoveBenefit, { kind: 'takes' | 'threatens' | 'threatens-mate' | 'checks' }> | null;
}

/** أكبر من الإنقاذ: يُقال وحده. */
const BIGGER = new Set<MoveBenefit['kind']>(['mate', 'stops-mate', 'promotes']);

/**
 * يثبت بثلاثة معًا: المحرك يبدأ بأكلها هي لو مرّرت دورك ويكلّفك ذلك (confirmedThreats)، وهي في مكانها الجديد
 * لا تُؤكل بخسارة على الرقعة، ولا تضيع في خط المحرك نفسه. null: لم يثبت واحد منها، أو في النقلة أكبر منه.
 */
export function rescueOf(
  before: Scene,
  uci: string,
  line: EngineLine | null,
  now: PositionLines,
  ifPass: PositionLines | null | undefined,
  benefits: readonly MoveBenefit[],
): Rescue | null {
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  const after = before.after(uci);
  if (!after || !line || !ifPass?.length || (benefits[0] && BIGGER.has(benefits[0].kind))) return null;
  const [first] = confirmedThreats(before, now, ifPass);
  if (first?.piece.square !== from || after.exchange(to) > 0) return null;
  const { lost } = follow(before, line.pv, before.turn, before.balance(before.turn));
  if (lost.some(({ square }) => square === from)) return null;
  const extra = benefits.find(
    (benefit): benefit is NonNullable<Rescue['extra']> =>
      benefit.kind === 'takes' || benefit.kind === 'threatens' || benefit.kind === 'threatens-mate' || benefit.kind === 'checks',
  );
  return { piece: first.piece, extra: extra ?? null };
}

const it = (piece: ScenePiece) => by(piece, 'ه', 'ها');
const wasGoing = (piece: ScenePiece) => `${yourName(piece)} ${by(piece, 'كان بيروح', 'كانت بتروح')}`;

/** «وياخذ بيدقي على b2»، عن النقلة. */
function gains({ piece, extra }: Rescue): string {
  switch (extra?.kind) {
    case 'takes':
      return ` ${by(piece, 'وياخذ', 'وتاخذ')} ${mine(extra.target)}`;
    case 'threatens':
      return ` ${by(piece, 'ويهدد', 'وتهدد')} ${mine(extra.target)}`;
    case 'threatens-mate':
      return ` ${by(piece, 'ويهدد', 'وتهدد')} بكش مات`;
    case 'checks':
      return ` ${by(piece, 'ويكش', 'وتكش')} ملكي`;
    default:
      return '';
  }
}

/**
 * جهة «الأفضل»: «فيلك كان بيروح. ينقذه وياخذ بيدقي على b2.» المربع المأكول هو النقلة نفسها، وغيرها تُسمى.
 * named النقلة: «الحصان إلى h5».
 */
export function rescueBest(rescue: Rescue, named: string): string {
  const { piece, extra } = rescue;
  const saves = `${by(piece, 'ينقذ', 'تنقذ')}${it(piece)}${gains(rescue)}.`;
  return extra?.kind === 'takes' ? `${wasGoing(piece)}. ${saves}` : `${wasGoing(piece)}. الأفضل ${named}: ${saves}`;
}

/** داخل جملة سمّت النقلة: «…الفيل إلى b2: ينقذه وياخذ بيدقي على b2، وكان بيروح». */
export const rescueReason = (rescue: Rescue): string =>
  `${by(rescue.piece, 'كان بيروح، وينقذ', 'كانت بتروح، وتنقذ')}${it(rescue.piece)}${gains(rescue)}`;

/** لعبتها أنت: «فيلك كان بيروح. أنقذته وأخذت بيدقي على b2.» */
export function rescuePlayed({ piece, extra }: Rescue): string {
  const did = () => {
    switch (extra?.kind) {
      case 'takes':
        return ` وأخذت ${mine(extra.target)}`;
      case 'threatens':
        return ` وهددت ${mine(extra.target)}`;
      case 'threatens-mate':
        return ' وهددت بكش مات';
      case 'checks':
        return ' وكشيت ملكي';
      default:
        return '';
    }
  };
  return `${wasGoing(piece)}. ${by(piece, 'أنقذته', 'أنقذتها')}${did()}.`;
}

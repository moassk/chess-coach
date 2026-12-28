import { valueOf, type Scene, type ScenePiece } from '../engine/scene';
import { PIECE, REAL_GAIN } from './facts';

/** قطعة لك يقدر خصمك يكسبها الآن لو مرّرت دورك، وأرخص قطعة يبدأ بها. */
export interface Threatened {
  piece: ScenePiece;
  attacker: ScenePiece;
}

/** نقلة عند خصمك تعطيك كش مات الآن لو مرّرت دورك. */
export interface Mate {
  attacker: ScenePiece;
  to: string;
  uci: string;
  san: string;
}

/**
 * «أهدد بكش مات في نقلة»: تثبت من الرقعة وحدها، بلا محرك، لأن كل نقلات الخصم مجرّبة. الأغلى أولًا.
 * فارغة في الكش، لأن التمرير فيه غير ممكن، وفي الجمود، لأن المباراة انتهت.
 */
export function mateThreats(position: Scene): Mate[] {
  const idle = position.isStalemate ? null : position.pass();
  if (!idle) return [];
  return idle
    .matingMoves()
    .flatMap(({ uci, san }) => {
      const attacker = idle.at(uci.slice(0, 2));
      return attacker ? [{ attacker, to: uci.slice(2, 4), uci, san }] : [];
    })
    .sort((a, b) => valueOf(b.attacker) - valueOf(a.attacker));
}

/**
 * قطع صاحب الدور المهددة على الرقعة وحدها، الأغلى أولًا: أكلها يخسّره 2 أو أكثر بعد كل التبادل.
 * فارغة في الكش، لأن التمرير فيه غير ممكن. المحرك يؤكد في مكان الاستخدام.
 * الملك ليس منها: تهديده في mateThreats، ومن ينفي التهديد يفحص الاثنين.
 */
export function threatenedPieces(position: Scene): Threatened[] {
  const idle = position.pass();
  if (!idle) return [];
  return position.pieces(position.turn).flatMap((piece) => {
    if (piece.kind === 'k' || valueOf(piece) < PIECE) return [];
    if (idle.exchange(piece.square) < REAL_GAIN) return [];
    const [attacker] = idle.capturers(piece.square).sort((a, b) => valueOf(a) - valueOf(b));
    return attacker ? [{ piece, attacker }] : [];
  });
}

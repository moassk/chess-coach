import { valueOf, type Scene, type ScenePiece } from '../engine/scene';
import { PIECE, REAL_GAIN } from './facts';

/** قطعة لك يقدر خصمك يكسبها الآن لو مرّرت دورك، وأرخص قطعة يبدأ بها. */
export interface Threatened {
  piece: ScenePiece;
  attacker: ScenePiece;
}

/**
 * قطع صاحب الدور المهددة على الرقعة وحدها، الأغلى أولًا: أكلها يخسّره 2 أو أكثر بعد كل التبادل.
 * فارغة في الكش، لأن التمرير فيه غير ممكن. المحرك يؤكد في مكان الاستخدام.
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

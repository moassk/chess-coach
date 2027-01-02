import type { Scene } from '../../engine/scene';

export interface Unguarded {
  /** بلا أي حماية، ولا تُهاجم الآن */
  loose: readonly string[];
  /** ستضيع: عليها هجوم بلا حماية، أو المهاجمون أكثر من المدافعين */
  falling: readonly string[];
}

/**
 * «القطع غير المحمية» للطرفين، بلا الملك. بالعدد على الرقعة: كل قطعة تصل المربع، ومنها الملك والمربوطة.
 */
export function unguarded(scene: Scene): Unguarded {
  const loose: string[] = [];
  const falling: string[] = [];
  for (const piece of [...scene.pieces('w'), ...scene.pieces('b')]) {
    if (piece.kind === 'k') continue;
    const guards = scene.attackers(piece.square, piece.color).length;
    const attackers = scene.attackers(piece.square, piece.color === 'w' ? 'b' : 'w').length;
    if (attackers > guards) falling.push(piece.square);
    else if (guards === 0) loose.push(piece.square);
  }
  return { loose, falling };
}

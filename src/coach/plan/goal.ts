import type { Scene, ScenePiece } from '../../engine/scene';

/** ماذا يفتح دفع البيدق: خط قطعة لك، أو هجومًا على بيدق له في الوسط، أو طرد قطعة له. */
export type PushGain = 'opens' | 'center' | 'kicks';

/** هدف الخطة. القطع في مكانها وقت قولها. */
export type Goal =
  | { kind: 'develop'; piece: ScenePiece }
  | { kind: 'castle' }
  /** open: بلا أي بيدق. وإلا عليه بيدق للخصم وحده */
  | { kind: 'rook-file'; file: string; open: boolean }
  /** moves: كم نقلة لها وقتها، ولا قطعة لها أقل */
  | { kind: 'improve'; piece: ScenePiece; moves: number }
  | { kind: 'weak-pawn'; pawn: ScenePiece }
  | { kind: 'push'; pawn: ScenePiece; to: string; gain: PushGain; other: ScenePiece }
  | { kind: 'trade' }
  /** shield: كم بيدق باقٍ قدام ملكه */
  | { kind: 'king'; shield: number };

const filesAround = (square: string): string[] =>
  [-1, 0, 1]
    .map((step) => String.fromCharCode(square.charCodeAt(0) + step))
    .filter((file) => file >= 'a' && file <= 'h');

const pawnsOf = (scene: Scene, color: 'w' | 'b') => scene.pieces(color).filter(({ kind }) => kind === 'p');

/** عمود بلا بيدق للاعب color. open: ولا للخصم. null: عليه بيدق له. */
export function freeFile(scene: Scene, file: string, color: 'w' | 'b'): { open: boolean } | null {
  const onFile = (side: 'w' | 'b') => pawnsOf(scene, side).some(({ square }) => square.charAt(0) === file);
  if (onFile(color)) return null;
  return { open: !onFile(color === 'w' ? 'b' : 'w') };
}

/** بيادق ملك color القريبة: على عموده وجنبه، قدامه بصف أو صفين. */
export function shieldOf(scene: Scene, color: 'w' | 'b'): number {
  const king = scene.pieces(color).find(({ kind }) => kind === 'k');
  if (!king) return 0;
  const files = filesAround(king.square);
  const ahead = (square: string) => (Number(square[1]) - Number(king.square[1])) * (color === 'w' ? 1 : -1);
  return pawnsOf(scene, color).filter(({ square }) => files.includes(square.charAt(0)) && [1, 2].includes(ahead(square))).length;
}

/**
 * بيدق ضعيف: لا بيدق جنبه يحميه ولا يقدر يوصل يحميه. والذي في مكانه الأول وجنبه بيدق ليس ضعيفًا: ما تحركت بيادقه بعد.
 */
export function isWeakPawn(scene: Scene, { color, square: at }: ScenePiece): boolean {
  const back = color === 'w' ? -1 : 1;
  const rank = Number(at[1]);
  const near = pawnsOf(scene, color).filter(
    ({ square }) => square.charAt(0) !== at.charAt(0) && filesAround(at).includes(square.charAt(0)),
  );
  if (near.some(({ square }) => (Number(square[1]) - rank) * back >= 1)) return false;
  return near.length === 0 || rank !== (color === 'w' ? 2 : 7);
}

/** ما يُحفظ في سجل المباراة: النوع ومربعاته. منه ترجع الخطة كما هي بعد الإغلاق. */
export function goalId(goal: Goal): string {
  switch (goal.kind) {
    case 'develop':
    case 'improve':
      return `${goal.kind}:${goal.piece.square}`;
    case 'rook-file':
      return `rook-file:${goal.file}`;
    case 'weak-pawn':
      return `weak-pawn:${goal.pawn.square}`;
    case 'push':
      return `push:${goal.pawn.square}${goal.to}:${goal.gain}:${goal.other.square}`;
    default:
      return goal.kind;
  }
}

/** عكس goalId، على الموقف الذي قيلت فيه. null: السجل لا يطابق الموقف. */
export function goalFrom(id: string, start: Scene): Goal | null {
  const [kind, first = '', gain, last = ''] = id.split(':');
  const own = (square: string) => {
    const piece = start.at(square);
    return piece?.color === start.turn ? piece : null;
  };
  switch (kind) {
    case 'castle':
    case 'trade':
      return { kind };
    case 'king':
      return { kind, shield: shieldOf(start, start.turn === 'w' ? 'b' : 'w') };
    case 'develop': {
      const piece = own(first);
      return piece && { kind, piece };
    }
    case 'improve': {
      const piece = own(first);
      return piece && { kind, piece, moves: start.mobility(first) };
    }
    case 'rook-file': {
      const free = /^[a-h]$/.test(first) ? freeFile(start, first, start.turn) : null;
      return free && { kind, file: first, ...free };
    }
    case 'weak-pawn': {
      const pawn = start.at(first);
      return pawn && pawn.kind === 'p' && pawn.color !== start.turn ? { kind, pawn } : null;
    }
    case 'push': {
      const [pawn, to] = [own(first.slice(0, 2)), first.slice(2, 4)];
      const other = start.at(last);
      if (!pawn || !other || !(gain === 'opens' || gain === 'center' || gain === 'kicks')) return null;
      return { kind, pawn, to, gain, other };
    }
    default:
      return null;
  }
}

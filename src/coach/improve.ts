import type { PieceCode } from '../engine/fen';
import { Scene, valueOf, type ScenePiece } from '../engine/scene';
import type { PositionLines } from '../engine/stockfish/lines';
import { LIMITS } from './classify';
import type { Danger } from './hisMove';
import type { Mate } from './threats';
import { winChance } from './winChance';

/** نقلات القطعة 3 أو أقل: عندها فقط نقول «نايمة». */
const SLEEPING_MOVES = 3;

/** ما نثبته عن المكان الجديد. */
export type Benefit =
  | { kind: 'open-file' }
  /** قطعة أو بيدق لم تكن تحميه. alone: ما كان يحميه أحد */
  | { kind: 'protects'; piece: ScenePiece; alone: boolean }
  | { kind: 'leaves-home' }
  | { kind: 'more-moves'; before: number; after: number };

export interface Improvement {
  /** القطعة في مكانها الآن */
  piece: ScenePiece;
  to: string;
  sleeping: boolean;
  /** كم نقلة لها الآن */
  moves: number;
  /** الأهم أولًا. واحدة على الأقل */
  benefits: Benefit[];
}

const HOME_FILES: Partial<Record<PieceCode, string>> = { r: 'ah', n: 'bg', b: 'cf', q: 'd' };

/** في مكانها من بداية المباراة. */
const isHome = ({ kind, color, square }: ScenePiece): boolean =>
  (HOME_FILES[kind] ?? '').includes(square.charAt(0)) &&
  square.charAt(1) === (color === 'w' ? '1' : '8');

/** ما صارت تحميه من مكانها الجديد ولم تكن تحميه. الذي بلا حماية أولًا، ثم الأغلى. */
function newlyProtected(before: Scene, after: Scene, piece: ScenePiece, to: string): Benefit | null {
  const guards = (scene: Scene, square: string, from: string) =>
    scene.attackers(square, piece.color).some((guard) => guard.square === from);
  const [first] = after
    .pieces(piece.color)
    .filter(
      ({ kind, square }) =>
        kind !== 'k' &&
        square !== to &&
        guards(after, square, to) &&
        !guards(before, square, piece.square),
    )
    .map((target) => ({
      target,
      alone: before.attackers(target.square, piece.color).length === 0,
    }))
    .sort((a, b) => Number(b.alone) - Number(a.alone) || valueOf(b.target) - valueOf(a.target));
  return first ? { kind: 'protects', piece: first.target, alone: first.alone } : null;
}

export function benefitsOf(before: Scene, after: Scene, piece: ScenePiece, to: string): Benefit[] {
  const idle = after.pass();
  if (!idle) return [];
  const [had, has] = [before.mobility(piece.square), idle.mobility(to)];
  const opens = piece.kind === 'r' && after.isOpenFile(to) && !before.isOpenFile(piece.square);
  const protects = newlyProtected(before, after, piece, to);
  const found: (Benefit | null | false)[] = [
    opens && { kind: 'open-file' },
    protects?.kind === 'protects' && protects.alone && protects,
    isHome(piece) && { kind: 'leaves-home' },
    has > had && { kind: 'more-moves', before: had, after: has },
    protects?.kind === 'protects' && !protects.alone && protects,
  ];
  return found.filter((benefit) => benefit !== null && benefit !== false);
}

/**
 * القطع التي تقدر تحسّن مكانها، غير البيدق والملك: نقلة هادية (بلا أكل ولا كش) وآمنة،
 * فرقها عن الأفضل أقل من 5%، وفائدتها مثبتة على الرقعة. الأفضل عند المحرك أولًا.
 */
export function improvements(position: Scene, lines: PositionLines): Improvement[] {
  const [best] = lines;
  if (!best) return [];
  return lines.flatMap(({ score, pv: [uci] }): Improvement[] => {
    if (!uci || uci.length > 4) return [];
    if (winChance(best.score) - winChance(score) >= LIMITS.weak) return [];
    const to = uci.slice(2, 4);
    const piece = position.at(uci.slice(0, 2));
    const after = position.after(uci);
    if (!piece || !after || piece.kind === 'k' || piece.kind === 'p') return [];
    if (position.captured(uci) || after.isCheck || after.exchange(to) > 0) return [];
    const benefits = benefitsOf(position, after, piece, to);
    const moves = position.mobility(piece.square);
    const sleeping = moves <= SLEEPING_MOVES;
    return benefits.length > 0 ? [{ piece, to, sleeping, moves, benefits }] : [];
  });
}

/** أسئلة «وش أسوي؟» بالترتيب. تقف عند أول سؤال له جواب. safe: نقدر نقول «ما فيه تهديد عليك». */
export type Think =
  /** يهدد بكش مات، أو قطعك المهددة. أي واحدة جواب صحيح */
  | { step: 1; mates: Mate[]; targets: ScenePiece[]; deep?: true }
  /** قطعه التي تقدر تاخذها. back: القطعة التي أكلت لك للتو، فهي رد وليست أكلًا مجانيًا */
  | { step: 2; targets: ScenePiece[]; back: boolean; safe: boolean }
  | { step: 3; improvements: Improvement[]; safe: boolean };

/**
 * wide تحليل الموقف بـ WIDE_LIMIT، وdanger ما يهددك به الآن، وtakenOn المربع الذي أكل عليه للتو.
 * الأكل المجاني: يكسب 2 أو أكثر على الرقعة، والمحرك يراه قريبًا من الأفضل.
 */
export function thinkAbout(
  position: Scene,
  wide: PositionLines,
  { mates, pieces, none: safe, deep }: Danger,
  takenOn: string | null = null,
): Think {
  if (mates.length + pieces.length > 0) {
    return { step: 1, mates, targets: pieces.map(({ piece }) => piece), ...(deep ? { deep } : {}) };
  }
  const [best] = wide;
  const free = wide.flatMap(({ score, pv: [uci] }) => {
    const target = uci ? position.captured(uci) : null;
    if (!best || !target || valueOf(target) < 3) return [];
    const near = winChance(best.score) - winChance(score) < LIMITS.weak;
    return near && position.exchange(target.square) >= 2 ? [target] : [];
  });
  const targets = free.filter(
    ({ square }, i) => free.findIndex((other) => other.square === square) === i,
  );
  const back = targets.every(({ square }) => square === takenOn);
  if (targets.length > 0) return { step: 2, targets, back, safe };
  return { step: 3, improvements: improvements(position, wide), safe };
}

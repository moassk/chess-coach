import { Scene, valueOf, type ScenePiece } from '../../engine/scene';
import type { EngineLine, PositionLines } from '../../engine/stockfish/lines';
import { follow, PIECE } from '../facts';
import { isFirstMove } from '../hisMove';
import { winChance } from '../winChance';
import { freeFile, isWeakPawn, shieldOf, type Goal } from './goal';

/**
 * كم تبعد أول نقلة في الخطة عن الأفضل، بفرصة الفوز. الحد المطلوب 5%. هنا أضيق، لأن محرك التطبيق أسرع من
 * المحرك الكامل: القياس في docs/steps/step-7g.md.
 */
export const PLAN_MARGIN = 2;

/** خطة ثبتت: هدفها، وأول نقلة لها. */
export interface Plan {
  goal: Goal;
  uci: string;
}

/** خط المحرك الذي يبدأ بهذه النقلة، وما يحتاجه إثبات الفائدة. */
interface Candidate {
  before: Scene;
  after: Scene;
  /** لو كان الدور لك بعدها: ماذا تقدر قطعك */
  idle: Scene | null;
  uci: string;
  from: string;
  to: string;
  piece: ScenePiece;
  pv: readonly string[];
  /** أين وصلت القطعة في آخر الخط. null: أُكلت */
  ends: string | null;
  chance: number;
}

/** أين تنتهي القطعة التي على square بعد هذه النقلات. null: أُكلت. */
export function whereIs(square: string, moves: readonly string[]): string | null {
  let at = square;
  for (const uci of moves) {
    const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
    if (from === at) at = to;
    else if (to === at) return null;
  }
  return at;
}

function candidateOf(before: Scene, { score, pv }: EngineLine): Candidate | null {
  const uci = pv[0] ?? '';
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  const piece = before.at(from);
  const after = before.after(uci);
  if (!piece || !after || after.isCheckmate || uci.length > 4 || 'mate' in score) return null;
  // لا تخسر شيئًا بعد أن يهدأ الخط. خط لا يهدأ لا يثبت شيئًا
  const { gain } = follow(before, pv, before.turn, before.balance(before.turn));
  if (gain === null || gain < 0) return null;
  return { before, after, idle: after.pass(), uci, from, to, piece, pv, ends: whereIs(from, pv), chance: winChance(score) };
}

const other = (color: 'w' | 'b') => (color === 'w' ? 'b' : 'w');
const isQuiet = ({ before, uci }: Candidate) => before.captured(uci) === null;
/** لا يكسبها خصمك من مكانها الجديد. */
const isSafe = ({ after, to }: Candidate) => after.exchange(to) <= 0;
const isPiece = ({ kind }: ScenePiece) => kind !== 'p' && kind !== 'k';
const attackedBy = (scene: Scene, target: string, color: 'w' | 'b') => scene.attackers(target, color);
const isCastling = ({ piece, from, to }: Candidate) =>
  piece.kind === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2;

/** قيمة قطعك (بلا بيادق) ناقص قيمة قطعه. */
export const pieceLead = (scene: Scene, color: 'w' | 'b'): number => {
  const sum = (side: 'w' | 'b') => scene.pieces(side).filter(isPiece).reduce((total, piece) => total + valueOf(piece), 0);
  return sum(color) - sum(other(color));
};

/** متقدم بقطعة: يعرض تبديلًا متكافئًا، والخط يبدّل فعلًا بلا أن ينقص تقدمك. */
function trade(one: Candidate): Goal | null {
  const { before, after, uci, to, piece, pv } = one;
  const me = before.turn;
  if (pieceLead(before, me) < PIECE || before.balance(me) < PIECE || one.chance < 65 || !isPiece(piece)) return null;
  const target = before.captured(uci);
  const offers =
    target !== null
      ? valueOf(target) === valueOf(piece)
      : isSafe(one) &&
        after.pieces(after.turn).some((his) => valueOf(his) === valueOf(piece) && attackedBy(after, his.square, me).some(({ square }) => square === to));
  if (!offers) return null;
  const story = follow(before, pv, me, before.balance(me));
  const pair = story.won.find((won) => isPiece(won) && story.lost.some((lost) => valueOf(lost) === valueOf(won)));
  return pair ? { kind: 'trade' } : null;
}

function castle(one: Candidate): Goal | null {
  return isCastling(one) ? { kind: 'castle' } : null;
}

/** حصان أو فيل من مكانه الأول، ولا يرجع له ولا يروح في الخط. */
function develop(one: Candidate): Goal | null {
  const { piece, from, ends } = one;
  if (!isFirstMove(piece, from) || !isSafe(one) || ends === from) return null;
  return { kind: 'develop', piece };
}

const ring = (king: string): string[] =>
  [-1, 0, 1].flatMap((dx) =>
    [-1, 0, 1].flatMap((dy) => {
      const [file, rank] = [king.charCodeAt(0) + dx, Number(king[1]) + dy];
      return file < 97 || file > 104 || rank < 1 || rank > 8 ? [] : [`${String.fromCharCode(file)}${rank}`];
    }),
  );

/** كم مرة تضرب قطع color المربعات حول ملك الخصم. */
export function pressure(scene: Scene, color: 'w' | 'b'): number {
  const king = scene.pieces(other(color)).find(({ kind }) => kind === 'k');
  if (!king) return 0;
  return ring(king.square).reduce(
    (sum, square) => sum + attackedBy(scene, square, color).filter(isPiece).length,
    0,
  );
}

/** ملكه مكشوف: بيدق أو أقل قدامه، وعندك وزير ومعه قطعة. القطعة تضيف ضغطًا حوله وتبقى. */
function king(one: Candidate): Goal | null {
  const { before, after, piece, ends } = one;
  const me = before.turn;
  const shield = shieldOf(before, other(me));
  const mine = before.pieces(me).filter(isPiece);
  if (shield > 1 || mine.length < 3 || !mine.some(({ kind }) => kind === 'q') || one.chance < 50) return null;
  if (!isPiece(piece) || !isQuiet(one) || !isSafe(one) || ends === null) return null;
  return pressure(after, me) > pressure(before, me) ? { kind: 'king', shield } : null;
}

/** بيدق لا يحميه بيدق ولا يقدر: القطعة تهاجمه من مكانها الجديد، وفي الخط راح أو ما زال تحت الضغط. */
function weakPawn(one: Candidate): Goal | null {
  const { before, after, piece, to, pv, ends } = one;
  const me = before.turn;
  if (!isPiece(piece) || !isQuiet(one) || !isSafe(one)) return null;
  const hits = (scene: Scene, square: string, by: string) => attackedBy(scene, square, me).some((mine) => mine.square === by);
  const pawn = before
    .pieces(other(me))
    .filter(({ kind }) => kind === 'p')
    .find((his) => isWeakPawn(before, his) && hits(after, his.square, to) && !hits(before, his.square, piece.square));
  if (!pawn) return null;
  const story = follow(before, pv, me, before.balance(me));
  const isTaken = story.won.some(({ square }) => square === pawn.square);
  return isTaken || (ends !== null && whereIs(pawn.square, pv) === pawn.square) ? { kind: 'weak-pawn', pawn } : null;
}

/** قلعة إلى عمود بلا بيدق لك، ولم تكن على مثله. في آخر الخط ما زالت عليه أو تبدّلت. */
function rookFile(one: Candidate): Goal | null {
  const { before, piece, from, to, ends } = one;
  if (piece.kind !== 'r' || from.charAt(0) === to.charAt(0) || !isQuiet(one) || !isSafe(one)) return null;
  const free = freeFile(before, to.charAt(0), before.turn);
  // القلعة الثانية على عمود فيه قلعة: خطته تحققت من قبل
  if (before.pieces(before.turn).some(({ kind, square }) => kind === 'r' && square.charAt(0) === to.charAt(0))) return null;
  if (!free || (freeFile(before, from.charAt(0), before.turn)?.open ?? false)) return null;
  if (ends !== null && ends.charAt(0) !== to.charAt(0)) return null;
  return { kind: 'rook-file', file: to.charAt(0), ...free };
}

const CENTER = new Set(['d4', 'e4', 'd5', 'e5']);
/** أقل زيادة في نقلات قطعة نسميها «فتح لها خطًا». */
const OPENS = 3;

function push(one: Candidate): Goal | null {
  const { before, after, idle, piece, from, to, pv } = one;
  const me = before.turn;
  if (piece.kind !== 'p' || !isQuiet(one) || !isSafe(one)) return null;
  const goal = (gain: 'opens' | 'center' | 'kicks', target: ScenePiece): Goal => ({ kind: 'push', pawn: piece, to, gain, other: target });
  const hit = after.pieces(other(me)).filter(({ square }) => attackedBy(after, square, me).some((mine) => mine.square === to));
  // يهاجمها، وفي الخط تهرب
  const kicked = hit.find((his) => isPiece(his) && pv[1]?.slice(0, 2) === his.square);
  if (kicked) return goal('kicks', kicked);
  const center = hit.find((his) => his.kind === 'p' && CENTER.has(his.square));
  if (center) return goal('center', center);
  const opened =
    idle &&
    before
      .pieces(me)
      .filter(({ kind }) => kind === 'b' || kind === 'r' || kind === 'q')
      .find(({ square }) => idle.mobility(square) - before.mobility(square) >= OPENS && square !== from);
  return opened ? goal('opens', opened) : null;
}

/** أكثر نقلات لقطعة نسميها ضعيفة. */
const STUCK = 4;

/** أقل قطعة عندك نقلات: يصير لها أكثر بنقلتين على الأقل، ولا ترجع. */
function improve(one: Candidate): Goal | null {
  const { before, idle, piece, to, from, ends } = one;
  if (!isPiece(piece) || piece.kind === 'q' || !isQuiet(one) || !isSafe(one) || !idle || ends === from) return null;
  const moves = before.mobility(from);
  const least = before
    .pieces(before.turn)
    .filter((mine) => isPiece(mine) && mine.kind !== 'q')
    .every(({ square }) => before.mobility(square) >= moves);
  if (!least || moves > STUCK || idle.mobility(to) - moves < 2) return null;
  return { kind: 'improve', piece, moves };
}

/** بالأولوية: ما يحسم أولًا، ثم إكمال التطوير، ثم الضغط، ثم التحسين. */
const RULES = [trade, castle, develop, king, weakPawn, rookFile, push, improve];

/**
 * كل خطة تثبت في هذا الموقف، الأهم أولًا، وواحدة لكل نوع. wide تحليله بـ WIDE_LIMIT: أول نقلة قريبة من الأفضل،
 * والخط يؤكد الفائدة، ولا تخسر شيئًا.
 */
export function findPlans(position: Scene, wide: PositionLines): Plan[] {
  const [best] = wide;
  if (!best || 'mate' in best.score) return [];
  const chance = winChance(best.score);
  const near = wide
    .filter(({ score }) => chance - winChance(score) < PLAN_MARGIN)
    .flatMap((line) => candidateOf(position, line) ?? []);
  return RULES.flatMap((rule): Plan[] => {
    for (const one of near) {
      const goal = rule(one);
      if (goal) return [{ goal, uci: one.uci }];
    }
    return [];
  });
}

import { Scene, valueOf, type ScenePiece } from '../engine/scene';
import type { PositionLines } from '../engine/stockfish/lines';
import { judgeMove } from './classify';
import { findMistake, provenMate } from './explain';
import { follow, PIECE, REAL_GAIN, type MoveLines } from './facts';
import type { MistakeReason, YourMove } from './findings';
import { isFirstMove } from './hisMove';
import { threatenedPieces } from './threats';

/** نقلتك وتحليلها. */
export interface YourMoveInput extends MoveLines {
  /** نقلة الخصم قبلها. null في أول نقلة بالأبيض */
  previous: { fenBefore: string; uci: string } | null;
}

/** قطعة كانت تُؤكل بخسارة، ولا أحد يكسب منها شيئًا الآن. الأغلى أولًا. */
function saved(before: Scene, after: Scene, uci: string): YourMove | null {
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  for (const { piece: threatened } of threatenedPieces(before)) {
    const piece = after.at(threatened.square === from ? to : threatened.square);
    if (piece?.kind !== threatened.kind || after.exchange(piece.square) > 0) continue;
    const moved = piece.square !== threatened.square;
    const defended = !moved && after.attackers(piece.square, piece.color).length > 0;
    return { kind: 'saved', piece, from: threatened.square, defended, focus: [piece.square] };
  }
  return null;
}

/** أخذت قطعة ولا أحد يقدر يرد، وليست ردًا على أكله. والمكسب باقٍ في خط المحرك. */
function tookFree(before: Scene, after: Scene, input: YourMoveInput): YourMove | null {
  const { uci, previous } = input;
  const taken = before.captured(uci);
  const to = uci.slice(2, 4);
  if (!taken || valueOf(taken) < PIECE || after.capturers(to).length > 0) return null;
  const retakes =
    previous?.uci.slice(2, 4) === to && new Scene(previous.fenBefore).captured(previous.uci);
  if (retakes) return null;
  const mover = before.turn;
  const [reply] = input.after;
  const kept = reply && follow(after, reply.pv, mover, before.balance(mover)).gain;
  if (kept === undefined || kept === null || kept < valueOf(taken) - 1) return null;
  const undefended = before.attackers(taken.square, taken.color).length === 0;
  return { kind: 'took-free', taken, undefended, focus: [to] };
}

/** تبييت، وثلاثة بيادق في مكانها أمام الملك. */
/** بيّت وثلاثة بيادق في مكانها قدام الملك. */
export function castled(before: Scene, after: Scene, uci: string): YourMove | null {
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  const file = to.charCodeAt(0);
  if (before.at(from)?.kind !== 'k' || Math.abs(file - from.charCodeAt(0)) !== 2) return null;
  const rank = before.turn === 'w' ? 2 : 7;
  const shield = [file - 1, file, file + 1].every((column) => {
    const pawn = after.at(`${String.fromCharCode(column)}${rank}`);
    return pawn?.kind === 'p' && pawn.color === before.turn;
  });
  return shield ? { kind: 'castled', focus: [to] } : null;
}

function developed(before: Scene, uci: string): YourMove | null {
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  const piece = before.at(from);
  if (!piece || !isFirstMove(piece, from)) return null;
  return { kind: 'developed', piece: { ...piece, square: to }, focus: [to] };
}

/** النقلة لا تخسّرك شيئًا في خط المحرك ولا يصلك مات، حتى لو الموقف خسران أصلًا فلا تنقص فرصتك. */
function isClean(before: Scene, after: Scene, { after: lines }: MoveLines): boolean {
  const [reply] = lines;
  if (!reply) return after.isCheckmate;
  if ('mate' in reply.score && reply.score.mate > 0) return false;
  const { gain } = follow(after, reply.pv, before.turn, before.balance(before.turn));
  return gain === null || gain > -REAL_GAIN;
}

const LOSSES = new Set([
  'stalemated',
  'allowed-mate',
  'ignored-mate',
  'hung-piece',
  'losing-trade',
  'ignored-threat',
  'allowed-fork',
  'discovered',
  'pinned',
  'overloaded',
  'check-wins',
  'trapped',
]);
/** يخسّرك قطعة أو المباراة: التدريب يرجّعه. البيدق تكفيه جملة. */
export const isBigLoss = ({ kind }: { kind: string }): boolean => LOSSES.has(kind);
/** سبب يخسّرك الآن، بخلاف فرصة فاتتك. */
export const isLoss = (finding: { kind: string }): boolean =>
  isBigLoss(finding) || finding.kind === 'lost-pawn';

/**
 * ما نقوله عن نقلتك. الخطأ أولًا: إذا كانت خطأ فلا مدح، حتى لو أخذت قطعة أو أنقذتها.
 * المدح للجيد أو الأفضل فقط. وما بينهما (ضعيفة) يسكت عنه.
 */
export function readYourMove(input: YourMoveInput): MistakeReason | YourMove | null {
  const { good, bad } = judgeMove(input);
  if (bad) {
    const mistake = findMistake(input);
    return mistake && mistake.kind !== 'reply' ? mistake : { kind: 'better-exists', focus: [] };
  }
  const before = new Scene(input.fenBefore);
  const after = before.after(input.uci);
  if (!good || !after || !isClean(before, after, input)) return null;
  return (
    tookFree(before, after, input) ??
    saved(before, after, input.uci) ??
    castled(before, after, input.uci) ??
    developed(before, input.uci)
  );
}

/** ما قلناه عن نقلتك، هل ما زال صحيحًا بعد رد الخصم؟ */
export function stillTrue(finding: MistakeReason | YourMove, now: Scene): boolean {
  const same = ({ square, kind, color }: ScenePiece) => {
    const piece = now.at(square);
    return piece?.kind === kind && piece.color === color;
  };
  const idle = now.pass();
  switch (finding.kind) {
    case 'saved':
      return same(finding.piece) && idle?.exchange(finding.piece.square) === 0;
    case 'hung-piece':
    case 'losing-trade': {
      const { lost, taker } = finding;
      const takes = `${taker.square}${lost.square}`;
      if (!same(lost) || !same(taker) || !idle?.after(takes)) return false;
      const answered = idle.after(takes)?.capturers(lost.square).length !== 0;
      const loses = idle.exchange(lost.square) >= REAL_GAIN;
      return finding.kind === 'hung-piece' ? !answered && loses : answered && loses;
    }
    case 'ignored-threat': {
      const threat = threatenedPieces(now).find(({ piece }) => piece.square === finding.lost.square);
      return same(finding.lost) && threat?.attacker.square === finding.attacker.square;
    }
    case 'lost-pawn':
      return false;
    case 'loose-pawn':
      return same(finding.pawn) && (idle?.exchange(finding.pawn.square) ?? 0) > 0;
    // رده لم يكن المات، والتهديد قد يكون تغيّر
    case 'allowed-mate':
    case 'ignored-mate':
    // ضربة ما لعبها: الرقعة تغيّرت، فلا نعرف هل ما زالت
    case 'allowed-fork':
    case 'discovered':
    case 'pinned':
    case 'overloaded':
    case 'check-wins':
    case 'trapped':
      return false;
    default:
      return true;
  }
}

/** عندك الآن مكسب مثبت: كش مات، أو 2 أو أكثر بعد أن يهدأ الخط. */
export function hasOpportunity(now: Scene, lines: PositionLines): boolean {
  const [best] = lines;
  if (!best) return false;
  if (provenMate(now, best) !== null) return true;
  const { gain } = follow(now, best.pv, now.turn, now.balance(now.turn));
  return gain !== null && gain >= REAL_GAIN;
}


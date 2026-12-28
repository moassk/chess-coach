import { sanOf } from '../engine/replay';
import { valueOf, type Scene, type ScenePiece } from '../engine/scene';
import { isPassive, type Facts } from './facts';
import type { Note } from './findings';

/**
 * القطع نفسها والموقف أضعف: ملاحظة واحدة عن شيء غيّرته نقلتك فعلًا، يُقاس من الرقعة، وأفضل نقلة لا
 * تسببه. المحرك لا يقول لماذا الموقف أضعف، فهي ملاحظة وليست سببًا.
 */
interface Change {
  before: Scene;
  after: Scene;
  uci: string;
  /** قطع تروح في الخط بعدها: لا نتكلم عنها، ومكانها بعد النقلة */
  lost: readonly string[];
}
type Look = (change: Change) => Note | null;

/** الافتتاح: أول 10 نقلات. */
const OPENING = 10;
/** قطعتان أو أكثر في مكانهما الأول: «غيرها ما طلع». */
const WAITING = 2;
/** أقل نقص في نقلات قطعة نذكره، ويكون نصف نقلاتها أو أكثر. */
const FEWER = 3;

const moveNumber = ({ fen }: Scene) => Number(fen.split(' ')[5]);
const fileOf = (square: string) => square.charCodeAt(0);
const [from, to] = [(uci: string) => uci.slice(0, 2), (uci: string) => uci.slice(2, 4)];
const mineOf = ({ before }: Change) => before.turn;
const isCastling = ({ before, uci }: Change) =>
  before.at(from(uci))?.kind === 'k' && Math.abs(fileOf(from(uci)) - fileOf(to(uci))) === 2;

const kingOf = (scene: Scene, color: 'w' | 'b') =>
  scene.pieces(color).find(({ kind }) => kind === 'k')?.square ?? '';
const canCastle = ({ fen }: Scene, color: 'w' | 'b') =>
  (color === 'w' ? /[KQ]/ : /[kq]/).test(fen.split(' ')[2] ?? '');
const pawnFiles = (scene: Scene, color: 'w' | 'b') =>
  new Set(scene.pieces(color).filter(({ kind }) => kind === 'p').map(({ square }) => fileOf(square)));
/** عند الخصم قطعة من هذه: بدون وزير أو قلعة العمود المفتوح لا يهم، وبدون وزير حماية الملك أقل أهمية. */
const rivalHas = (scene: Scene, color: 'w' | 'b', kinds: string) =>
  scene.pieces(color === 'w' ? 'b' : 'w').some(({ kind }) => kinds.includes(kind));

/** تحرك الملك أو القلعة، وراح التبييت من الجهتين. */
const noCastling: Look = (change) => {
  const { before, after } = change;
  const color = mineOf(change);
  const lost = canCastle(before, color) && !canCastle(after, color) && !isCastling(change);
  return lost ? { kind: 'no-castling' } : null;
};

/** عمود الملك صار بلا أي بيدق، ولم يكن كذلك. بيدق الخصم وحده يسده على قلاعه، فلا يُحسب مفتوحًا. */
const openFile: Look = (change) => {
  const { before, after } = change;
  const color = mineOf(change);
  if (isCastling(change) || !rivalHas(after, color, 'qr')) return null;
  const [was, now] = [kingOf(before, color), kingOf(after, color)];
  const opened = !before.isOpenFile(was) && after.isOpenFile(now);
  return opened ? { kind: 'open-file', king: now, walked: was !== now } : null;
};

/** بيدق قدام ملك في الطرف تحرك من مكانه الأول. الملك في الوسط ما بيّت بعد، فبيادقه تتحرك. */
const shield: Look = (change) => {
  const { before, after, uci } = change;
  const color = mineOf(change);
  const king = kingOf(before, color);
  const [back, front] = color === 'w' ? ['1', '2'] : ['8', '7'];
  if (before.at(from(uci))?.kind !== 'p' || from(uci).charAt(1) !== front) return null;
  if (king.charAt(1) !== back || !'abcgh'.includes(king.charAt(0))) return null;
  if (Math.abs(fileOf(king) - fileOf(from(uci))) > 1 || !rivalHas(after, color, 'q')) return null;
  return { kind: 'shield', from: from(uci) };
};

const HOMES: Partial<Record<ScenePiece['kind'], string>> = { n: 'bg', b: 'cf', q: 'd' };
const isHome = ({ kind, color, square }: ScenePiece) =>
  (HOMES[kind] ?? '').includes(square.charAt(0)) && square.charAt(1) === (color === 'w' ? '1' : '8');
/** حصان أو فيل ما طلع. */
const waitingOf = (scene: Scene, color: 'w' | 'b') =>
  scene.pieces(color).filter((piece) => (piece.kind === 'n' || piece.kind === 'b') && isHome(piece)).length;

/** قطعة طلعت من قبل وتحركت ثانية بلا أكل ولا كش ولا هروب، وغيرها ينتظر. */
const samePiece: Look = (change) => {
  const { before, after, uci } = change;
  const piece = before.at(from(uci));
  if (!piece || !(piece.kind in HOMES) || isHome(piece) || moveNumber(before) > OPENING) return null;
  if (change.lost.includes(to(uci))) return null;
  // قبل النقلة: القطعة نفسها طلعت، فلا تُحسب لو رجعت مكانها
  const waiting = waitingOf(before, piece.color);
  const isForced = (before.pass()?.exchange(piece.square) ?? 1) > 0;
  if (waiting < WAITING || isForced || before.captured(uci) || after.isCheck) return null;
  return { kind: 'same-piece', piece: { ...piece, square: to(uci) }, waiting };
};

/** الوزير ترك مكانه الأول، وعند الخصم نقلة تهاجمه بقطعة أرخص وما تنكسب. */
const earlyQueen: Look = (change) => {
  const { before, after, uci } = change;
  const queen = before.at(from(uci));
  if (queen?.kind !== 'q' || !isHome(queen) || moveNumber(before) > OPENING) return null;
  if (waitingOf(after, queen.color) < WAITING || before.captured(uci)) return null;
  if (change.lost.includes(to(uci))) return null;
  const chaser = after.replies().find((reply) => {
    const next = after.after(reply);
    const piece = next?.at(to(reply));
    if (!next || !piece || reply.length > 4 || valueOf(piece) >= valueOf(queen)) return false;
    // تاخذه قانونيًا لو ما تحرك: المربوطة لا تهاجم
    const hits = next.pass()?.capturers(to(uci)).some(({ square }) => square === piece.square);
    return hits && !after.captured(reply) && next.exchange(piece.square) === 0;
  });
  if (!chaser) return null;
  return { kind: 'early-queen', queen: { ...queen, square: to(uci) }, san: sanOf(after.fen, chaser) };
};

const lonelyPawns = (scene: Scene, color: 'w' | 'b'): ScenePiece[] => {
  const files = pawnFiles(scene, color);
  return scene
    .pieces(color)
    .filter(({ kind, square }) => kind === 'p' && !files.has(fileOf(square) - 1) && !files.has(fileOf(square) + 1));
};

/** بيدق صار بلا بيدق على العمودين جنبه، ولم يكن كذلك. */
const lonelyPawn: Look = (change) => {
  const { before, after, uci } = change;
  const color = mineOf(change);
  const was = new Set(lonelyPawns(before, color).map(({ square }) => square));
  const pawn = lonelyPawns(after, color).find(
    ({ square }) =>
      !was.has(square === to(uci) ? from(uci) : square) && !change.lost.includes(square),
  );
  return pawn ? { kind: 'lonely-pawn', pawn } : null;
};

/** كم نقلة قانونية لكل قطعة لك قبل النقلة وبعدها، والدور لك في الحالتين. null في الكش: لا يُقاس. */
function mobilityChange({ before, after, uci }: Change, piece: ScenePiece): [number, number] | null {
  const idle = after.pass();
  if (before.isCheck || !idle) return null;
  const now = piece.square === from(uci) ? to(uci) : piece.square;
  return [before.mobility(piece.square), idle.mobility(now)];
}

/** أكثر قطعة نقصت نقلاتها. أفضل نقلة لا تنقص القطعة نفسها كذلك. */
function fewerMoves(played: Change, best: Change): Note | null {
  if (isCastling(played) || isCastling(best)) return null;
  const now = ({ square }: ScenePiece) => (square === from(played.uci) ? to(played.uci) : square);
  const isFewer = (change: Change, piece: ScenePiece) => {
    const moves = mobilityChange(change, piece);
    return !moves || (moves[0] - moves[1] >= FEWER && moves[1] * 2 <= moves[0]);
  };
  const [worst] = played.before
    .pieces(mineOf(played))
    .filter(({ kind }) => kind !== 'k' && kind !== 'p')
    .filter((piece) => !played.lost.includes(now(piece)))
    .filter((piece) => isFewer(played, piece) && !isFewer(best, piece))
    .flatMap((piece) => {
      const moves = mobilityChange(played, piece);
      return moves ? [{ piece, before: moves[0], after: moves[1] }] : [];
    })
    .sort((a, b) => b.before - b.after - (a.before - a.after));
  if (!worst) return null;
  return { kind: 'fewer-moves', ...worst, piece: { ...worst.piece, square: now(worst.piece) } };
}

const LOOKS: Look[] = [noCastling, openFile, shield, samePiece, earlyQueen, lonelyPawn];

export function noteOf(facts: Facts): Note | null {
  if (!isPassive(facts)) return null;
  const { before, after, uci, best, bestAfter, playedStory } = facts;
  const played = { before, after, uci, lost: playedStory.lost.map(({ square }) => square) };
  const other = { before, after: bestAfter, uci: best.pv[0] as string, lost: [] };
  for (const look of LOOKS) {
    const note = look(played);
    if (note && !look(other)) return note;
  }
  return fewerMoves(played, other);
}

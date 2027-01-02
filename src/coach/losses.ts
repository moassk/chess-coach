import { sanOf } from '../engine/replay';
import { afterEveryReply } from '../engine/replies';
import { Scene, valueOf, type ScenePiece } from '../engine/scene';
import { PIECE, REAL_GAIN, type Facts } from './facts';
import type { MistakeReason } from './findings';
import { blowOnBoard } from './tactics';
import { threatenedPieces } from './threats';

/**
 * قطعة تضيع بعد نقلتك، ولو عوّض خط المحرك شيئًا بعيدًا في آخره. القوالب الأدق (lostMore) قبلها.
 * ثلاثة إثباتات معًا: أقوى رد للخصم يأخذها أو يهاجمها، والرقعة تثبت أنها تروح، والأفضل يحفظها أو يعوّضها.
 */

/**
 * بعد نقلتين لكل طرف ما زلت ناقصًا 2 أو أكثر: لم ترجع قطعة بدلها مباشرة. خط أقصر أو مكسور لا يثبت شيئًا.
 * plies: أربع إذا أخذها الآن، وأكثر إذا كان يهاجمها أولًا.
 */
function staysDown({ before, after, reply }: Facts, plies: number): boolean {
  const pv = reply?.pv ?? [];
  let scene: Scene | null = pv.length < plies ? null : after;
  for (const uci of pv.slice(0, plies)) scene = scene?.after(uci) ?? null;
  return scene !== null && scene.balance(before.turn) - before.balance(before.turn) <= -REAL_GAIN;
}

/** أين تكون القطعة التي على هذا المربع بعد نقلتك، ومكانها قبلها. */
const originOf = (uci: string, square: string) => (uci.slice(2, 4) === square ? uci.slice(0, 2) : square);

/**
 * الأفضل لا يتركها تضيع: بعده لا يكسب الخصم منها، ولا تروح في خطه بلا مقابل. أو يأكل بها أو يكش أولًا،
 * والمحرك هو الذي يقول إن هذا يعوّضها.
 */
function bestSaves({ before, best, bestAfter, bestStory, bestGain }: Facts, origin: string): boolean {
  const first = best.pv[0] as string;
  const at = first.slice(0, 2) === origin ? first.slice(2, 4) : origin;
  const isLost = bestStory.lost.some(({ square }) => square === origin);
  // تروح، لكن بمقابل: قطع في الخط، أو أكلت هي أولًا
  if (isLost) return (bestGain !== null && bestGain > -REAL_GAIN) || (first.slice(0, 2) === origin && before.captured(first) !== null);
  if (before.captured(first) || bestAfter.isCheck) return true;
  return bestAfter.exchange(at) < REAL_GAIN;
}

/** كم يتغير ميزانك إذا أخذ وكمل التبادل على المربع نفسه بأفضل ما عندكما، ومعه ما أكلته نقلتك. */
const settledOn = ({ before, after }: Facts, lost: ScenePiece, taken: Scene, square: string): number =>
  after.balance(lost.color) - before.balance(lost.color) - valueOf(lost) + taken.exchange(square);

/** أقوى رد يأخذ القطعة الآن: بلا رد، أو بتبادل يخسّرك. وإذا كانت مهددة قبل نقلتك ومكانها، فهو تهديد تركته. */
function takenNow(facts: Facts): MistakeReason | null {
  const { before, after, uci, reply } = facts;
  const capture = reply?.pv[0];
  const lost = capture ? after.captured(capture) : null;
  const taker = capture ? after.at(capture.slice(0, 2)) : null;
  const taken = capture ? after.after(capture) : null;
  if (!capture || !lost || !taker || !taken || valueOf(lost) < PIECE) return null;
  const square = capture.slice(2, 4);
  if (settledOn(facts, lost, taken, square) > -REAL_GAIN || !staysDown(facts, 4)) return null;
  // ترد بكش مات: لم تضع
  if (taken.matesInOne) return null;
  const origin = originOf(uci, lost.square);
  if (!bestSaves(facts, origin)) return null;
  const focus = [lost.square];
  if (origin === lost.square) {
    const threat = threatenedPieces(before).find(({ piece }) => piece.square === origin);
    if (threat) return { kind: 'ignored-threat', lost, attacker: threat.attacker, focus };
  }
  if (taken.capturers(square).length === 0) return { kind: 'hung-piece', lost, taker, focus };
  return { kind: 'losing-trade', lost, taker, focus };
}

/** رده يهاجم قطعة لك، ومهما رددت ياخذها ويكسب، حتى لو تحركت. نجرّب كل ردودك على الرقعة. */
function trapped(facts: Facts): MistakeReason | null {
  const { before, after, uci, reply } = facts;
  const attack = reply?.pv[0];
  const next = attack ? after.after(attack) : null;
  if (!reply || !attack || !next || attack.length > 4) return null;
  const attacker = next.at(attack.slice(2, 4));
  if (!attacker) return null;
  const his = after.turn;
  const needed = before.balance(his) + REAL_GAIN;
  // قد يهاجم قطعتين ويأخذ غيرها: التي نسميها هي أول ما يأخذه في خطه
  const { lost: gone, takenAt } = facts.playedStory;
  const [first] = gone
    .filter((piece) => valueOf(piece) >= PIECE)
    .sort((a, b) => (takenAt.get(a.square) ?? 0) - (takenAt.get(b.square) ?? 0));
  for (const { piece: lost } of threatenedPieces(next)) {
    if (lost.square !== first?.square) continue;
    // هو الذي صار يهاجمها، ولم تكن تنكسب قبل رده
    const isHit = next.attackers(lost.square, his).some(({ square }) => square === attacker.square);
    if (!isHit || after.exchange(lost.square) >= REAL_GAIN) continue;
    if (!bestSaves(facts, originOf(uci, lost.square))) continue;
    // أينما راحت تنكسب، ومهما كان ردك غيرها يكسب 2 أو أكثر
    const escapes = next.replies().some((move) => {
      if (move.slice(0, 2) !== lost.square) return false;
      return (next.after(move)?.exchange(move.slice(2, 4)) ?? 0) < REAL_GAIN;
    });
    if (escapes || !afterEveryReply(next, his, needed, null)) continue;
    return { kind: 'trapped', san: sanOf(after.fen, attack), attacker, lost, focus: [lost.square] };
  }
  return null;
}

/** كانت مهددة قبل نقلتك وبقيت مكانها، ورده لعب غيرها، ومهما رددت الآن يكسب 2 أو أكثر. */
function stillThreatened(facts: Facts): MistakeReason | null {
  const { before, after, reply } = facts;
  const next = reply?.pv[0] ? after.after(reply.pv[0]) : null;
  if (!next) return null;
  const his = after.turn;
  const now = threatenedPieces(next);
  for (const { piece: lost, attacker } of threatenedPieces(before)) {
    const { square } = lost;
    if (after.at(square)?.kind !== lost.kind || after.exchange(square) < REAL_GAIN) continue;
    if (!now.some(({ piece }) => piece.square === square) || !bestSaves(facts, square)) continue;
    if (!afterEveryReply(next, his, before.balance(his) + REAL_GAIN, null)) continue;
    return { kind: 'ignored-threat', lost, attacker, focus: [square] };
  }
  return null;
}

/** يهاجم أولًا ثم يأخذ: نقلة زيادة لكل طرف، إذا كان الخط يصلها. */
const later = (facts: Facts, reason: MistakeReason | null) =>
  reason && staysDown(facts, (facts.reply?.pv.length ?? 0) >= 6 ? 6 : 4) ? reason : null;

export const lostPiece = (facts: Facts): MistakeReason | null =>
  takenNow(facts) ??
  later(facts, blowOnBoard(facts)) ??
  later(facts, trapped(facts)) ??
  later(facts, stillThreatened(facts));

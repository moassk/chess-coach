import { sanOf } from '../engine/replay';
import { Scene, valueOf, type ScenePiece } from '../engine/scene';
import type { EngineLine } from '../engine/stockfish/lines';
import { LIMITS } from './classify';
import { factsOf, lostMore, missedMore, PIECE, type MoveLines, type Facts } from './facts';
import type { Finding, MistakeReason, ReasonKind } from './findings';
import { lostPiece } from './losses';
import { ignoredThreat, losingTrade, missedGain, strongestReply } from './material';
import { lostPawn, missedPawn } from './pawns';
import { reportWords } from './reportWords';
import { allowedBlow } from './tactics';
import { mateThreats } from './threats';
import { winChance } from './winChance';

export type { ReasonKind } from './findings';

export interface Explanation {
  /** reply معلومة وليست سببًا: أقوى رد للخصم، لما لا يثبت سبب. لا تدخل في «درسك» */
  kind: ReasonKind | 'reply';
  text: string;
  /** المربعات المقصودة، بعد النقلة الملعوبة */
  focus: string[];
}

/** سبب مثبت، لا مجرد معلومة. */
export const isReason = (
  explanation: Explanation | null,
): explanation is Explanation & { kind: ReasonKind } =>
  explanation !== null && explanation.kind !== 'reply';

/** خط كش المات كاملًا على الرقعة، لا رقم المحرك وحده. يرجع عدد نقلاته. */
export function provenMate(start: Scene, line: EngineLine | null | undefined): number | null {
  if (!line || !('mate' in line.score) || line.score.mate <= 0) return null;
  let scene: Scene | null = start;
  for (const uci of line.pv) scene = scene?.after(uci) ?? null;
  return scene?.isCheckmate ? line.score.mate : null;
}

const kingOf = (scene: Scene, color: 'w' | 'b') =>
  scene.pieces(color).find(({ kind }) => kind === 'k')?.square ?? '';

/** انتهت المباراة بالجمود وأنت متقدم. إذا كنت خسران فالتعادل مكسب لك. */
function stalemated({ after, best }: Facts): MistakeReason | null {
  const wasAhead = winChance(best.score) - winChance({ cp: 0 }) >= LIMITS.weak;
  if (!after.isStalemate || !wasAhead) return null;
  return { kind: 'stalemated', focus: [kingOf(after, after.turn)] };
}

/** تركت تهديد الكش مات: النقلة نفسها كانت عنده قبل نقلتك وبعدها، والأفضل يوقفها. */
function ignoredMate({ before, after, best }: Facts): MistakeReason | null {
  if ('mate' in best.score && best.score.mate < 0) return null;
  const now = new Set(after.matingMoves().map(({ uci }) => uci));
  const threat = mateThreats(before).find(({ uci }) => now.has(uci));
  if (!threat) return null;
  return { kind: 'ignored-mate', threat, focus: [kingOf(after, before.turn)] };
}

function allowedMate({ after, best, reply }: Facts): MistakeReason | null {
  const mate = provenMate(after, reply);
  // إذا كان المات قادمًا مهما لعبت، فالنقلة ليست السبب
  const wasLost = 'mate' in best.score && best.score.mate < 0;
  if (mate === null || wasLost || !reply) return null;
  return {
    kind: 'allowed-mate',
    mate,
    san: sanOf(after.fen, reply.pv[0] as string),
    focus: [kingOf(after, after.turn === 'w' ? 'b' : 'w')],
  };
}

function missedMate({ before, after, best, reply }: Facts): MistakeReason | null {
  const mate = provenMate(before, best);
  // ما زال عندك مات بعد نقلتك، فما فاتك. إلا مات في نقلة: كانت المباراة تنتهي هنا
  const stillMating =
    mate !== 1 && reply !== null && 'mate' in reply.score && reply.score.mate < 0;
  if (mate === null || stillMating || after.isCheckmate) return null;
  return {
    kind: 'missed-mate',
    mate,
    san: sanOf(before.fen, best.pv[0] as string),
    focus: [kingOf(after, after.turn)],
  };
}

function hungPiece(facts: Facts): MistakeReason | null {
  const { after, reply } = facts;
  const capture = reply?.pv[0];
  // خسارتها حقيقية: ما رجعت في خط المحرك، والأفضل كان ينقذها
  if (!capture || !lostMore(facts)) return null;
  const lost = after.captured(capture);
  const taker = after.at(capture.slice(0, 2));
  const taken = after.after(capture);
  if (!lost || !taker || !taken || valueOf(lost) < PIECE) return null;
  if (taken.capturers(capture.slice(2, 4)).length > 0) return null;
  return { kind: 'hung-piece', lost, taker, focus: [lost.square] };
}

function missedCapture(facts: Facts): MistakeReason | null {
  const { before, after, best, bestAfter, uci, bestGain } = facts;
  const capture = best.pv[0] as string;
  const target = before.captured(capture);
  const taker = before.at(capture.slice(0, 2));
  if (!target || !taker || valueOf(target) < PIECE || bestGain === null) return null;
  // لا قطعة تحميها، حتى لو كانت مربوطة ولا تقدر ترد
  if (before.attackers(target.square, target.color).length > 0) return null;
  if (bestAfter.capturers(capture.slice(2, 4)).length > 0) return null;
  // أخذتها بقطعة ثانية، أو راحت من مكانها
  if (uci.slice(2, 4) === target.square || !after.at(target.square)) return null;
  if (bestGain < valueOf(target) - 1 || !missedMore(facts)) return null;
  return { kind: 'missed-capture', target, taker, focus: [target.square] };
}

/** القطعة بعد أفضل نقلة، وهل تقدر تبقى مكانها بدون ما تنخسر. */
function landing({ before, bestAfter, best }: Facts): { piece: ScenePiece; safe: boolean } | null {
  const move = best.pv[0] as string;
  const piece = bestAfter.at(move.slice(2, 4));
  // الترقية والتبييت ليسا هجومًا بقطعة واحدة معروفة
  if (!piece || move.length > 4 || before.at(move.slice(0, 2))?.kind !== piece.kind) return null;
  return { piece, safe: bestAfter.capturers(piece.square).length === 0 };
}

/** قطع الخصم التي صارت القطعة تهاجمها من مكانها الجديد، ولم تكن تهاجمها قبل. */
function newTargets({ before, bestAfter, best }: Facts, piece: ScenePiece): ScenePiece[] {
  const from = (best.pv[0] as string).slice(0, 2);
  const hits = (scene: Scene, target: ScenePiece, square: string) =>
    scene.attackers(target.square, piece.color).some((attacker) => attacker.square === square);
  return bestAfter
    .pieces(piece.color === 'w' ? 'b' : 'w')
    .filter((target) => hits(bestAfter, target, piece.square) && !hits(before, target, from));
}

function missedFork(facts: Facts): MistakeReason | null {
  const { best, bestAfter, after } = facts;
  const landed = landing(facts);
  if (!landed?.safe || landed.piece.kind === 'k') return null;
  const { piece } = landed;
  const defended = (target: ScenePiece) =>
    bestAfter.attackers(target.square, target.color).length > 0;
  const targets = newTargets(facts, piece).filter(
    (target) =>
      target.kind === 'k' ||
      valueOf(target) > valueOf(piece) ||
      (valueOf(target) >= PIECE && !defended(target)),
  );
  const [first, second] = targets;
  if (!first || !second) return null;
  // المحرك يأكل أحدهما فعلًا بالقطعة نفسها، والمكسب باقٍ
  const next = best.pv[2];
  const collects =
    next?.slice(0, 2) === piece.square && targets.some(({ square }) => square === next.slice(2, 4));
  if (!collects || !missedMore(facts)) return null;
  const focus = [first.square, second.square];
  if (!focus.every((square) => after.at(square)?.color === first.color)) return null;
  return { kind: 'missed-fork', piece, targets: [first, second], focus };
}

function missedAttack(facts: Facts): MistakeReason | null {
  const { before, best, after, playedGain } = facts;
  const landed = landing(facts);
  // إذا خسّرتك نقلتك قطعًا فالسبب أكبر من هجوم فاتك
  if (!landed?.safe || playedGain === null || playedGain < 0) return null;
  const { piece } = landed;
  const cheaper = (scene: Scene, target: ScenePiece) =>
    scene.attackers(target.square, piece.color).some((own) => valueOf(own) < valueOf(target));
  const target = newTargets(facts, piece).find(
    (candidate) =>
      candidate.kind !== 'k' &&
      valueOf(candidate) >= PIECE &&
      valueOf(candidate) > valueOf(piece) &&
      !cheaper(before, candidate),
  );
  // نقلتك هاجمتها بقطعة أرخص منها أيضًا، أو راحت من مكانها
  if (!target || after.at(target.square)?.kind !== target.kind || cheaper(after, target)) return null;
  const runs = best.pv[1]?.slice(0, 2) === target.square;
  const wins = !runs && best.pv[2] === `${piece.square}${target.square}`;
  if (!runs && !wins) return null;
  return { kind: 'missed-attack', piece, target, wins, focus: [target.square] };
}

/** بالأولوية: الأخطر أولًا، والأدق قبل الأعم. */
const TEMPLATES = [
  stalemated,
  ignoredMate,
  allowedMate,
  missedMate,
  hungPiece,
  losingTrade,
  ignoredThreat,
  allowedBlow,
  missedCapture,
  missedFork,
  missedAttack,
  missedGain,
  lostPawn,
  missedPawn,
];

/** سبب يثبته خط المحرك إلى أن يهدأ. */
export function reasonInLine(facts: Facts): MistakeReason | null {
  for (const template of TEMPLATES) {
    const reason = template(facts);
    if (reason) return reason;
  }
  return null;
}

/**
 * معلومة لكل خطأ: سببه إذا ثبت على الرقعة وفي خط المحرك، وإلا أقوى رد للخصم.
 * null فقط إذا انتهت المباراة بالنقلة نفسها بلا جمود يضيّع تقدمك، أو كانت هي أفضل نقلة.
 */
export function findMistake(input: MoveLines): Finding | null {
  const facts = factsOf(input);
  if (!facts) return null;
  // بعدها قطعة تضيع على الرقعة، ولو عوّض الخط شيئًا بعيدًا
  return reasonInLine(facts) ?? lostPiece(facts) ?? strongestReply(facts);
}

/** المعلومة نفسها جملة، بصياغة شاشة التحليل. */
export function explainMistake(input: MoveLines): Explanation | null {
  const finding = findMistake(input);
  return finding && { kind: finding.kind, text: reportWords(finding), focus: finding.focus };
}

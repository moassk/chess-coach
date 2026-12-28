import { sanOf } from '../engine/replay';
import { Scene, valueOf, type ScenePiece } from '../engine/scene';
import type { EngineLine, PositionLines } from '../engine/stockfish/lines';
import { movesText } from './countText';
import { describeMove } from './moves';
import { by, pieceName, theirs, yours } from './pieceText';

/** أسباب الخطأ التي نقدر نثبتها. الترتيب هو الأولوية: الأخطر أولًا. */
export type ReasonKind =
  | 'allowed-mate'
  | 'missed-mate'
  | 'hung-piece'
  | 'missed-capture'
  | 'missed-fork'
  | 'missed-attack';

export interface Explanation {
  kind: ReasonKind;
  text: string;
  /** المربعات المقصودة، بعد النقلة الملعوبة */
  focus: string[];
}

export interface ExplainInput {
  fenBefore: string;
  uci: string;
  /** تحليل الموقف قبل النقلة، وبعدها */
  before: PositionLines;
  after: PositionLines;
}

/** أقل قطعة نتكلم عنها. البيادق وحدها لا تستحق جملة. */
const PIECE = 3;
/** أقل فرق بالبيادق يثبت أن السبب مادي فعلًا، لا تبادل متكافئ. */
const REAL_GAIN = 2;

/** كل ما تحتاجه القوالب، محسوب مرة. */
interface Facts {
  before: Scene;
  after: Scene;
  uci: string;
  best: EngineLine;
  /** الموقف بعد أفضل نقلة */
  bestAfter: Scene;
  /** أفضل رد للخصم على النقلة الملعوبة. null إذا انتهت المباراة */
  reply: EngineLine | null;
  /** كم يتغير ميزان قطعي بالبيادق بعد خط الأفضل، وبعد خط النقلة الملعوبة. null إذا لم يهدأ الخط */
  bestGain: number | null;
  playedGain: number | null;
}

/**
 * ميزان القطع في آخر نقطة هادية من الخط: النقلة التالية معروفة وليست أكلًا.
 * خط ينقطع في نص التبادل لا يثبت شيئًا.
 */
function settledBalance(start: Scene, pv: readonly string[], color: 'w' | 'b'): number | null {
  let scene = start;
  let settled: number | null = null;
  for (const uci of pv) {
    if (!scene.captured(uci) && uci.length === 4) settled = scene.balance(color);
    const next = scene.after(uci);
    if (!next) return null;
    scene = next;
  }
  return settled;
}

/** خط كش المات كاملًا على الرقعة، لا رقم المحرك وحده. يرجع عدد نقلاته. */
function provenMate(start: Scene, line: EngineLine | null | undefined): number | null {
  if (!line || !('mate' in line.score) || line.score.mate <= 0) return null;
  let scene: Scene | null = start;
  for (const uci of line.pv) scene = scene?.after(uci) ?? null;
  return scene?.isCheckmate ? line.score.mate : null;
}

const kingOf = (scene: Scene, color: 'w' | 'b') =>
  scene.pieces(color).find(({ kind }) => kind === 'k')?.square ?? '';

function allowedMate({ after, best, reply }: Facts): Explanation | null {
  const mate = provenMate(after, reply);
  // إذا كان المات قادمًا مهما لعبت، فالنقلة ليست السبب
  const wasLost = 'mate' in best.score && best.score.mate < 0;
  if (mate === null || wasLost || !reply) return null;
  const first = describeMove(sanOf(after.fen, reply.pv[0] as string));
  return {
    kind: 'allowed-mate',
    text:
      mate === 1
        ? `سمحت لخصمك بكش مات في ${movesText(1)}: ${first}.`
        : `سمحت لخصمك بكش مات في ${movesText(mate)}، وأولها ${first}.`,
    focus: [kingOf(after, after.turn === 'w' ? 'b' : 'w')],
  };
}

function missedMate({ before, after, best, reply }: Facts): Explanation | null {
  const mate = provenMate(before, best);
  // ما زال عندك مات بعد نقلتك، فما فاتك
  const stillMating = reply !== null && 'mate' in reply.score && reply.score.mate < 0;
  if (mate === null || stillMating || after.isCheckmate) return null;
  const first = describeMove(sanOf(before.fen, best.pv[0] as string));
  return {
    kind: 'missed-mate',
    text:
      mate === 1
        ? `كان عندك كش مات في ${movesText(1)}: ${first}.`
        : `كان عندك كش مات في ${movesText(mate)}، وأولها ${first}.`,
    focus: [kingOf(after, after.turn)],
  };
}

function hungPiece({ after, reply, bestGain, playedGain }: Facts): Explanation | null {
  const capture = reply?.pv[0];
  if (!capture || playedGain === null || bestGain === null) return null;
  const lost = after.captured(capture);
  const taker = after.at(capture.slice(0, 2));
  const taken = after.after(capture);
  if (!lost || !taker || !taken || valueOf(lost) < PIECE) return null;
  if (taken.capturers(capture.slice(2, 4)).length > 0) return null;
  // خسارتها حقيقية: ما رجعت في خط المحرك، والأفضل كان ينقذها
  if (playedGain > 1 - valueOf(lost) || bestGain - playedGain < REAL_GAIN) return null;
  // المكسب الذي فاتك أكبر من القطعة، فهو السبب لا هي
  if (bestGain > -playedGain) return null;
  const take = by(taker, 'يقدر ياخذ', 'تقدر تاخذ') + by(lost, 'ه', 'ها');
  return {
    kind: 'hung-piece',
    text: `${yours(lost)} ${by(lost, 'مكشوف', 'مكشوفة')}. ${theirs(taker)} ${take}، وما عندك قطعة ترد.`,
    focus: [lost.square],
  };
}

/** ما فاتك هو السبب: فرق حقيقي، وأكبر مما خسرته نقلتك نفسها. */
const missedMore = ({ bestGain, playedGain }: Facts): boolean =>
  bestGain !== null &&
  playedGain !== null &&
  bestGain - playedGain >= REAL_GAIN &&
  bestGain >= -playedGain;

function missedCapture(facts: Facts): Explanation | null {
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
  return {
    kind: 'missed-capture',
    text: `${theirs(target)} ${by(target, 'كان', 'كانت')} بلا حماية، وتقدر ${by(target, 'تاخذه', 'تاخذها')} ${withPiece(taker)}.`,
    focus: [target.square],
  };
}

/** «بحصانك على d5». */
const withPiece = (piece: ScenePiece) => `ب${yours(piece)}`;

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

function missedFork(facts: Facts): Explanation | null {
  const { best, bestAfter, after, bestGain } = facts;
  const landed = landing(facts);
  if (!landed?.safe || landed.piece.kind === 'k' || bestGain === null) return null;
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
  if (!collects || bestGain < REAL_GAIN || !missedMore(facts)) return null;
  const focus = [first.square, second.square];
  if (!focus.every((square) => after.at(square)?.color === first.color)) return null;
  return {
    kind: 'missed-fork',
    text: `فاتتك شوكة: ${pieceName(piece)} إلى ${piece.square} ${by(piece, 'يهاجم', 'تهاجم')} ${theirs(first)} و${theirs(second)}.`,
    focus,
  };
}

function missedAttack(facts: Facts): Explanation | null {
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
  const attack = `تهجم ${by(target, 'عليه', 'عليها')}`;
  const end = runs
    ? by(target, 'ويضطر يهرب', 'وتضطر تهرب')
    : `وتكسب${by(target, 'ه', 'ها')}`;
  return {
    kind: 'missed-attack',
    text: `${theirs(target)}. لو نقلت ${pieceName(piece)} إلى ${piece.square}، ${attack} ${end}.`,
    focus: [target.square],
  };
}

const TEMPLATES = [allowedMate, missedMate, hungPiece, missedCapture, missedFork, missedAttack];

/** سبب الخطأ في جملة، أو null إذا لم يثبت سبب. لا يُستدعى لأفضل نقلة. */
export function explainMistake({ fenBefore, uci, before, after }: ExplainInput): Explanation | null {
  const [best] = before;
  const scene = new Scene(fenBefore);
  const played = scene.after(uci);
  const bestAfter = best?.pv[0] ? scene.after(best.pv[0]) : null;
  if (!best || !played || !bestAfter || best.pv[0] === uci) return null;
  const color = scene.turn;
  const reply = after[0] ?? null;
  const start = scene.balance(color);
  const gain = (from: Scene, pv: readonly string[]) => {
    const settled = settledBalance(from, pv, color);
    return settled === null ? null : settled - start;
  };
  const facts: Facts = {
    before: scene,
    after: played,
    uci,
    best,
    bestAfter,
    reply,
    bestGain: gain(scene, best.pv),
    playedGain: reply ? gain(played, reply.pv) : null,
  };
  for (const template of TEMPLATES) {
    const explanation = template(facts);
    if (explanation) return explanation;
  }
  return null;
}

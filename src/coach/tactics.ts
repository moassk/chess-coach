import { sanOf } from '../engine/replay';
import { afterEveryReply } from '../engine/replies';
import { Scene, valueOf, type ScenePiece } from '../engine/scene';
import { lostMore, PIECE, REAL_GAIN, type Facts } from './facts';
import type { MistakeReason } from './findings';

/**
 * نقلتك تسمح بضربة: أقوى رد للخصم يكسب 2 أو أكثر مهما رددت، والقالب يسمي كيف.
 * إثباتان معًا: خط المحرك بعد أن يهدأ (lostMore)، وتجربة كل ردودك القانونية على الرقعة.
 */
interface Blow {
  /** رد الخصم */
  uci: string;
  san: string;
  /** بعد نقلتك، والدور له */
  after: Scene;
  /** بعد رده، والدور لك */
  next: Scene;
  /** القطعة التي لعبها في مكانها الجديد */
  piece: ScenePiece;
  /** ميزانه الذي يعني أنه كسب 2 */
  needed: number;
  /** ما يأكله في نقلته الثانية في خط المحرك، في مكانه قبل الأكل */
  takes: { by: string; from: string; lost: ScenePiece } | null;
}

const SLIDERS = new Set(['q', 'r', 'b']);

/** أثبت من خط المحرك: كل ردودك على الرقعة تخسّرك، والأفضل لا يخسّر. */
const avoids = ({ bestGain }: Facts) => bestGain !== null && bestGain > -REAL_GAIN;

function blowOf(facts: Facts, isCause: (facts: Facts) => boolean): Blow | null {
  const { before, after, reply } = facts;
  const uci = reply?.pv[0];
  const next = uci && after.after(uci);
  if (!reply || !uci || !next || uci.length > 4 || !isCause(facts)) return null;
  const piece = next.at(uci.slice(2, 4));
  if (!piece || after.at(uci.slice(0, 2))?.kind !== piece.kind) return null;
  const color = after.turn;
  // مهما رددت يكسب 2 أو أكثر عن الموقف قبل نقلتك
  const needed = before.balance(color) + REAL_GAIN;
  if (!afterEveryReply(next, color, needed, null)) return null;
  const [, yours, second] = reply.pv;
  const last = yours && next.after(yours);
  const lost = last && second ? last.captured(second) : null;
  return {
    uci,
    san: sanOf(after.fen, uci),
    after,
    next,
    piece,
    needed,
    takes:
      lost && second && valueOf(lost) >= PIECE
        ? { by: second.slice(0, 2), from: originBefore(yours as string, lost), lost }
        : null,
  };
}

/** أين كانت القطعة قبل ردك: قد تكون تحركت فيه. */
const originBefore = (yours: string, lost: ScenePiece): string =>
  yours.slice(2, 4) === lost.square ? yours.slice(0, 2) : lost.square;

const attacks = (scene: Scene, from: string, target: ScenePiece): boolean =>
  scene.attackers(target.square, target.color === 'w' ? 'b' : 'w').some(({ square }) => square === from);

/** هدف حقيقي: ملك، أو أغلى من المهاجم، أو قطعة ما يحميها أحد. */
const isTarget = (scene: Scene, target: ScenePiece, attacker: ScenePiece): boolean =>
  target.kind === 'k' ||
  valueOf(target) > valueOf(attacker) ||
  (valueOf(target) >= PIECE && scene.attackers(target.square, target.color).length === 0);

/** شوكة: القطعة التي لعبها تهاجم قطعتين لك من مكان ما تقدر تكسبها فيه، ثم تاخذ وحدة منهما. */
function allowedFork({ uci, san, after, next, piece, takes, needed }: Blow): MistakeReason | null {
  if (piece.kind === 'k' || next.exchange(piece.square) > 0) return null;
  const targets = next
    .pieces(next.turn)
    .filter((target) => attacks(next, piece.square, target) && !attacks(after, uci.slice(0, 2), target))
    .filter((target) => isTarget(next, target, piece));
  const [first, second] = targets;
  if (!first || !second) return null;
  // ياخذ وحدة منهما في خط المحرك، أو مهما رددت على الرقعة
  const inLine = takes?.by === piece.square && targets.find(({ square }) => square === takes.from);
  const taken = inLine || (collects(next, piece, targets, needed) ? targets.find(({ kind }) => kind !== 'k') : null);
  if (!taken) return null;
  const other = targets.find((target) => target !== taken) as ScenePiece;
  const pair: [ScenePiece, ScenePiece] = other.kind === 'k' ? [other, taken] : [taken, other];
  return { kind: 'allowed-fork', san, piece, targets: pair, focus: pair.map(({ square }) => square) };
}

/** مهما رددت، القطعة نفسها تاخذ واحدًا من الأهداف ويبقى المكسب. */
function collects(
  next: Scene,
  piece: ScenePiece,
  targets: readonly ScenePiece[],
  needed: number,
): boolean {
  return next.replies().every((uci) => {
    const answered = next.after(uci);
    if (!answered || uci.slice(2, 4) === piece.square) return false;
    return targets.some(({ kind, square }) => {
      const at = square === uci.slice(0, 2) ? uci.slice(2, 4) : square;
      const capture = kind === 'k' ? null : answered.after(`${piece.square}${at}`);
      const target = answered.at(at);
      if (!capture || target?.kind !== kind) return false;
      return capture.balance(piece.color) - capture.exchange(at) >= needed;
    });
  });
}

/** هجوم مكشوف: القطعة التي لعبها فتحت خط قطعة وراها على قطعة لك أو ملكك. */
function discovered({ uci, san, after, next, piece, takes }: Blow): MistakeReason | null {
  if (!takes) return null;
  const from = uci.slice(0, 2);
  for (const attacker of next.pieces(after.turn)) {
    if (!SLIDERS.has(attacker.kind) || attacker.square === piece.square) continue;
    const opened = next
      .pieces(next.turn)
      .filter((target) => attacks(next, attacker.square, target) && !attacks(after, attacker.square, target))
      .filter((target) => isBetween(from, attacker.square, target.square));
    // ما انكشف هو الذي راح، ولو أخذته قطعة ثانية لأنه هرب إلى مربع تصله
    const hit = opened.find(({ square }) => takes.from === square);
    // أو القطعة التي لعبها هي التي تاخذ، لأنك مشغول بالخط المكشوف
    const busy = opened.find((target) => isTarget(next, target, attacker));
    if (hit) return { kind: 'discovered', san, attacker, target: hit, lost: hit, focus: [hit.square] };
    if (busy && takes.by === piece.square && takes.from !== busy.square) {
      const lost = { ...takes.lost, square: takes.from };
      return { kind: 'discovered', san, attacker, target: busy, lost, focus: [busy.square, lost.square] };
    }
  }
  return null;
}

/** ما وراء القطعة على خط المهاجم، إذا كانت هي أول ما يوقفه. */
function behind(scene: Scene, attacker: ScenePiece, target: ScenePiece): ScenePiece | null {
  const step = stepOf(attacker.square, target.square);
  if (!step || !SLIDERS.has(attacker.kind) || !attacks(scene, attacker.square, target)) return null;
  let square = target.square;
  for (;;) {
    square = shift(square, step);
    if (!square) return null;
    const piece = scene.at(square);
    if (piece) return piece;
  }
}

/** قطعتك مربوطة بملكك أو بقطعة أغلى من المهاجم، فما تقدر تهرب، ويأخذها. */
function pinned({ san, after, next, piece, takes }: Blow): MistakeReason | null {
  if (!takes) return null;
  const target = next.at(takes.from);
  // تحركت في ردك: ما كانت مربوطة، أو هي ما راحت
  if (!target || takes.lost.square !== takes.from || valueOf(target) < PIECE) return null;
  for (const pinner of next.pieces(after.turn)) {
    const back = behind(next, pinner, target);
    if (!back || back.color !== target.color || valueOf(back) <= valueOf(target)) continue;
    const absolute = back.kind === 'k';
    // بالملك: ما لها نقلة إلا على الخط نفسه. بغيره: خلفها أغلى من المهاجم وما يكفي حمايته
    if (!absolute && valueOf(back) <= valueOf(pinner)) continue;
    return { kind: 'pinned', san, piece: target, back, pinner, attacker: piece, focus: [target.square, back.square] };
  }
  return null;
}

/** قطعة تحمي شيئين: يأخذ الأول، وإذا ردت القطعة راح الثاني. */
function overloaded({ uci, after, next }: Blow): MistakeReason | null {
  const first = after.captured(uci);
  const square = uci.slice(2, 4);
  if (!first) return null;
  const guards = next.capturers(square);
  const [guard] = guards;
  if (!guard || guards.length > 1 || guard.kind === 'k') return null;
  // رد: صارت على مربع الأول، فما عاد تحمي الثاني. قبلها ما كان يكسبه
  const taken = next.after(`${guard.square}${square}`);
  if (!taken) return null;
  const second = after
    .pieces(next.turn)
    .filter((piece) => piece.kind !== 'k' && valueOf(piece) >= PIECE)
    .filter((piece) => piece.square !== square && piece.square !== guard.square)
    .filter((piece) => guardsPiece(after, guard, piece) && after.exchange(piece.square) < REAL_GAIN)
    .find((piece) => taken.exchange(piece.square) >= REAL_GAIN);
  if (!second) return null;
  return { kind: 'overloaded', guard, first, second, focus: [guard.square, first.square, second.square] };
}

const guardsPiece = (scene: Scene, guard: ScenePiece, piece: ScenePiece): boolean =>
  scene.attackers(piece.square, guard.color).some(({ square }) => square === guard.square);

/** كش يكسب قطعة: لازم ترد على الكش، وبعدها يأخذها. */
function checkWins({ san, next, takes }: Blow): MistakeReason | null {
  if (!next.isCheck || !takes) return null;
  const lost = next.at(takes.from);
  return lost && { kind: 'check-wins', san, lost, focus: [lost.square] };
}

/** بالأدق أولًا. null: يكسب، ولا يُعرف كيف باسمه. */
export function allowedBlow(facts: Facts, isCause: (facts: Facts) => boolean = lostMore): MistakeReason | null {
  const blow = blowOf(facts, isCause);
  if (!blow) return null;
  return (
    discovered(blow) ?? allowedFork(blow) ?? pinned(blow) ?? overloaded(blow) ?? checkWins(blow)
  );
}

/** «a1» و«h8» ← [1, 1]. null إذا ليسا على خط واحد. */
function stepOf(from: string, to: string): [number, number] | null {
  const [dx, dy] = [to.charCodeAt(0) - from.charCodeAt(0), Number(to[1]) - Number(from[1])];
  if (dx !== 0 && dy !== 0 && Math.abs(dx) !== Math.abs(dy)) return null;
  return [Math.sign(dx), Math.sign(dy)];
}

function shift(square: string, [dx, dy]: [number, number]): string {
  const [file, rank] = [square.charCodeAt(0) + dx, Number(square[1]) + dy];
  return file < 97 || file > 104 || rank < 1 || rank > 8 ? '' : `${String.fromCharCode(file)}${rank}`;
}

function isBetween(square: string, from: string, to: string): boolean {
  const step = stepOf(from, to);
  if (!step) return false;
  for (let at = shift(from, step); at && at !== to; at = shift(at, step)) if (at === square) return true;
  return false;
}

/** الضربة نفسها إذا عوّض خط المحرك شيئًا في آخره: الإثبات كل ردودك القانونية وحدها. */
export const blowOnBoard = (facts: Facts): MistakeReason | null => allowedBlow(facts, avoids);

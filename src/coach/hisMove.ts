import { Scene, valueOf, type ScenePiece } from '../engine/scene';
import type { PositionLines } from '../engine/stockfish/lines';
import { LIMITS } from './classify';
import { follow, PIECE, REAL_GAIN } from './facts';
import type { HisMove, MateThreat, Threat, ThreatCost } from './findings';
import { mateThreats, threatenedPieces, type Mate, type Threatened } from './threats';
import { winChance } from './winChance';

/** نقلة الخصم، والموقف بعدها والدور لك. */
export interface HisMoveInput {
  /** الموقف قبل نقلته */
  fenBefore: string;
  uci: string;
  /** نقلتك قبلها. null إذا بدأ هو */
  yours: { fenBefore: string; uci: string } | null;
  /** تحليل الموقف الآن */
  now: PositionLines;
  /** تحليل الموقف نفسه لو مرّرت دورك. null: لم يُطلب، أو أنت في كش */
  ifPass: PositionLines | null;
}

interface Scenes {
  was: Scene;
  now: Scene;
  /** لو مرّرت دورك: ماذا يقدر ياخذ. null في الكش */
  idle: Scene | null;
  from: string;
  to: string;
}

function scenesOf({ fenBefore, uci }: Pick<HisMoveInput, 'fenBefore' | 'uci'>): Scenes {
  const was = new Scene(fenBefore);
  const now = was.after(uci);
  if (!now) throw new Error(`نقلة غير قانونية: ${uci} في ${fenBefore}`);
  return { was, now, idle: now.pass(), from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

/** قطعك التي صار يقدر يكسبها بنقلته، على الرقعة وحدها. المحرك يؤكد بعدها. */
function newlyThreatened({ was, now }: Pick<Scenes, 'was' | 'now'>): ScenePiece[] {
  return threatenedPieces(now)
    .map(({ piece }) => piece)
    .filter(({ square }) => was.exchange(square) < REAL_GAIN);
}

/**
 * الموقف الذي يحتاج المدرب تحليله «لو مرّرت دورك»، أو null إذا لا يحتاجه.
 * يحتاجه لتأكيد تهديد ظهر على الرقعة، أو للقول إن النقلة هادية. وتهديد الكش مات تثبته الرقعة.
 */
export function passPosition(input: Pick<HisMoveInput, 'fenBefore' | 'uci' | 'yours'>): string | null {
  const scenes = scenesOf(input);
  if (!scenes.idle || scenes.idle.matesInOne) return null;
  const needed = newlyThreatened(scenes).length > 0 || !boardFact(scenes, input.yours);
  return needed ? scenes.idle.fen : null;
}

/**
 * ما تخسره وتاخذه على المربع نفسه إذا أكل، من الرقعة لا من خط المحرك:
 * المحرك قد يلعب نقلة ثانية قبل أن يرد، فلا نقول «وما تاخذ شي» وعندك رد.
 * null: التبادل لا يخسّرك.
 */
function costOf(idle: Scene, capture: string): ThreatCost | null {
  const square = capture.slice(2, 4);
  const lose = idle.at(square);
  const attacker = idle.at(capture.slice(0, 2));
  const taken = idle.after(capture);
  if (!lose || !attacker || !taken) return null;
  if (taken.capturers(square).length === 0) return { lose, take: null };
  const retaker = taken.retaker(square);
  const settled = retaker && taken.after(`${retaker.square}${square}`)?.exchange(square) === 0;
  // عندك رد يخسّرك، أو التبادل يكمل بعد ردك
  if (!settled) return 'more';
  return valueOf(lose) - valueOf(attacker) >= REAL_GAIN ? { lose, take: attacker } : null;
}

/**
 * المحرك يؤكد التهديد: لو مرّرت دورك يبدأ بأكل واحدة من هذه القطع، وتنقص فرصتك 10% أو أكثر،
 * والخط كله بعد أن يهدأ يخسّرك 2 أو أكثر.
 */
function confirmedCapture(
  idle: Scene,
  targets: readonly ScenePiece[],
  [best]: PositionLines,
  ifPass: PositionLines | null,
): { capture: string; target: ScenePiece } | null {
  const [punish] = ifPass ?? [];
  const capture = punish?.pv[0];
  const target = targets.find(({ square }) => square === capture?.slice(2, 4));
  if (!best || !punish || !capture || !target) return null;
  if (winChance(best.score) - (100 - winChance(punish.score)) < LIMITS.mistake) return null;
  const { gain } = follow(idle, punish.pv, idle.turn, idle.balance(idle.turn));
  return gain !== null && gain >= REAL_GAIN ? { capture, target } : null;
}

/**
 * كل قطعك المهددة الآن، جديدًا كان التهديد أو قديمًا. التي يأخذها المحرك أولًا.
 * فارغة إذا لم يؤكدها المحرك.
 */
export function confirmedThreats(
  position: Scene,
  now: PositionLines,
  ifPass: PositionLines | null,
): Threatened[] {
  const threats = threatenedPieces(position);
  const idle = position.pass();
  const targets = threats.map(({ piece }) => piece);
  const confirmed = idle && confirmedCapture(idle, targets, now, ifPass);
  if (!confirmed) return [];
  const isFirst = ({ piece }: Threatened) => piece.square === confirmed.target.square;
  const attacker = idle.at(confirmed.capture.slice(0, 2));
  return threats
    .map((threat) => (isFirst(threat) && attacker ? { ...threat, attacker } : threat))
    .sort((a, b) => Number(isFirst(b)) - Number(isFirst(a)));
}

/** كل ما يهددك به الخصم الآن. */
export interface Danger {
  mates: Mate[];
  /** mates تبدأ كش مات في نقلتين، لا في نقلة */
  deep?: true;
  /** يؤكدها المحرك */
  pieces: Threatened[];
  /**
   * لا تهديد: فُحصت القطع والمات معًا، وتمرير دورك لا يكلّفك في المحرك. عندها فقط نقول «ما فيه تهديد
   * عليك». وبدونها وبدون تهديد مؤكد لا ننفي ولا نثبت.
   */
  none: boolean;
}

export function dangerOf(
  position: Scene,
  now: PositionLines,
  ifPass: PositionLines | null,
): Danger {
  const mates = mateThreats(position);
  const pieces = confirmedThreats(position, now, ifPass);
  const [best] = now;
  const [free] = ifPass ?? [];
  const isFree =
    best !== undefined &&
    free !== undefined &&
    !('mate' in free.score && free.score.mate > 0) &&
    winChance(best.score) - (100 - winChance(free.score)) < LIMITS.mistake;
  return { mates, pieces, none: isFree && mates.length + threatenedPieces(position).length === 0 };
}

/** تهديد جديد على قطعة، يؤكده المحرك. */
function findThreat(scenes: Scenes, { now: lines, ifPass }: HisMoveInput): Threat | null {
  const { now, idle, to } = scenes;
  const targets = newlyThreatened(scenes);
  const confirmed = idle && confirmedCapture(idle, targets, lines, ifPass);
  if (!confirmed) return null;
  const { capture, target } = confirmed;
  const attacker = idle.at(capture.slice(0, 2));
  const moved = now.at(to);
  // الأكل على المربع نفسه يخسّرك أيضًا
  const cost = costOf(idle, capture);
  if (!attacker || !moved || !cost) return null;
  return { kind: 'threat', moved, attacker, target, targets, cost, focus: [target.square] };
}

/** ما حصل على الرقعة فعلًا، بلا محرك. */
function boardFact(scenes: Scenes, yours: HisMoveInput['yours']): HisMove | null {
  const { was, now, from, to } = scenes;
  const moved = now.at(to);
  const lost = was.captured(`${from}${to}`);
  if (!moved) return null;
  if (lost) {
    const back = yours !== null && yours.uci.slice(2, 4) === to && isCapture(yours);
    return {
      kind: 'took',
      lost,
      taker: moved,
      canRetake: now.retaker(to) !== null,
      back,
      check: now.isCheck,
      threat: null,
      focus: [to],
    };
  }
  if (now.isCheck) {
    const king = now.pieces(now.turn).find(({ kind }) => kind === 'k');
    const [by] = king ? now.attackers(king.square, moved.color) : [];
    return by && king ? { kind: 'checked', by, focus: [king.square] } : null;
  }
  if (moved.kind === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
    return { kind: 'he-castled', focus: [to] };
  }
  // كنت تقدر تكسبها، والآن لا أحد يكسب منها شيئًا
  const threatened = (was.pass()?.exchange(from) ?? 0) >= REAL_GAIN && valueOf(moved) >= PIECE;
  if (threatened && moved.kind !== 'k' && now.exchange(to) === 0) {
    return { kind: 'escaped', piece: moved, from, focus: [to] };
  }
  if (isFirstMove(moved, from)) return { kind: 'he-developed', piece: moved, focus: [to] };
  return null;
}

const isCapture = ({ fenBefore, uci }: { fenBefore: string; uci: string }) =>
  new Scene(fenBefore).captured(uci) !== null;

/** حصان أو فيل طلع من مكانه في بداية المباراة. */
export function isFirstMove({ kind, color }: ScenePiece, from: string): boolean {
  const files = { n: 'bg', b: 'cf' }[kind as string] ?? '';
  return files.includes(from.charAt(0)) && from.charAt(1) === (color === 'w' ? '1' : '8');
}

/** فرصتك أقل من هذا: الموقف خسران، فلا نقول عن أي نقلة إنها هادية. */
const LOST = 20;

/**
 * لا يقدر يكسب منك شيئًا، ولا بيدقًا، على الرقعة ولا في خط المحرك. وتمرير دورك ليس خطأ.
 * والقطعة التي لعبها لا تهاجم قطعة لك، حتى لو كانت محمية.
 */
function quiet({ now, idle, to }: Scenes, { now: lines, ifPass }: HisMoveInput): HisMove | null {
  const [best] = lines;
  const [free] = ifPass ?? [];
  if (!idle || !best || !free || 'mate' in free.score || winChance(best.score) < LOST) return null;
  const attacked = now.pieces(now.turn).some((piece) => {
    if (piece.kind === 'k') return false;
    const attackers = now.attackers(piece.square, idle.turn);
    const byMoved = valueOf(piece) >= PIECE && attackers.some(({ square }) => square === to);
    return byMoved || idle.exchange(piece.square) > 0;
  });
  if (attacked) return null;
  const drop = winChance(best.score) - (100 - winChance(free.score));
  const { gain } = follow(idle, free.pv, idle.turn, idle.balance(idle.turn));
  return drop < LIMITS.mistake && gain !== null && gain <= 0 ? { kind: 'quiet', focus: [] } : null;
}

/** جديدًا كان أو من قبل: ما زال أهم شيء على الرقعة. */
function findMateThreat({ now }: Scenes): MateThreat | null {
  const threats = mateThreats(now);
  const [first] = threats;
  return first ? { kind: 'mate-threat', threats, focus: [first.attacker.square, first.to] } : null;
}

/**
 * أهم ما نثبته عن نقلته، بالأولوية. unclear إذا لم يثبت شيء. تهديد الكش مات يسبق كل شيء.
 * الأكل يسبق التهديد، لأن الرد عليه أوضح. ويُذكر التهديد معه إذا لم تقدر ترد.
 */
export function readHisMove(input: HisMoveInput): HisMove {
  const scenes = scenesOf(input);
  const mate = findMateThreat(scenes);
  if (mate) return mate;
  const threat = findThreat(scenes, input);
  const fact = boardFact(scenes, input.yours);
  if (fact?.kind === 'took') return { ...fact, threat: fact.canRetake ? null : threat };
  return threat ?? fact ?? quiet(scenes, input) ?? { kind: 'unclear', focus: [] };
}

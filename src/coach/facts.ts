import { Scene, valueOf, type ScenePiece } from '../engine/scene';
import type { EngineLine, PositionLines } from '../engine/stockfish/lines';

/** نقلة وتحليل الموقف قبلها وبعدها. */
export interface MoveLines {
  fenBefore: string;
  uci: string;
  /** تحليل الموقف قبل النقلة، وبعدها */
  before: PositionLines;
  after: PositionLines;
}

/** أقل قطعة نتكلم عنها. البيدق له قالباه في pawns.ts، بعد كل الأسباب الأكبر. */
export const PIECE = 3;
/** أقل فرق بالبيادق يثبت أن السبب مادي فعلًا، لا تبادل متكافئ. */
export const REAL_GAIN = 2;

/** ما حصل في خط المحرك من أكل، من جهة لون واحد. */
export interface LineStory {
  /**
   * تغيّر ميزان قطعي عن الموقف قبل النقلة، في آخر نقطة هادية.
   * النقطة الهادية: النقلة التالية معروفة وليست أكلًا ولا ترقية. null إذا لم يهدأ الخط أبدًا،
   * لأن خطًا ينقطع في نص التبادل لا يثبت شيئًا.
   */
  gain: number | null;
  /** ما أكلته أنا وما أكله الخصم قبل آخر نقطة هادية. المربع هو مكان القطعة في أول الخط */
  won: ScenePiece[];
  lost: ScenePiece[];
  /** رقم النقلة في الخط التي أُكلت فيها كل قطعة من won وlost. صفر هي أول نقلة */
  takenAt: ReadonlyMap<string, number>;
  /** والمربع الذي أُكلت عليه: قد تكون تحركت قبلها */
  takenOn: ReadonlyMap<string, string>;
}

/** كل ما تحتاجه القوالب، محسوب مرة. */
export interface Facts {
  before: Scene;
  after: Scene;
  uci: string;
  best: EngineLine;
  /** الموقف بعد أفضل نقلة */
  bestAfter: Scene;
  /** أفضل رد للخصم على النقلة الملعوبة. null إذا انتهت المباراة */
  reply: EngineLine | null;
  /** ردوده في المحرك، الأفضل أولًا */
  replies: PositionLines;
  bestStory: LineStory;
  playedStory: LineStory;
  /** اختصار: كم يتغير ميزان قطعي بعد أن يهدأ خط الأفضل، وخط النقلة الملعوبة */
  bestGain: number | null;
  playedGain: number | null;
}

const NOTHING: LineStory = { gain: null, won: [], lost: [], takenAt: new Map(), takenOn: new Map() };

/** التبييت ينقل القلعة أيضًا: «e1g1» تنقل h1 إلى f1. */
function castledRook(scene: Scene, from: string, to: string): [from: string, to: string] | null {
  if (scene.at(from)?.kind !== 'k') return null;
  const rank = from.charAt(1);
  if (from.charAt(0) !== 'e') return null;
  if (to.charAt(0) === 'g') return [`h${rank}`, `f${rank}`];
  return to.charAt(0) === 'c' ? [`a${rank}`, `d${rank}`] : null;
}

/** يمشي مع خط المحرك على الرقعة ويسجل كل أكل. base هو الميزان قبل نقلة اللاعب. */
export function follow(
  start: Scene,
  pv: readonly string[],
  color: 'w' | 'b',
  base: number,
): LineStory {
  // أين كانت كل قطعة في أول الخط، لأن الجملة تتكلم عن الرقعة التي يشوفها اللاعب
  const origins = new Map<string, string>();
  const originOf = (square: string) => origins.get(square) ?? square;
  const move = (from: string, to: string) => {
    const origin = originOf(from);
    origins.delete(from);
    origins.set(to, origin);
  };
  const story: LineStory = { ...NOTHING };
  const won: ScenePiece[] = [];
  const lost: ScenePiece[] = [];
  const takenAt = new Map<string, number>();
  const takenOn = new Map<string, string>();
  let scene = start;
  for (const [index, uci] of pv.entries()) {
    const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
    const captured = scene.captured(uci);
    const promotes = uci.length > 4;
    if (!captured && !promotes) {
      story.gain = scene.balance(color) - base;
      story.won = [...won];
      story.lost = [...lost];
    }
    const next = scene.after(uci);
    if (!next) return NOTHING;
    if (captured) {
      const piece = { ...captured, square: originOf(captured.square) };
      (captured.color === color ? lost : won).push(piece);
      takenAt.set(piece.square, index);
      takenOn.set(piece.square, captured.square);
      origins.delete(captured.square);
    }
    const rook = castledRook(scene, from, to);
    move(from, to);
    if (rook) move(...rook);
    scene = next;
  }
  return { ...story, takenAt, takenOn };
}

/** null إذا كانت النقلة هي الأفضل، أو فيها ما لا يُلعب على الرقعة. */
export function factsOf({ fenBefore, uci, before, after }: MoveLines): Facts | null {
  const [best] = before;
  const scene = new Scene(fenBefore);
  const played = scene.after(uci);
  const bestAfter = best?.pv[0] ? scene.after(best.pv[0]) : null;
  if (!best || !played || !bestAfter || best.pv[0] === uci) return null;
  const color = scene.turn;
  const reply = after[0] ?? null;
  const base = scene.balance(color);
  const bestStory = follow(scene, best.pv, color, base);
  const playedStory = reply ? follow(played, reply.pv, color, base) : NOTHING;
  return {
    before: scene,
    after: played,
    uci,
    best,
    bestAfter,
    reply,
    replies: after,
    bestStory,
    playedStory,
    bestGain: bestStory.gain,
    playedGain: playedStory.gain,
  };
}

/** نقلتك خسّرتك قطعًا كان الأفضل يحفظها، وهذه الخسارة أكبر من أي مكسب فاتك. */
export const lostMore = ({
  bestGain,
  playedGain,
}: Pick<Facts, 'bestGain' | 'playedGain'>): boolean =>
  bestGain !== null &&
  playedGain !== null &&
  playedGain <= -REAL_GAIN &&
  bestGain - playedGain >= REAL_GAIN &&
  bestGain <= -playedGain;

/** ما فاتك هو السبب: فرق حقيقي، وأكبر مما خسرته نقلتك نفسها. */
export const missedMore = ({ bestGain, playedGain }: Facts): boolean =>
  bestGain !== null &&
  playedGain !== null &&
  bestGain >= REAL_GAIN &&
  bestGain - playedGain >= REAL_GAIN &&
  bestGain >= -playedGain;

/** أبعد نقلة في خط المحرك نصدّق فيها اسم القطعة: ثالث نقلة لك. بعدها للخصم طرق كثيرة. */
export const NAMED_WITHIN = 4;

/** المتبادل بالتساوي ليس مكسبًا ولا خسارة: وزير بوزير يُلغى، والباقي هو الفرق. */
export function withoutTrades({ won, lost }: LineStory): Pick<LineStory, 'won' | 'lost'> {
  const left = [...lost];
  const gained = won.filter((piece) => {
    const equal = left.findIndex((other) => valueOf(other) === valueOf(piece));
    if (equal >= 0) left.splice(equal, 1);
    return equal < 0;
  });
  return { won: gained, lost: left };
}

/** القطعة ما زالت على الرقعة التي يشوفها اللاعب، ولم ياخذها هو بنقلته. */
export function isStillThere({ before, after }: Facts, { square, kind, color }: ScenePiece): boolean {
  const now = after.at(square);
  return before.at(square)?.kind === kind && now?.kind === kind && now.color === color;
}

/** القطع نفسها في الخطين بعد أن يهدآ، ولا كش مات في الحساب: الفرق في الموقف وحده. */
export const isPassive = ({ best, reply, bestGain, playedGain }: Facts): boolean =>
  bestGain !== null &&
  bestGain === playedGain &&
  !('mate' in best.score) &&
  reply !== null &&
  !('mate' in reply.score);

export const mostValuable = (pieces: readonly ScenePiece[]): ScenePiece | null =>
  [...pieces].sort((a, b) => valueOf(b) - valueOf(a))[0] ?? null;

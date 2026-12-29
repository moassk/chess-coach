import { Game, type Step } from '../../engine/game';
import { Scene, type ScenePiece } from '../../engine/scene';
import { follow, REAL_GAIN } from '../facts';
import { by, mine, mineName, yourName, yours } from '../pieceText';
import type { TalkGame } from './game';
import { moveBenefits } from './benefit';
import { moveAt } from './moveTalk';

/** جهتا المراجعة: ما لُعب، وما كان أفضل منه. */
export type TalkSide = 'played' | 'best';

/** نقلة واحدة في «ورّني وش يصير»: الرقعة بعدها، وسهمها، وجملتها، ونص زرها. */
export interface ShowStep {
  /** الموقف بعد النقلة */
  fen: string;
  uci: string;
  /** القطع التي تحركت، لتنزلق إلى مكانها */
  steps: readonly Step[];
  /** نقلتك أنت، أو نقلة المدرب */
  isYours: boolean;
  text: string;
  /** «بيدقي ياخذ» */
  short: string;
  /** صار يهددها من مكانه الجديد. لها سهم ثانٍ وإطار */
  threat: string | null;
  /** الملك الذي في كش */
  check: string | null;
}

/** بين هذين، إلا إذا انتهت المباراة قبلها. */
const LEAST_STEPS = 2;
const MOST_STEPS = 4;

const PROMOTED: Record<string, string> = { q: 'وزير', r: 'قلعة', b: 'فيل', n: 'حصان' };

/** «حصانك الثاني على f3»: أُكل مثلها قبلها. البيادق كثيرة، فلا ثاني لها. */
function named(piece: ScenePiece, isYours: boolean, taken: readonly ScenePiece[]): string {
  const isSecond = taken.some(({ kind, color }) => kind === piece.kind && color === piece.color);
  if (!isSecond || piece.kind === 'p' || piece.kind === 'q') return isYours ? yours(piece) : mine(piece);
  const name = isYours ? yourName(piece) : mineName(piece);
  return `${name} ${by(piece, 'الثاني', 'الثانية')} على ${piece.square}`;
}

interface Described {
  text: string;
  short: string;
  threat: string | null;
}

/** ما فعلته النقلة، كله من الرقعة. taken ما أُكل قبلها في الخط، وlastTaken مربع آخر أكل قبلها مباشرة. */
function describe(
  before: Scene,
  after: Scene,
  uci: string,
  isYours: boolean,
  taken: readonly ScenePiece[],
  lastTaken: string | null,
): Described {
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  const piece = before.at(from) as ScenePiece;
  const name = isYours ? yourName(piece) : mineName(piece);
  const verb = (masculine: string, feminine: string) => by(piece, masculine, feminine);
  const target = before.captured(uci);
  const isCastling = piece.kind === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) > 1;

  let [text, short] = [`${name} ${verb('يروح', 'تروح')} إلى ${to}`, `${name} إلى ${to}`];
  if (isCastling) {
    const side = to.startsWith('g') ? 'قصير' : 'طويل';
    [text, short] = isYours ? [`تبيّت ${side}`, 'تبيّت'] : [`أبيّت ${side}`, 'أبيّت'];
  } else if (target) {
    const back = lastTaken === to ? verb('يرد وياخذ', 'ترد وتاخذ') : verb('ياخذ', 'تاخذ');
    text = `${name} ${back} ${named(target, !isYours, taken)}`;
    short = `${name} ${verb('ياخذ', 'تاخذ')}`;
  }
  if (uci.length > 4) {
    const promoted = PROMOTED[uci.charAt(4)] ?? 'وزير';
    text = target ? `${text}، ويترقى ${promoted}` : `${name} يوصل ${to} ويترقى ${promoted}`;
    short = 'يترقى';
  }
  if (after.isCheckmate) return { text: `${text}، كش مات.`, short: 'كش مات', threat: null };
  if (after.isCheck) return { text: `${text}، كش.`, short: target ? short : `${name} ${verb('يكش', 'تكش')}`, threat: null };

  const benefits = moveBenefits(before, uci, null);
  if (benefits.some(({ kind }) => kind === 'threatens-mate')) {
    return { text: `${text}، ${verb('ويهدد', 'وتهدد')} بكش مات.`, short, threat: null };
  }
  const found = benefits.find((benefit) => benefit.kind === 'threatens');
  if (found?.kind !== 'threatens') return { text: `${text}.`, short, threat: null };
  const next = named(found.target, !isYours, target ? [...taken, target] : taken);
  return {
    text: `${text}، ${verb('وصار يهدد', 'وصارت تهدد')} ${next}.`,
    short,
    threat: found.target.square,
  };
}

/**
 * كم نقلة من الخط تُعرض. تقف عند أول نقلة ظهر فيها المكسب الذي ينتهي إليه الخط بعد أن يهدأ: بدون المقارنة به
 * قد نقف في نص تبادل ونقول عكس الحقيقة. وبلا مكسب: أبعد نقلة ليست في نص أكل.
 */
function stopAt(gains: readonly number[], calm: readonly boolean[], settled: number | null): number {
  if (settled !== null && Math.abs(settled) >= REAL_GAIN) {
    const clear = gains.findIndex(
      (gain, i) => i + 1 >= LEAST_STEPS && gain * settled > 0 && Math.abs(gain) >= REAL_GAIN,
    );
    if (clear >= 0) return clear + 1;
  }
  const last = calm.lastIndexOf(true) + 1;
  return last >= LEAST_STEPS ? last : gains.length;
}

/** انتهت المباراة بهذه النقلة، مثل تعادل بنقص القطع. المحرك يعطي خطًا بعدها، ولا شيء يُلعب. */
const isOver = ({ review }: TalkGame, ply: number) =>
  ply === review.moves.length - 1 && new Game(review.moves.map(({ uci }) => uci)).position.outcome !== null;

/**
 * «ورّني وش يصير»: خط المحرك لما هو معروض، نقلة نقلة. من موقفك بعد نقلتك، أو من الموقف الذي قبلها وأولها الأفضل.
 * من نقلتين إلى أربع، إلا إذا انتهت المباراة قبلها. فارغة إذا لا يوجد خط.
 */
export function showSteps(game: TalkGame, ply: number, side: TalkSide): ShowStep[] {
  const { fenBefore, fenAfter } = moveAt(game, ply);
  if (side === 'played' && isOver(game, ply)) return [];
  const start = side === 'played' ? fenAfter : fenBefore;
  const pv = game.lines[side === 'played' ? ply + 1 : ply]?.[0]?.pv ?? [];
  // الميزان قبل النقلة، فما أكلته نقلتك نفسها محسوب
  const base = new Scene(fenBefore).balance(game.player);
  const settled = follow(new Scene(start), pv, game.player, base).gain;
  const shown: ShowStep[] = [];
  const gains: number[] = [];
  const calm: boolean[] = [];
  const taken: ScenePiece[] = [];
  let scene = new Scene(start);
  let lastTaken = side === 'played' ? (new Scene(fenBefore).captured(moveAt(game, ply).uci)?.square ?? null) : null;
  for (const [i, uci] of pv.slice(0, MOST_STEPS).entries()) {
    const after = scene.after(uci);
    if (!after) break;
    const isYours = scene.turn === game.player;
    const told = describe(scene, after, uci, isYours, taken, lastTaken);
    const target = scene.captured(uci);
    if (target) taken.push(target);
    lastTaken = target ? uci.slice(2, 4) : null;
    const { position } = new Game([uci], scene.fen);
    shown.push({ fen: after.fen, uci, steps: position.lastSteps, isYours, ...told, check: position.checkedKing });
    const next = pv[i + 1];
    gains.push(after.balance(game.player) - base);
    calm.push(!next || (after.captured(next) === null && next.length < 5));
    if (position.outcome) return shown;
    scene = after;
  }
  return shown.slice(0, stopAt(gains, calm, settled));
}

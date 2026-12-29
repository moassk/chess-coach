import { Game } from '../engine/game';
import { replay, sanOf, type ReplayedMove } from '../engine/replay';
import { Scene, valueOf } from '../engine/scene';
import type { PositionLines, Score } from '../engine/stockfish/lines';
import { factsOf, type MoveLines } from './facts';
import type { AnalyzedMove, MoveLabel } from './moves';
import { winChance } from './winChance';

/** حدود التصنيف بالنقاط المئوية من فرصة الفوز. الجدول في DESIGN.md. */
export const LIMITS = {
  /** أقل من weak: جيد. أقل من mistake: ضعيفة. أقل من blunder: خطأ */
  weak: 5,
  mistake: 10,
  blunder: 20,
  /** «رائع»: البديل أضعف بهذا أو أكثر، وفرصتك قبلها أقل من great.below */
  great: { gap: 10, below: 97 },
  /** «فرصة ضائعة»: خسارة خصمك قبلها، وخسارتك، وما بقي لك بعدها */
  miss: { theirLoss: 10, myLoss: 10, left: 40 },
  /** «سلّمت»: خسارتك بالبيادق وفرقها عن الأفضل، ونزول التقييم بمئة جزء من البيدق. والخطأ الكبير.
   *  winning: لا تُطبَّق إذا كانت فرصتك هذه أو أكثر قبل النقلة وبعدها */
  gaveAway: { lost: 3, worse: 3, drop: 250, blunder: 5, winning: 90 },
} as const;

export interface MoveFacts {
  isBest: boolean;
  givesMate: boolean;
  /** كم نقصت فرصة فوزي */
  loss: number;
  /** كم نقصت فرصة خصمي في نقلته قبلها. صفر في أول نقلة */
  theirLoss: number;
  chanceBefore: number;
  chanceAfter: number;
  /** فرق الأفضل عن البديل الثاني. null إذا لا يوجد بديل */
  gap: number | null;
  /** أكل واضح: isPlainCapture */
  plainCapture: boolean;
  /** رد على كش، وليست هي نفسها كشًا (isCheckEscape): الخيارات قليلة، فإيجادها ليس رائعًا */
  escapesCheck: boolean;
  /** كان عندك كش مات في نقلة ولعبت غيره */
  missedMate: boolean;
}

export function labelOf(facts: MoveFacts): MoveLabel {
  const { isBest, givesMate, loss, theirLoss, chanceBefore, chanceAfter, gap } = facts;
  if (givesMate) return 'best';
  // حتى لو لم تنقص فرصتك: كانت المباراة تنتهي هنا
  if (facts.missedMate) return 'miss';
  if (isBest) {
    const { gap: needed, below } = LIMITS.great;
    const forced = facts.plainCapture || facts.escapesCheck;
    const great = gap !== null && gap >= needed && !forced && chanceBefore < below;
    return great ? 'great' : 'best';
  }
  const { miss } = LIMITS;
  if (theirLoss >= miss.theirLoss && loss >= miss.myLoss && chanceAfter >= miss.left) return 'miss';
  if (loss < LIMITS.weak) return 'good';
  if (loss < LIMITS.mistake) return 'weak';
  return loss < LIMITS.blunder ? 'mistake' : 'blunder';
}

/** كش المات أكبر من أي تقييم. */
const MATE_CP = 100_000;
const cpOf = (score: Score) => ('mate' in score ? Math.sign(score.mate) * MATE_CP : score.cp);

/**
 * نقلة تسلّم المباراة أو قطعة وفرصتك ما تنزل، لأنها كانت قريبة من صفر أصلًا. null: ليست منها.
 * - سمحت بكش مات في نقلة، والمات لم يكن قادمًا مهما لعبت.
 * - راحت قطعة بعد أن يهدأ خط المحرك، والأفضل يحفظها، والتقييم نزل بيدقين ونصف أو أكثر. الشرطان معًا:
 *   فرق القطع وحده يظلم نقلات سليمة، مثل تضحية لها مقابل.
 * - ولا تُحسب القطعة وأنت فائز بوضوح وبقيت كذلك. بقرار المستخدم: أغلبها هناك لا يؤكده محرك أعمق.
 */
export function givesAway(input: MoveLines): 'mistake' | 'blunder' | null {
  const [best] = input.before;
  const [reply] = input.after;
  if (!best || !reply) return null;
  const isMatedAnyway = 'mate' in best.score && best.score.mate < 0;
  const allowsMate = 'mate' in reply.score && reply.score.mate === 1;
  if (allowsMate && !isMatedAnyway) return 'blunder';
  const { lost, worse, drop, blunder, winning } = LIMITS.gaveAway;
  if (winChance(best.score) >= winning && 100 - winChance(reply.score) >= winning) return null;
  if (cpOf(best.score) + cpOf(reply.score) < drop) return null;
  const { bestGain = null, playedGain = null } = factsOf(input) ?? {};
  if (bestGain === null || playedGain === null) return null;
  if (playedGain > -lost || bestGain - playedGain < worse) return null;
  return playedGain <= -blunder ? 'blunder' : 'mistake';
}

/**
 * أكل لا يحتاج تفكيرًا: قطعة لا يحميها أحد، أو أغلى من الآكل أو تساويه،
 * أو أكل على المربع الذي أكل عليه الخصم للتو.
 */
export function isPlainCapture(move: ReplayedMove, previous: ReplayedMove | undefined): boolean {
  const scene = new Scene(move.fenBefore);
  const target = scene.captured(move.uci);
  const taker = scene.at(move.uci.slice(0, 2));
  if (!target || !taker) return false;
  if (valueOf(target) >= valueOf(taker)) return true;
  const square = move.uci.slice(2, 4);
  const answersCapture =
    previous !== undefined &&
    previous.uci.slice(2, 4) === square &&
    new Scene(previous.fenBefore).captured(previous.uci) !== null;
  return answersCapture || new Scene(move.fenAfter).capturers(square).length === 0;
}

/** أفضل خط يعطي كش مات في نقلة، وهو مات فعلًا على الرقعة. */
export function hasMateInOne(fen: string, [best]: PositionLines): boolean {
  const uci = best?.pv[0];
  if (!uci || !('mate' in best.score) || best.score.mate !== 1) return false;
  return new Scene(fen).after(uci)?.isCheckmate ?? false;
}

/** رد على كش بلا كش مقابله. */
export const isCheckEscape = ({ fenBefore, fenAfter }: ReplayedMove): boolean =>
  new Scene(fenBefore).isCheck && !new Scene(fenAfter).isCheck;

/** فرصة صاحب الدور بعد آخر نقلة. المات خسارة له، وأي نهاية ثانية على الرقعة تعادل. */
function finalChance(moves: readonly string[], lines: PositionLines, startFen?: string): number {
  const { outcome } = new Game(moves, startFen).position;
  if (outcome) return outcome.winner === null ? 50 : 0;
  // استسلام: الموقف نفسه له تقييم
  return chanceOf(lines);
}

function chanceOf(lines: PositionLines): number {
  const [best] = lines;
  if (!best) throw new Error('موقف بدون تحليل');
  return winChance(best.score);
}

/** حكم على نقلة وحدها أثناء اللعب، بحساب classifyGame نفسه وحدوده. */
export interface Verdict {
  loss: number;
  /** جيد أو أفضل. المدح لا يظهر بدونها */
  good: boolean;
  /** خطأ أو أكبر */
  bad: boolean;
}

export function judgeMove(
  { fenBefore, uci, before, after }: MoveLines,
): Verdict {
  const played = new Scene(fenBefore).after(uci);
  if (!played) throw new Error(`نقلة غير قانونية: ${uci} في ${fenBefore}`);
  const isBest = before[0]?.pv[0] === uci || played.isCheckmate;
  // بلا خطوط ولا مات: جمود
  const chanceAfter = after.length === 0 ? 50 : 100 - chanceOf(after);
  const loss = isBest ? 0 : Math.max(0, chanceOf(before) - chanceAfter);
  const missedMate = !played.isCheckmate && hasMateInOne(fenBefore, before);
  const isBad = loss >= LIMITS.mistake || missedMate;
  const gave = !isBest && !isBad && givesAway({ fenBefore, uci, before, after }) !== null;
  return {
    loss,
    good: loss < LIMITS.weak && !missedMate && !gave,
    bad: isBad || gave,
  };
}

/**
 * يصنّف كل نقلات المباراة. lines[i] تحليل الموقف بعد i نقلة، فعددها أكثر من النقلات بواحد.
 * المصدر الوحيد لتصنيف النقلات وخسارتها. startFen: لنقلات تبدأ من موقف، مثل التجربة، ورقمها منه.
 */
export function classifyGame(
  moves: readonly string[],
  lines: readonly PositionLines[],
  startFen?: string,
): AnalyzedMove[] {
  if (lines.length !== moves.length + 1) throw new Error('التحليل لا يخص هذه المباراة');
  const played = replay(moves, startFen);
  // chance[i] فرصة صاحب الدور في الموقف رقم i
  const chance = lines.map((position, i) =>
    i === moves.length ? finalChance(moves, position, startFen) : chanceOf(position),
  );
  let theirLoss = 0;
  return played.map((move, i) => {
    const [best, second] = lines[i] as PositionLines;
    const bestUci = best?.pv[0] as string;
    const chanceBefore = chance[i] as number;
    const chanceAfter = 100 - (chance[i + 1] as number);
    const isBest = move.uci === bestUci;
    const loss = isBest ? 0 : Math.max(0, chanceBefore - chanceAfter);
    const byChance = labelOf({
      isBest,
      givesMate: move.san.endsWith('#'),
      loss,
      theirLoss,
      chanceBefore,
      chanceAfter,
      gap: second ? chanceBefore - winChance(second.score) : null,
      plainCapture: isPlainCapture(move, played[i - 1]),
      escapesCheck: isCheckEscape(move),
      missedMate: hasMateInOne(move.fenBefore, lines[i] as PositionLines) && !move.san.endsWith('#'),
    });
    const mayHide = byChance === 'good' || byChance === 'weak';
    const { fenBefore, uci } = move;
    const [before, after] = [lines[i] ?? [], lines[i + 1] ?? []];
    const gave = mayHide ? givesAway({ fenBefore, uci, before, after }) : null;
    theirLoss = loss;
    return {
      n: Math.floor(i / 2) + 1,
      side: move.color,
      san: move.san,
      uci: move.uci,
      label: gave ?? byChance,
      gaveAway: gave !== null,
      loss,
      bestSan: isBest ? move.san : sanOf(move.fenBefore, bestUci),
      bestUci,
      fenBefore: move.fenBefore,
      fenAfter: move.fenAfter,
      chanceBefore,
      chanceAfter,
    };
  });
}

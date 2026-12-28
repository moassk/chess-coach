import { sanOf } from '../engine/replay';
import { afterEveryReply } from '../engine/replies';
import { valueOf, type ScenePiece } from '../engine/scene';
import { LIMITS } from './classify';
import {
  follow,
  lostMore,
  missedMore,
  mostValuable,
  PIECE,
  REAL_GAIN,
  type Facts,
  type LineStory,
} from './facts';
import type { MissedGain, MistakeReason, StrongestReply } from './findings';
import { threatenedPieces } from './threats';
import { winChance } from './winChance';

/**
 * تبادل خاسر: خصمك ياخذ قطعة، وعندك رد قانوني، لكن الحساب بعد أن يهدأ التبادل عليك.
 * القطعة بلا رد لها قالبها (hung-piece).
 */
export function losingTrade(facts: Facts): MistakeReason | null {
  const { before, after, reply } = facts;
  const capture = reply?.pv[0];
  if (!capture || !lostMore(facts)) return null;
  const lost = after.captured(capture);
  const taker = after.at(capture.slice(0, 2));
  const square = capture.slice(2, 4);
  const taken = after.after(capture);
  if (!lost || !taker || !taken || valueOf(lost) < PIECE) return null;
  if (taken.capturers(square).length === 0) return null;
  // الخسارة من التبادل على هذا المربع نفسه، حتى بأفضل رد. لا من قطعة ثانية راحت بعده في الخط
  const grabbed = after.balance(lost.color) - before.balance(lost.color);
  if (grabbed - valueOf(lost) + taken.exchange(square) > -REAL_GAIN) return null;
  return { kind: 'losing-trade', lost, taker, focus: [lost.square] };
}

/**
 * تركت التهديد: خصمك يهدد قطعة لك قبل نقلتك، وبعدها ما زالت مهددة مكانها، والأفضل ينقذها،
 * وخط من خطَّي المحرك يأخذها ويثبت الخسارة بعد أن يهدأ.
 * الخط الثاني يُقبل فقط إذا بدأ بأخذ القطعة نفسها، وكان قريبًا من الأفضل لخصمك.
 */
export function ignoredThreat(facts: Facts): MistakeReason | null {
  const { before, after, replies, bestGain, bestStory } = facts;
  const color = before.turn;
  const [strongest] = replies;
  if (!strongest || bestGain === null) return null;
  for (const { piece: lost, attacker } of threatenedPieces(before)) {
    const { square } = lost;
    if (after.at(square)?.kind !== lost.kind || after.exchange(square) < REAL_GAIN) continue;
    if (bestStory.lost.some((piece) => piece.square === square)) continue;
    const proves = replies.some(({ score, pv }) => {
      const story = follow(after, pv, color, before.balance(color));
      const near = winChance(strongest.score) - winChance(score) < LIMITS.weak;
      const direct = pv[0]?.slice(2, 4) === square;
      return (
        (pv === strongest.pv || (near && direct)) &&
        story.lost.some((piece) => piece.square === square) &&
        lostMore({ bestGain, playedGain: story.gain })
      );
    });
    if (proves) return { kind: 'ignored-threat', lost, attacker, focus: [square] };
  }
  return null;
}

/** أبعد نقلة في خط المحرك نصدّق فيها اسم القطعة: ثالث نقلة لك. بعدها للخصم طرق كثيرة. */
const NAMED_WITHIN = 4;

/**
 * فاتك مكسب: أفضل خط يكسب 2 أو أكثر بعد أن يهدأ، ولا ينطبق عليه قالب أدق.
 * خط المحرك رد واحد للخصم، فلا يكفي وحده. نجرّب كل ردوده القانونية: يخسر 2 أو أكثر مهما رد.
 * الاستثناء: نقلة تعطي كشًا، لأن ردودها قليلة وخط المحرك فيها موثوق.
 */
export function missedGain(facts: Facts): MistakeReason | null {
  const { before, best, bestAfter, bestStory } = facts;
  if (!missedMore(facts)) return null;
  const first = best.pv[0] as string;
  const color = before.turn;
  const base = before.balance(color);
  const { won, lost } = withoutTrades(bestStory);
  const target = mostValuable(won.filter((piece) => isStillThere(facts, piece)));
  const named = target && valueOf(target) >= PIECE ? target : null;
  const proof = afterEveryReply(bestAfter, color, base + REAL_GAIN, named?.square ?? null);
  const san = sanOf(before.fen, first);
  const free = lost.length === 0;
  const gain = (found: MissedGain, focus: string[]): MistakeReason => ({
    kind: 'missed-gain',
    ...found,
    focus,
  });

  const taker = before.at(first.slice(0, 2));
  if (proof && first.length > 4 && taker) return gain({ how: 'promotion', pawn: taker }, []);
  // الأثبت أولًا. قطعة تُؤكل مهما رد، وتكون أغلى مما تاخذه الآن: بيدق وراءه وزير، فالمكسب هو الوزير
  const grabbed = before.captured(first);
  if (proof?.alwaysTaken && named && !(grabbed && valueOf(grabbed) >= PIECE)) {
    return gain({ how: 'always', san, target: named, free }, [named.square]);
  }
  // النقلة نفسها أكل، والمكسب ثابت مهما رد
  if (proof && grabbed && taker && isStillThere(facts, grabbed)) {
    const safe = free && bestAfter.capturers(first.slice(2, 4)).length === 0;
    return gain({ how: 'capture', target: grabbed, taker, free: safe }, [grabbed.square]);
  }
  if (!named || !(proof || bestAfter.isCheck)) return null;
  if ((bestStory.takenAt.get(named.square) ?? Infinity) > NAMED_WITHIN) return null;
  // القطعة قد تختلف حسب رده، فنقول ما يحصل مع أفضل رد
  return gain({ how: 'best-reply', san, target: named }, [named.square]);
}

/** القطعة ما زالت على الرقعة التي يشوفها اللاعب، ولم ياخذها هو بنقلته. */
function isStillThere({ before, after }: Facts, { square, kind, color }: ScenePiece): boolean {
  const now = after.at(square);
  return before.at(square)?.kind === kind && now?.kind === kind && now.color === color;
}

/** المتبادل بالتساوي ليس مكسبًا: وزير بوزير يُلغى، والمكسب هو ما زاد. */
function withoutTrades({ won, lost }: LineStory): Pick<LineStory, 'won' | 'lost'> {
  const left = [...lost];
  const gained = won.filter((piece) => {
    const equal = left.findIndex((other) => valueOf(other) === valueOf(piece));
    if (equal >= 0) left.splice(equal, 1);
    return equal < 0;
  });
  return { won: gained, lost: left };
}

/**
 * ليست سببًا: أقوى رد من خط المحرك، وهل هو كش أو أكل. لكل خطأ لم يثبت له سبب.
 * «وتقدر ترد»: تقدر تاخذ القطعة التي أكلت بدون أن تخسر أكثر، فلا يُفهم أن قطعتك راحت مجانًا.
 */
export function strongestReply({ after, reply }: Facts): StrongestReply | null {
  const uci = reply?.pv[0];
  const next = uci && after.after(uci);
  if (!uci || !next) return null;
  const lost = after.captured(uci);
  const taker = after.at(uci.slice(0, 2));
  const canRetake = lost !== null && next.retaker(uci.slice(2, 4)) !== null;
  return {
    kind: 'reply',
    san: sanOf(after.fen, uci),
    check: next.isCheckmate ? 'mate' : next.isCheck ? 'check' : null,
    capture: lost && taker ? { taker, lost, canRetake } : null,
    focus: [],
  };
}

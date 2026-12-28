import { sanOf } from '../engine/replay';
import { afterEveryReply } from '../engine/replies';
import { valueOf, type ScenePiece } from '../engine/scene';
import type { Explanation } from './explain';
import {
  lostMore,
  missedMore,
  mostValuable,
  PIECE,
  REAL_GAIN,
  type Facts,
  type LineStory,
} from './facts';
import { describeMove } from './moves';
import { by, theirs, withPiece, yourName, yours } from './pieceText';

/**
 * تبادل خاسر: خصمك ياخذ قطعة، وعندك رد قانوني، لكن الحساب بعد أن يهدأ التبادل عليك.
 * القطعة بلا رد لها قالبها (hung-piece).
 */
export function losingTrade(facts: Facts): Explanation | null {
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
  const take = by(taker, 'ياخذ', 'تاخذ') + by(lost, 'ه', 'ها');
  return {
    kind: 'losing-trade',
    text: `${yours(lost)} ${take} ${theirs(taker)}. تقدر ترد، لكنك تخسر أكثر مما تاخذ.`,
    focus: [lost.square],
  };
}

/** أبعد نقلة في خط المحرك نصدّق فيها اسم القطعة: ثالث نقلة لك. بعدها للخصم طرق كثيرة. */
const NAMED_WITHIN = 4;

/**
 * فاتك مكسب: أفضل خط يكسب 2 أو أكثر بعد أن يهدأ، ولا ينطبق عليه قالب أدق.
 * خط المحرك رد واحد للخصم، فلا يكفي وحده. نجرّب كل ردوده القانونية: يخسر 2 أو أكثر مهما رد.
 * الاستثناء: نقلة تعطي كشًا، لأن ردودها قليلة وخط المحرك فيها موثوق.
 */
export function missedGain(facts: Facts): Explanation | null {
  const { before, best, bestAfter, bestStory } = facts;
  if (!missedMore(facts)) return null;
  const first = best.pv[0] as string;
  const color = before.turn;
  const base = before.balance(color);
  const { won, lost } = withoutTrades(bestStory);
  const tail = lost.length === 0 ? '' : '، وتكسب أكثر مما تخسر';
  const target = mostValuable(won.filter((piece) => isStillThere(facts, piece)));
  const named = target && valueOf(target) >= PIECE ? target : null;
  const proof = afterEveryReply(bestAfter, color, base + REAL_GAIN, named?.square ?? null);
  const move = describeMove(sanOf(before.fen, first));
  const explain = (text: string, focus: string[]): Explanation => ({
    kind: 'missed-gain',
    text: `فاتك مكسب: ${text}.`,
    focus,
  });

  if (proof && first.length > 4) {
    return explain(`يترقى ${yours({ kind: 'p', square: first.slice(0, 2) })}`, []);
  }
  // الأثبت أولًا. قطعة تُؤكل مهما رد، وتكون أغلى مما تاخذه الآن: بيدق وراءه وزير، فالمكسب هو الوزير
  const grabbed = before.captured(first);
  const taker = before.at(first.slice(0, 2));
  if (proof?.alwaysTaken && named && !(grabbed && valueOf(grabbed) >= PIECE)) {
    const take = lost.length === 0 ? 'تكسب' : 'تاخذ';
    return explain(`${move}، وبعدها ${take} ${theirs(named)}${tail}`, [named.square]);
  }
  // النقلة نفسها أكل، والمكسب ثابت مهما رد
  if (proof && grabbed && taker && isStillThere(facts, grabbed)) {
    const free = bestAfter.capturers(first.slice(2, 4)).length === 0 && lost.length === 0;
    const end = free ? '' : '، وتكسب أكثر مما تخسر';
    return explain(`تاخذ ${theirs(grabbed)} ${withPiece(taker)}${end}`, [grabbed.square]);
  }
  if (!named || !(proof || bestAfter.isCheck)) return null;
  if ((bestStory.takenAt.get(named.square) ?? Infinity) > NAMED_WITHIN) return null;
  // القطعة قد تختلف حسب رده، فنقول ما يحصل مع أفضل رد
  return explain(`${move}، وأفضل رد له يخسّره ${theirs(named)}`, [named.square]);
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
 * «وتقدر ترد»: لك نقلة قانونية تاخذ القطعة التي أكلت، فلا يُفهم أن قطعتك راحت مجانًا.
 */
export function strongestReply({ after, reply }: Facts): Explanation | null {
  const uci = reply?.pv[0];
  const next = uci && after.after(uci);
  if (!uci || !next) return null;
  const san = sanOf(after.fen, uci);
  const captured = after.captured(uci);
  const taker = after.at(uci.slice(0, 2));
  const takes = captured && taker && `${by(taker, 'وياخذ', 'وتاخذ')} ${yourName(captured)}`;
  const check = next.isCheckmate ? 'كش مات' : san.endsWith('+') ? 'كش' : null;
  const canRetake = takes && next.capturers(uci.slice(2, 4)).length > 0;
  const notes = [check, takes].filter(Boolean).join(' ') + (canRetake ? '، وتقدر ترد' : '');
  return {
    kind: 'reply',
    text: `أقوى رد لخصمك: ${describeMove(san)}${notes && `، ${notes}`}.`,
    focus: [],
  };
}

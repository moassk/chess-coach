import type { ScenePiece } from '../engine/scene';
import { isStillThere, NAMED_WITHIN, REAL_GAIN, withoutTrades, type Facts, type LineStory } from './facts';
import type { MistakeReason } from './findings';

/**
 * البيدق سبب أيضًا، بعد كل الأسباب الأكبر. الإثبات خط المحرك بعد أن يهدأ: الفرق بيادق وحدها، بعد
 * إلغاء المتبادل، والعدد يطابق فرق الميزان. ولا يُسمى بيدق يروح بعيدًا في الخط.
 * وإذا كان في الحساب كش مات، أو قطعة لم يثبت سببها، فالبيدق ليس هو القصة ونسكت عنه.
 */
const arePawns = (pieces: readonly ScenePiece[]) =>
  pieces.length > 0 && pieces.every(({ kind }) => kind === 'p');

/** أُكل وهو على مربعه: نسميه. أو أكل هو أولًا، أي غيّر عموده، ثم أُكل: في التبادل. */
const takenHow = ({ takenOn, takenAt }: LineStory, { square }: ScenePiece) => {
  const on = takenOn.get(square);
  if (on === undefined || (takenAt.get(square) ?? Infinity) > NAMED_WITHIN) return null;
  if (on === square) return 'here';
  return on.charAt(0) === square.charAt(0) ? null : 'trade';
};

const hasMate = ({ best, reply }: Facts) =>
  'mate' in best.score || reply === null || 'mate' in reply.score;

/** خسرت بيدقًا كان الأفضل يحفظه. */
export function lostPawn(facts: Facts): MistakeReason | null {
  const { uci, after, bestGain, playedGain, bestStory, playedStory } = facts;
  if (bestGain === null || playedGain === null || hasMate(facts)) return null;
  if (bestGain <= playedGain || bestGain >= REAL_GAIN) return null;
  const { won, lost } = withoutTrades(playedStory);
  if (won.length > 0 || !arePawns(lost) || playedGain !== -lost.length) return null;
  // مكانه قبل نقلتك: قد يكون هو الذي تحرك
  const origin = (square: string) =>
    square === uci.slice(2, 4) && after.at(square)?.kind === 'p' ? uci.slice(0, 2) : square;
  const mine = lost.filter(
    ({ square }) => !bestStory.lost.some((pawn) => pawn.square === origin(square)),
  );
  const how = (wanted: 'here' | 'trade') =>
    mine.filter((pawn) => takenHow(playedStory, pawn) === wanted);
  const [here, traded] = [how('here'), how('trade')];
  if (here.length > 0) {
    const focus = here.map(({ square }) => square);
    return { kind: 'lost-pawn', pawns: here, trade: false, focus };
  }
  return traded.length > 0 ? { kind: 'lost-pawn', pawns: traded, trade: true, focus: [] } : null;
}

/** أفضل نقلة كانت تكسب بيدقًا، وما زال مكانه بعد نقلتك. */
export function missedPawn(facts: Facts): MistakeReason | null {
  const { before, best, bestAfter, bestGain, playedGain, bestStory, playedStory } = facts;
  if (bestGain === null || playedGain === null || hasMate(facts)) return null;
  if (bestGain <= playedGain || playedGain <= -REAL_GAIN) return null;
  const { won, lost } = withoutTrades(bestStory);
  if (lost.length > 0 || !arePawns(won) || bestGain !== won.length) return null;
  const missed = won.filter(
    (one) =>
      !playedStory.won.some(({ square }) => square === one.square) && isStillThere(facts, one),
  );
  const here = missed.find((one) => takenHow(bestStory, one) === 'here');
  const pawn = here ?? missed.find((one) => takenHow(bestStory, one) === 'trade');
  if (!pawn) return null;
  if (!here) return { kind: 'missed-pawn', pawn, free: false, trade: true, focus: [] };
  const move = best.pv[0] as string;
  const isTaken = before.captured(move)?.square === pawn.square;
  const free = isTaken && bestAfter.capturers(move.slice(2, 4)).length === 0;
  return { kind: 'missed-pawn', pawn, free, trade: false, focus: [pawn.square] };
}

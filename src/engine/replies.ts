import { Chess, type Color, type Square } from 'chess.js';
import type { PieceCode } from './fen';
import { PIECE_VALUES, Scene, valueOf } from './scene';

export interface EveryReply {
  /** ميزان اللاعب بعد أسوأ رد عليه، وبعد أن يأخذ أفضل ما يقدر عليه فورًا */
  least: number;
  /** القطعة المراقبة تُؤكل بمكسب بعد كل رد، حتى لو تحركت */
  alwaysTaken: boolean;
}

/** كم يكسب صاحب الدور بالأكل على المربع، من قيم المهاجمين والمدافعين فقط. سريع، ولا يعرف الربط. */
function quickExchange(target: number, attackers: number[], defenders: number[]): number {
  const [taker, ...others] = attackers;
  if (taker === undefined) return 0;
  return Math.max(0, target - quickExchange(taker, defenders, others));
}

const values = (chess: Chess, square: Square, color: Color): number[] =>
  chess
    .attackers(square, color)
    .map((from) => PIECE_VALUES[chess.get(from)?.type as PieceCode])
    .sort((a, b) => a - b);

/** أكبر مكسب فوري لصاحب الدور، ومكسبه من قطعة بعينها. */
function gains(chess: Chess, watched: string | null): { best: number; watched: number } {
  const me = chess.turn();
  const enemy = me === 'w' ? 'b' : 'w';
  // في الكش لا يقدر يأكل ما يشاء، فنحسب بالنقلات القانونية وحدها
  const scene = chess.isCheck() ? new Scene(chess.fen()) : null;
  const result = { best: 0, watched: 0 };
  for (const piece of chess.board().flat()) {
    if (piece?.color !== enemy || piece.type === 'k') continue;
    const { square } = piece;
    let gain = quickExchange(
      valueOf({ kind: piece.type }),
      values(chess, square, me),
      values(chess, square, enemy),
    );
    if (gain > result.best || (square === watched && gain > 0)) {
      // السريع يتجاهل الربط، فنتأكد من المهم وحده
      gain = (scene ?? new Scene(chess.fen())).exchange(square);
    }
    if (square === watched) result.watched = gain;
    result.best = Math.max(result.best, gain);
  }
  return result;
}

/** أين صارت القطعة بعد رد الخصم. */
function movedTo(watched: string, from: string, to: string, castles: boolean): string {
  if (watched === from) return to;
  if (!castles) return watched;
  const rank = from.charAt(1);
  if (watched === `h${rank}` && to.charAt(0) === 'g') return `f${rank}`;
  return watched === `a${rank}` && to.charAt(0) === 'c' ? `d${rank}` : watched;
}

/**
 * يجرّب كل ردود الخصم القانونية، ويرجع أسوأها للاعب color.
 * هكذا يثبت المكسب على الرقعة: خط المحرك وحده رد واحد، وقد يوجد غيره ينقذ القطعة.
 * يتوقف مبكرًا ويرجع null إذا وُجد رد يترك اللاعب بأقل من needed، أو إذا لا رد أصلًا.
 */
export function afterEveryReply(
  position: Scene,
  color: Color,
  needed: number,
  watched: string | null,
): EveryReply | null {
  const chess = new Chess(position.fen);
  const replies = chess.moves({ verbose: true });
  // الأكل أولًا، لأنه أكثر ما ينقذ الخصم، فنتوقف مبكرًا
  replies.sort((a, b) => Number(b.isCapture()) - Number(a.isCapture()));
  let least = Infinity;
  let alwaysTaken = watched !== null;
  for (const { from, to, promotion, ...reply } of replies) {
    const castles = reply.flags.includes('k') || reply.flags.includes('q');
    chess.move({ from, to, ...(promotion ? { promotion } : {}) });
    const place = watched && movedTo(watched, from, to, castles);
    const gain = gains(chess, place);
    least = Math.min(least, balanceOf(chess, color) + gain.best);
    if (gain.watched <= 0) alwaysTaken = false;
    chess.undo();
    if (least < needed) return null;
  }
  return replies.length === 0 ? null : { least, alwaysTaken };
}

function balanceOf(chess: Chess, color: Color): number {
  let sum = 0;
  for (const piece of chess.board().flat()) {
    if (!piece || piece.type === 'k') continue;
    sum += PIECE_VALUES[piece.type] * (piece.color === color ? 1 : -1);
  }
  return sum;
}

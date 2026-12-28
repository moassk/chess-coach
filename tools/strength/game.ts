import { Game, type Color, type EndReason } from '../../src/engine/game';
import type { MaiaInput, MaiaMove } from '../../src/engine/maia/session';
import { opponentElos, pickMove, seededRandom } from '../../src/engine/pick';
import type { Pairing, Side } from './plan';

/** بالنقلات الكاملة (الأبيض والأسود معًا). بعدها تُحسب تعادلًا. */
export const MOVE_LIMIT = 200;

export interface GameResult {
  pair: string;
  game: number;
  seed: number;
  a: Side;
  b: Side;
  /** تقييم Maia الذي لعب به a ثم b. غير موجود فيما قيس قبل maiaElo */
  elos?: [a: number, b: number];
  aColor: Color;
  /** نتيجة الطرف a */
  score: 0 | 0.5 | 1;
  reason: EndReason | 'move-limit';
  moves: string;
}

export type Evaluate = (input: MaiaInput) => Promise<{ moves: MaiaMove[] }>;

/** بدالة التطبيق نفسها، فالقياس يقيس ما يلعبه التطبيق. */
export const elosOf = ({ a, b }: Pairing): [a: number, b: number] => [
  opponentElos(a.strength, b.strength).eloSelf,
  opponentElos(b.strength, a.strength).eloSelf,
];

/** مباراة كاملة. النتيجة تعتمد على الزوج ورقم المباراة فقط، فإعادتها تعطي نفس النقلات. */
export async function playGame(
  evaluate: Evaluate,
  pairing: Pairing,
  number: number,
  moveLimit = MOVE_LIMIT,
): Promise<GameResult> {
  const { id, a, b, firstSeed } = pairing;
  const seed = firstSeed + number;
  const random = seededRandom(seed);
  const aColor: Color = number % 2 === 0 ? 'w' : 'b';
  const game = new Game();
  const moves: string[] = [];
  while (!game.position.outcome && moves.length < moveLimit * 2) {
    const { fen, turn } = game.position;
    const [mine, theirs] = turn === aColor ? [a, b] : [b, a];
    const result = await evaluate({ fen, ...opponentElos(mine.strength, theirs.strength) });
    const uci = pickMove(result.moves, random, mine.floor);
    // يرمي خطأ إذا كانت غير قانونية
    game.play(uci);
    moves.push(uci);
  }
  const outcome = game.position.outcome;
  const winner = outcome?.winner ?? null;
  return {
    pair: id,
    game: number,
    seed,
    a,
    b,
    elos: elosOf(pairing),
    aColor,
    score: winner === null ? 0.5 : winner === aColor ? 1 : 0,
    reason: outcome?.reason ?? 'move-limit',
    moves: moves.join(' '),
  };
}

import { beforeAll, describe, expect, it } from 'vitest';
import { UNKNOWN_POINTS } from '../../src/coach/rating';
import { Game } from '../../src/engine/game';
import type { MaiaSession } from '../../src/engine/maia/session';
import { opponentElos, pickMove, seededRandom } from '../../src/engine/pick';
import { USER_MOVES } from '../userGames';
import { loadMaia } from './node';

/** البلاغ: 1.e4 h6 2.Nf3 Rh7 3.Nc3 e5 4.Nxe5 Bb4 5.Bc4 Nf6 6.Qf3 a6 ضد أبو صالح بقوة 1000. */
const REPORTED =
  'e2e4 h7h6 g1f3 h8h7 b1c3 e7e5 f3e5 f8b4 f1c4 g8f6 d1f3 a7a6'.split(' ');
const DRAWS = 1000;

describe('مباراة البلاغ: النقلات النادرة لا تتكرر', () => {
  let maia: MaiaSession;
  beforeAll(async () => {
    maia = await loadMaia();
  }, 30_000);

  /** choices: كم نقلة مختلفة على الأقل يلعبها هنا، فلا يصير يلعب الأعلى دائمًا */
  it.each<[string, readonly string[], strength: number, played: number, uci: string, choices: number]>([
    ['1...h6', REPORTED, 1000, 1, 'h7h6', 2],
    ['6...a6', REPORTED, 1000, 11, 'a7a6', 2],
    // من مباراتي المستخدم، والحد 2% كان يسمح بهما. الأولى رد أكل بيدق، فكل ما فوق الحد نقلة واحدة
    ['6...h6', USER_MOVES.userB, 700, 11, 'h7h6', 1],
    ['9...Nc6', USER_MOVES.userC, 700, 17, 'b8c6', 2],
  ])(`%s لا تُختار في ${DRAWS} سحب`, async (_, game, strength, played, uci, choices) => {
    expect(game[played]).toBe(uci);
    const { fen } = new Game(game.slice(0, played)).position;
    const { moves } = await maia.evaluate({ fen, ...opponentElos(strength, UNKNOWN_POINTS) });
    // النقلة قانونية وموجودة في القائمة، فغيابها من السحب بسبب الحد لا بسبب الترميز
    const probability = moves.find((move) => move.uci === uci)?.probability ?? 0;
    expect(probability).toBeGreaterThan(0);

    const random = seededRandom(played);
    const picked = Array.from({ length: DRAWS }, () => pickMove(moves, random));
    expect(picked.filter((move) => move === uci)).toEqual([]);
    // ما زال يلعب أكثر من نقلة، لا الأعلى دائمًا
    expect(new Set(picked).size).toBeGreaterThanOrEqual(choices);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { player } from '../../src/data/player';
import { Game } from '../../src/engine/game';
import type { MaiaSession } from '../../src/engine/maia/session';
import { opponentElos, pickMove, seededRandom } from '../../src/engine/pick';
import { loadMaia } from './node';

/** البلاغ: 1.e4 h6 2.Nf3 Rh7 3.Nc3 e5 4.Nxe5 Bb4 5.Bc4 Nf6 6.Qf3 a6 ضد أبو صالح بقوة 1000. */
const REPORTED =
  'e2e4 h7h6 g1f3 h8h7 b1c3 e7e5 f3e5 f8b4 f1c4 g8f6 d1f3 a7a6'.split(' ');
const STRENGTH = 1000;
const DRAWS = 1000;

describe('مباراة البلاغ: النقلات النادرة لا تتكرر', () => {
  let maia: MaiaSession;
  beforeAll(async () => {
    maia = await loadMaia();
  }, 30_000);

  it.each([
    ['1...h6', 1, 'h7h6'],
    ['6...a6', 11, 'a7a6'],
  ])(`%s لا تُختار في ${DRAWS} سحب`, async (_, played, uci) => {
    expect(REPORTED[played]).toBe(uci);
    const { fen } = new Game(REPORTED.slice(0, played)).position;
    const { moves } = await maia.evaluate({ fen, ...opponentElos(STRENGTH, player.points) });
    // النقلة قانونية وموجودة في القائمة، فغيابها من السحب بسبب الحد لا بسبب الترميز
    const probability = moves.find((move) => move.uci === uci)?.probability ?? 0;
    expect(probability).toBeGreaterThan(0);

    const random = seededRandom(played);
    const picked = Array.from({ length: DRAWS }, () => pickMove(moves, random));
    expect(picked.filter((move) => move === uci)).toEqual([]);
    // ما زال يلعب أكثر من نقلة، لا الأعلى دائمًا
    expect(new Set(picked).size).toBeGreaterThan(1);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import type { MaiaSession } from '../../src/engine/maia/session';
import { REFERENCE } from './compare';
import { loadMaia } from './node';

const swapCase = (text: string) =>
  [...text].map((c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())).join('');
const flipRank = (square: string) => `${square.charAt(0)}${9 - Number(square.charAt(1))}`;
const flipMove = (uci: string) =>
  `${flipRank(uci.slice(0, 2))}${flipRank(uci.slice(2, 4))}${uci.slice(4)}`;

/** الموقف نفسه بعد تبديل اللونين وقلب الصفوف: دور الأبيض يصير دور الأسود. */
function mirrorFen(fen: string): string {
  const [rows = '', turn, castling = '-', enPassant = '-', ...clocks] = fen.split(' ');
  const swapped = swapCase(castling);
  return [
    swapCase(rows.split('/').reverse().join('/')),
    turn === 'w' ? 'b' : 'w',
    ['K', 'Q', 'k', 'q'].filter((right) => swapped.includes(right)).join('') || '-',
    enPassant === '-' ? '-' : flipRank(enPassant),
    ...clocks,
  ].join(' ');
}

/** الحساب نفسه للونين، والفرق الوحيد المسموح ترتيب جمع الكسور. */
const DIGITS = 9;

describe('Maia يلعب الأبيض والأسود بنفس الطريقة', () => {
  let maia: MaiaSession;
  beforeAll(async () => {
    maia = await loadMaia();
  }, 30_000);

  it('المواقف فيها اللونان', () => {
    const turns = REFERENCE.map(({ fen }) => fen.split(' ')[1]);
    expect(new Set(turns)).toEqual(new Set(['w', 'b']));
  });

  it.each(REFERENCE)('$name: الموقف المقلوب بنفس الاحتمالات', async (position) => {
    const { fen, eloSelf, eloOppo } = position;
    const original = await maia.evaluate({ fen, eloSelf, eloOppo });
    const mirrored = await maia.evaluate({ fen: mirrorFen(fen), eloSelf, eloOppo });

    const theirs = new Map(mirrored.moves.map((move) => [move.uci, move.probability]));
    expect(theirs.size).toBe(original.moves.length);
    for (const { uci, probability } of original.moves) {
      expect(theirs.get(flipMove(uci)), uci).toBeCloseTo(probability, DIGITS);
    }
    for (const outcome of ['loss', 'draw', 'win'] as const) {
      expect(mirrored.value[outcome]).toBeCloseTo(original.value[outcome], DIGITS);
    }
  });
});

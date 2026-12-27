import { describe, expect, it } from 'vitest';
import { encodePosition, isBlackToMove, moveIndex } from '../../src/engine/maia/encoding';
import { legalMoves } from '../../src/engine/rules';
import reference from '../../src/engine/maia/reference.json';

/** المرجع مولّد من كود Maia-3 الأصلي بـ tools/maia_reference.py. */
describe.each(reference.positions)('ترميز Maia: $name', ({ fen, tokens, moves }) => {
  it('القطع في نفس الخانات بالضبط', () => {
    const encoded = encodePosition(fen);
    expect(encoded).toHaveLength(768);
    expect([...encoded.keys()].filter((i) => encoded[i] !== 0)).toEqual(tokens);
  });

  it('النقلات القانونية نفسها، وكل نقلة لها نفس الرقم', () => {
    const black = isBlackToMove(fen);
    const mine = Object.fromEntries(legalMoves(fen).map((uci) => [uci, moveIndex(uci, black)]));
    const theirs = Object.fromEntries(
      Object.entries(moves).map(([uci, [index]]) => [uci, index]),
    );
    expect(mine).toEqual(theirs);
  });
});

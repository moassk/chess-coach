import type { MaiaInput, MaiaResult } from '../../src/engine/maia/session';
import reference from './reference.json' with { type: 'json' };

/** موقف مع نتيجة كود Maia-3 الأصلي (PyTorch) له. يولّده tools/maia_reference.py. */
export interface ReferencePosition extends MaiaInput {
  name: string;
  /** خانات القطع في مدخلات النموذج */
  tokens: number[];
  /** النقلة: [رقمها في المخرجات، احتمالها]، من الأعلى احتمالًا */
  moves: Record<string, [index: number, probability: number]>;
  /** [خسارة، تعادل، فوز] لصاحب الدور */
  value: [loss: number, draw: number, win: number];
}

/** أول 10 مختارة: التبييت والترقية والأخذ بالمرور والكش للونين. والباقي عشوائي. */
export const REFERENCE = reference.positions as unknown as ReferencePosition[];

export interface Difference {
  /** أكبر فرق في احتمال أي نقلة قانونية، من 0 إلى 1 */
  move: number;
  /** أكبر فرق في احتمال الخسارة أو التعادل أو الفوز */
  value: number;
  sameTopMove: boolean;
}

export function compareWithReference(expected: ReferencePosition, actual: MaiaResult): Difference {
  const names = Object.keys(expected.moves);
  const mine = new Map(actual.moves.map((move) => [move.uci, move.probability]));
  if (names.length !== mine.size || !names.every((uci) => mine.has(uci))) {
    throw new Error(`النقلات القانونية مختلفة: ${expected.fen}`);
  }
  const { loss, draw, win } = actual.value;
  const gaps = Object.entries(expected.moves).map(([uci, [, probability]]) =>
    Math.abs(probability - (mine.get(uci) ?? 0)),
  );
  return {
    move: Math.max(...gaps),
    value: Math.max(...[loss, draw, win].map((v, i) => Math.abs(v - (expected.value[i] ?? 0)))),
    sameTopMove: actual.moves[0]?.uci === names[0],
  };
}

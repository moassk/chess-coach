import { sampleGame } from './sampleGame';

type LastMove = readonly [from: string, to: string];

/** مواقف ثابتة للخطوة 1. المصنفة: أول 8 نقلات من المباراة التجريبية. */
const quietMoves = sampleGame.moves.filter((move) => move.n <= 8);
const quietLast = quietMoves[quietMoves.length - 1];
if (!quietLast) throw new Error('المباراة التجريبية فارغة');

export const QUIET_GAME = {
  fen: quietLast.fenAfter,
  last: [quietLast.uci.slice(0, 2), quietLast.uci.slice(2, 4)] as LastMove,
  moves: quietMoves.map((move) => move.san),
};

export const PLACEMENT_QUESTION = {
  number: 3,
  total: 8,
  title: 'دورك بالأبيض. وش تلعب؟',
  hint: 'حرّك القطعة على الرقعة. خذ وقتك.',
  fen: 'r2qkbnr/ppp2ppp/2n1p3/3p4/3P2b1/4PN1P/PPP2PP1/RNBQKB1R',
  last: ['e7', 'e6'] as LastMove,
};

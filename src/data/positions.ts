type LastMove = readonly [from: string, to: string];

/** موقف ثابت لشاشة الاختبار، إلى جزئها في الخطوة 7. */
export const PLACEMENT_QUESTION = {
  number: 3,
  total: 8,
  title: 'دورك بالأبيض. وش تلعب؟',
  hint: 'حرّك القطعة على الرقعة. خذ وقتك.',
  fen: 'r2qkbnr/ppp2ppp/2n1p3/3p4/3P2b1/4PN1P/PPP2PP1/RNBQKB1R',
  last: ['e7', 'e6'] as LastMove,
};

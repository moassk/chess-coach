import deepThreats from './deepThreats.json' with { type: 'json' };
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { USER_C } from '../games';
import type { TrainingScript } from '../training';

/** مباريات بكش مات وجمود، بجواب محرك مكتوب. الأبيض والأسود. */
const line = (cp: number, pv: string): PositionLines => [{ score: { cp }, pv: pv.split(' ') }];
const mate = (count: number, pv: string): PositionLines => [{ score: { mate: count }, pv: pv.split(' ') }];

export interface MateCase {
  playerColor: 'w' | 'b';
  moves: readonly string[];
  /** النقلة التي تعطي كش مات */
  mate: string;
  /** محاولتان بدلها، ثم ثالثة */
  tries: readonly [string, string, string];
  script: TrainingScript;
}

const SCHOLAR = 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6';
const FOOL = 'f2f3 e7e5 g2g4';

/** عندك كش مات في نقلة: الوزير إلى f7، والوزير إلى h4. */
export const MISSED: readonly MateCase[] = [
  {
    playerColor: 'w',
    moves: SCHOLAR.split(' '),
    mate: 'h5f7',
    tries: ['b1c3', 'd2d3', 'a2a3'],
    script: {
      positions: {
        [SCHOLAR]: mate(1, 'h5f7'),
        ...Object.fromEntries(
          ['b1c3', 'd2d3', 'a2a3'].flatMap((uci) => [
            [`${SCHOLAR} ${uci}`, line(300, 'f6h5')],
            [`${SCHOLAR} ${uci} f6h5`, line(-300, 'g1f3 d7d6')],
          ]),
        ),
      },
      probes: {},
      replies: ['f6h5', 'f6h5', 'f6h5', 'f6h5'],
    },
  },
  {
    playerColor: 'b',
    moves: FOOL.split(' '),
    mate: 'd8h4',
    tries: ['b8c6', 'd7d6', 'a7a6'],
    script: {
      positions: {
        [FOOL]: mate(1, 'd8h4'),
        ...Object.fromEntries(
          ['b8c6', 'd7d6', 'a7a6'].flatMap((uci) => [
            [`${FOOL} ${uci}`, line(-100, 'e2e3 d8e7')],
            [`${FOOL} ${uci} e2e3`, line(100, 'd7d5 g1e2')],
          ]),
        ),
      },
      probes: {},
      replies: ['e2e3', 'e2e3', 'e2e3', 'e2e3'],
    },
  },
];

/** جمود وأنت متقدم. بالأسود: مباراة الجمود المعروفة في 10 نقلات بلون معكوس. */
const LOYD = 'h2h3 e7e6 a2a4 d8h4 a1a3 h4a4 h3h4 h7h5 a3h3 a4c2 f2f3 c2d2 e1f2 d2b2 d1d6 b2b1 d6h2 b1c1 f2g3';
export const STALEMATE_BLACK = {
  playerColor: 'b' as const,
  moves: LOYD.split(' '),
  uci: 'c1e3',
  script: {
    positions: { [LOYD]: line(2000, 'c1c3 e2e4'), [`${LOYD} c1e3`]: [] },
    probes: {},
    replies: [],
  } satisfies TrainingScript,
};

/** عندك كش مات في نقلة، ومعه نقلة جمود. الأبيض آخر مباراة المستخدم ج وبعدها نقلتان، والأسود بعد LOYD. */
const WHITE_BOTH = [...USER_C.moves.slice(0, 86), 'a7a8', 'f5f4'];
const BLACK_BOTH = `${LOYD} b8c6 g3f2 f8b4 f2g3`.split(' ');
export const MATE_OR_STALEMATE = [
  { playerColor: 'w' as const, moves: WHITE_BOTH, mate: 'b6f6', stale: 'b6b1', other: 'h2h3', reply: 'f4f5' },
  { playerColor: 'b' as const, moves: BLACK_BOTH, mate: 'b4e1', stale: 'c1e3', other: 'a7a6', reply: 'e2e3' },
].map((one) => ({
  ...one,
  script: {
    positions: { [one.moves.join(' ')]: mate(1, one.mate), [`${one.moves.join(' ')} ${one.stale}`]: [] },
    probes: {},
    replies: [one.reply],
  } satisfies TrainingScript,
}));

/**
 * يهدد بكش مات في نقلتين. fen بعد نقلته، والدور لك. من مباريات آلية، والمحرك الحقيقي يجيب عنها في الاختبار.
 */
export const DEEP_THREATS = [
  { fen: '4q3/pp3p2/1kpQ2p1/8/3NP1b1/2NP4/PPP2PPP/R3K2R b KQ - 0 18', starts: ['c3d5'] },
  { fen: 'r4q2/pp3pk1/1b1p2p1/n2P3n/5P2/2NB2Q1/PP4PP/R4R1K w - - 1 21', starts: ['h5g3'] },
  { fen: '8/p1R5/k1p5/P3pBp1/1P2Pn2/1KP5/6r1/8 b - - 2 42', starts: ['f5c8'] },
] as const;

/** الموقفان الأولان من مباراتيهما كاملتين، بجواب المحرك الحقيقي محفوظًا. */
export const DEEP_ON_BOARD = deepThreats as unknown as readonly {
  playerColor: 'w' | 'b';
  moves: string[];
  /** نقلتك، ثم رده الذي يهدد، والنقلة التي تبدأ المات */
  played: string;
  reply: string;
  starts: string;
  script: TrainingScript;
}[];

import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { TrainingScript } from '../training';

/** مباراة تدريب عند نهاية الافتتاح، بجواب محرك مكتوب. الأبيض والأسود. */
export interface PlanCase {
  playerColor: 'w' | 'b';
  moves: readonly string[];
  /** نقلة تنهي الافتتاح، ثم نقلة تحقق الخطة */
  castles: string;
  achieves: string;
  replies: readonly [string, string, string];
  line: string;
  text: string;
  script: TrainingScript;
}

const line = (cp: number, pv: string): PositionLines => [{ score: { cp }, pv: pv.split(' ') }];

interface Wanted extends Pick<PlanCase, 'playerColor' | 'castles' | 'achieves' | 'replies' | 'line' | 'text'> {
  moves: string;
  /** الموقف بعد أول رد، وخطه */
  fen: string;
  pv: string;
}

function planCase({ moves, fen, pv, ...rest }: Wanted): PlanCase {
  const { castles, achieves, replies } = rest;
  const [one, two] = replies;
  const steps = [castles, one, achieves, two];
  const positions = Object.fromEntries(
    [...steps.keys(), steps.length].map((count) => {
      const played = [moves, ...steps.slice(0, count)].join(' ');
      const best = steps[count] ?? 'a2a3';
      return [played, line(count % 2 === 0 ? 20 : -20, best)];
    }),
  );
  return { ...rest, moves: moves.split(' '), script: { positions, probes: { [fen]: line(20, pv) }, replies: [...replies] } };
}

export const PLANS: readonly PlanCase[] = [
  planCase({
    playerColor: 'w',
    moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6',
    castles: 'e1g1',
    achieves: 'b1c3',
    replies: ['d7d6', 'a7a6', 'h7h6'],
    fen: 'r1bqk2r/ppp2ppp/2np1n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 w kq - 0 6',
    pv: 'b1c3 h7h6 h2h3 a7a6',
    line: 'خطتك: طلّع الحصان من b1',
    text: 'خطتك: طلّع حصانك على b1. ما زال في مكانه الأول وما يشارك.',
  }),
  planCase({
    playerColor: 'b',
    moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8e7 h2h3',
    castles: 'e8g8',
    achieves: 'd7d6',
    replies: ['e1g1', 'a2a3', 'b1c3'],
    fen: 'r1bq1rk1/ppppbppp/2n2n2/4p3/2B1P3/3P1N1P/PPP2PP1/RNBQ1RK1 b - - 2 6',
    pv: 'd7d6 b1c3 a7a6 a2a3',
    line: 'خطتك: ادفع بيدق d7 إلى d6',
    text: 'خطتك: ادفع بيدقك من d7 إلى d6. يفتح الخط لفيلك على c8.',
  }),
];

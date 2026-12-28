import type { Page } from '@playwright/test';
import { EMPTY_LOG } from '../src/coach/trainer';
import type { GameRecord } from '../src/data/records';
import type { PositionLines } from '../src/engine/stockfish/lines';

/** مباريات تدريب بجواب محرك مكتوب مسبقًا: موقفا الصورتين 01 و02، ونقلة تخسّرك. */
export interface TrainingScript {
  /** مفتاحه النقلات من بداية المباراة، بمسافة بينها */
  positions: Record<string, PositionLines>;
  /** مفتاحه FEN */
  probes: Record<string, PositionLines>;
  replies: string[];
}

const line = (cp: number, pv: string): PositionLines => [{ score: { cp }, pv: pv.split(' ') }];

const wide = (...lines: [cp: number, pv: string][]): PositionLines =>
  lines.map(([cp, pv]) => ({ score: { cp }, pv: pv.split(' ') }));

/** 5.d3 b5: البيدق يهدد الفيل على c4. وبديلها 5.Nxe5 تخسّر الحصان. */
const BEFORE_D3 = 'e2e4 e7e5 g1f3 b8c6 f1c4 d7d6 e1g1 a7a6';
export const THREAT_MOVES = BEFORE_D3.split(' ');
export const THREAT_SCRIPT: TrainingScript = {
  positions: {
    [BEFORE_D3]: line(40, 'd2d3 g8f6'),
    [`${BEFORE_D3} d2d3`]: line(-40, 'g8f6 c2c3'),
    [`${BEFORE_D3} d2d3 b7b5`]: line(92, 'c4d5 g8e7 a2a4'),
    [`${BEFORE_D3} d2d3 b7b5 c4b3`]: line(-50, 'c8b7 a2a4'),
    [`${BEFORE_D3} d2d3 b7b5 c4b3 c8b7`]: line(50, 'a2a4 b5b4'),
    [`${BEFORE_D3} f3e5`]: line(330, 'c6e5 c4b3 g8f6'),
    [`${BEFORE_D3} f3e5 c6e5`]: line(-330, 'c4b3 g8f6 d2d4'),
  },
  probes: {
    'r1bqkbnr/2p2ppp/p1np4/1p2p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 b kq - 0 6': line(
      567,
      'b5c4 d3c4 f8e7 b1c3',
    ),
    // «وش أسوي؟» بعد b5
    'r1bqkbnr/2p2ppp/p1np4/1p2p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 w kq - 0 6': wide(
      [92, 'c4d5 g8e7 a2a4'],
      [80, 'c4b3 g8f6 a2a4'],
    ),
  },
  replies: ['b7b5', 'c8b7'],
};

/** موقف الصورة 02: لا تهديد ولا أكل مجاني، والقلعة على f1 لها مكان أحسن. */
export const QUIET_MOVES =
  'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 c2c3 d7d6 e1g1 a7a6 c4b3 c5a7 h2h3 e8g8 b1d2 h7h6'.split(' ');

/** جواب المحرك الحقيقي لموقف الصورة 02 بـ WIDE_LIMIT، بأول ثلاث نقلات من كل خط. */
export const QUIET_SCRIPT: TrainingScript = {
  positions: { [QUIET_MOVES.join(' ')]: line(27, 'f1e1 c8e6 d2f1') },
  probes: {
    'r1bq1rk1/bpp2pp1/p1np1n1p/4p3/4P3/1BPP1N1P/PP1N1PP1/R1BQ1RK1 w - - 0 10': wide(
      [27, 'f1e1 c8e6 d2f1'],
      [12, 'a2a4 c8e6 f1e1'],
      [12, 'b3c2 c8e6 f1e1'],
      [10, 'd2c4 c6e7 f1e1'],
      [5, 'a2a3 c8e6 f1e1'],
      [0, 'a1b1 c6e7 f1e1'],
      [-3, 'b3a4 c6e7 f1e1'],
      [-11, 'f3h2 c6e7 f1e1'],
    ),
    // لو مرّرت دورك
    'r1bq1rk1/bpp2pp1/p1np1n1p/4p3/4P3/1BPP1N1P/PP1N1PP1/R1BQ1RK1 b - - 0 10': line(
      -3,
      'f8e8 f1e1 c8e6',
    ),
  },
  replies: [],
};

/** 3...Bc5: الوزير والفيل يهددان بكش مات على f2. 4.g3 توقفه، و4.a3 تتركه. */
const BEFORE_ND2 = 'd2d3 e7e5 h2h3 d8h4';
export const MATE_MOVES = BEFORE_ND2.split(' ');
export const MATE_FEN = 'rnb1k1nr/pppp1ppp/8/2b1p3/7q/3P3P/PPPNPPP1/R1BQKBNR w KQkq - 3 4';
export const MATE_SCRIPT: TrainingScript = {
  positions: {
    [BEFORE_ND2]: line(30, 'g1f3 h4d8'),
    [`${BEFORE_ND2} b1d2`]: line(-22, 'h4e7 e2e4'),
    [`${BEFORE_ND2} b1d2 f8c5`]: line(20, 'g2g3 h4d8 e2e4'),
    [`${BEFORE_ND2} b1d2 f8c5 g2g3`]: line(-25, 'h4e7 f1g2 b8c6'),
    [`${BEFORE_ND2} b1d2 f8c5 g2g3 h4e7`]: line(25, 'f1g2 b8c6 c2c3'),
    [`${BEFORE_ND2} b1d2 f8c5 a2a3`]: [{ score: { mate: 1 }, pv: ['c5f2'] }],
  },
  // «وش أسوي؟»: المات تثبته الرقعة، فلا يُطلب «لو مرّرت»
  probes: { [MATE_FEN]: wide([20, 'g2g3 h4d8 e2e4'], [9, 'd2e4 c5b6 e4g3']) },
  replies: ['f8c5', 'h4e7'],
};

/** مباراة تدريب ناقصة، والدور لك بالأبيض. */
export const trainingGame = (
  moves: readonly string[],
  change: Partial<GameRecord> = {},
): GameRecord => ({
  id: '00000000-0000-4000-8000-000000000500',
  startedAt: '2026-12-02T09:00:00.000Z',
  savedAt: '2026-12-02T09:00:00.000Z',
  mode: 'training',
  coachId: 'abu-saleh',
  strength: 700,
  playerColor: 'w',
  moves,
  outcome: null,
  training: EMPTY_LOG,
  ...change,
});

/** يلعب نقلة على الرقعة ويؤكدها. */
export async function playMove(page: Page, uci: string): Promise<void> {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
  await page.getByRole('button', { name: 'العبها' }).click();
}

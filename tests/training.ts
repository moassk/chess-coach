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
  },
  replies: ['b7b5', 'c8b7'],
};

/** موقف الصورة 02: لا تهديد ولا أكل مجاني، والقلعة على f1 لها مكان أحسن. */
export const QUIET_MOVES =
  'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 c2c3 d7d6 e1g1 a7a6 c4b3 c5a7 h2h3 e8g8 b1d2 h7h6'.split(' ');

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

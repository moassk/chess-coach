import type { PlacementRecord } from '../src/data/records';

/** سجل اختبار مستوى للفحص. items معرّفات من البنك أو أي نص. */
export function placement(change: Partial<PlacementRecord> = {}): PlacementRecord {
  return {
    id: 'placement-1',
    startedAt: '2026-12-01T08:00:00.000Z',
    savedAt: '2026-12-01T08:10:00.000Z',
    chosen: 900,
    items: ['a', 'b'],
    answers: ['e2e4', null],
    game: {
      coachId: 'abu-saleh',
      strength: 900,
      playerColor: 'w',
      moves: ['e2e4', 'e7e5'],
      resigned: false,
    },
    result: null,
    ...change,
  };
}

/** اختبار انتهى في هذا الوقت بهذا القياس. */
export const measured = (id: string, finishedAt: string, level: number, chosen = 900) =>
  placement({
    id,
    chosen,
    startedAt: finishedAt.replace('T10', 'T09'),
    savedAt: finishedAt,
    result: { finishedAt, level, margin: 150 },
  });

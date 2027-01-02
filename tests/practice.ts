import type { PracticeRecord } from '../src/data/records';

/** سجل واحد من كل نوع: لغز ينتظر، و«كمّل الفوز» يرجع، وخط افتتاحية متقن. */
export const PRACTICED: readonly PracticeRecord[] = [
  {
    key: 'puzzle:00sHx',
    kind: 'puzzle',
    streak: 1,
    due: '2027-01-02',
    last: '2026-12-30',
    at: '2026-12-30T10:00:00.000Z',
    clean: true,
    level: 912.5,
    stage: 0,
  },
  {
    key: 'win:00000000-0000-4000-8000-000000000001',
    kind: 'win',
    streak: 0,
    due: '2026-12-31',
    last: '2026-12-30',
    at: '2026-12-30T10:05:00.000Z',
    clean: false,
    level: null,
    stage: 0,
  },
  {
    key: 'opening:italian-1',
    kind: 'opening',
    streak: 4,
    due: null,
    last: '2026-12-30',
    at: '2026-12-30T10:10:00.000Z',
    clean: true,
    level: null,
    stage: 3,
  },
];

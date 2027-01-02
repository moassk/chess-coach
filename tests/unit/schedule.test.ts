import { describe, expect, it } from 'vitest';
import type { Drill } from '../../src/coach/drills/collect';
import {
  addDays,
  afterAnswer,
  dayOf,
  scheduleAfter,
  stateAt,
  stateOf,
  withSaneClock,
  type DrillRecord,
} from '../../src/coach/drills/schedule';
import { pickSession, readyDrills, SESSION_SIZE } from '../../src/coach/drills/session';
import type { ReasonKind } from '../../src/coach/explain';
import type { PracticeRecord } from '../../src/data/records';
import { PRACTICED } from '../practice';

const drill = (key: string, loss = 30, kind: ReasonKind | null = null, games = ['م']): Drill => ({
  key,
  loss,
  kind,
  sources: games.map((gameId) => ({ gameId, ply: 3 })),
});
const TODAY = '2026-12-30';

describe('الأيام', () => {
  it('بتاريخ الجهاز، وعبر الشهر والسنة والتوقيت الصيفي', () => {
    expect(dayOf(new Date(2026, 11, 30, 23, 59))).toBe('2026-12-30');
    expect(dayOf(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31');
    expect(addDays(TODAY, 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01');
    let day = '2026-01-01';
    for (let i = 0; i < 365; i += 1) day = addDays(day, 1);
    expect(day).toBe('2027-01-01');
  });
});

describe('متى يرجع', () => {
  const one = drill('س');
  it('صح من أول مرة: 3 أيام، ثم 7، ثم 21، ثم أتقنته', () => {
    let record: DrillRecord | undefined;
    let day = TODAY;
    const waits: (string | null)[] = [];
    for (let i = 0; i < 4; i += 1) {
      record = afterAnswer(record, one, true, day);
      waits.push(record.due);
      day = record.due ?? day;
    }
    expect(waits).toEqual(['2027-01-02', '2027-01-09', '2027-01-30', null]);
    expect(stateOf(one, record, '2030-01-01')).toBe('mastered');
  });

  it('غلط في أي مرحلة: بكرة، ويبدأ من جديد', () => {
    for (const streak of [0, 1, 2, 3]) {
      const before = { key: 'س', streak, due: TODAY, last: '2026-12-01', games: ['م'] };
      const after = afterAnswer(before, one, false, TODAY);
      expect(after).toMatchObject({ streak: 0, due: '2026-12-31' });
      expect(afterAnswer(after, one, true, '2026-12-31').due).toBe('2027-01-03');
    }
  });

  it('حان وقته في يومه وبعده، لا قبله', () => {
    const record = afterAnswer(undefined, one, true, TODAY);
    expect(['2026-12-30', '2027-01-01', '2027-01-02', '2027-05-01'].map((day) => stateOf(one, record, day))).toEqual([
      'waiting',
      'waiting',
      'due',
      'due',
    ]);
  });

  it('صح قبل موعده لا يقدّمه، وغلط قبل موعده يرجّعه', () => {
    const record = afterAnswer(undefined, one, true, TODAY);
    expect(afterAnswer(record, one, true, '2026-12-31')).toMatchObject({ streak: 1, due: '2027-01-02' });
    expect(afterAnswer(record, one, false, '2026-12-31')).toMatchObject({ streak: 0, due: '2027-01-01' });
  });

  it('أتقنته ثم غلطت فيه في مباراة بعدها: جديد. والتدرب عليه بلا مباراة جديدة يبقيه', () => {
    const mastered = { key: 'س', streak: 4, due: null, last: TODAY, games: ['م'] };
    const again = drill('س', 30, null, ['ن', 'م']);
    expect(stateOf(one, mastered, TODAY)).toBe('mastered');
    expect(stateOf(again, mastered, TODAY)).toBe('new');
    expect(afterAnswer(mastered, again, true, TODAY)).toMatchObject({ streak: 1, due: '2027-01-02', games: ['م', 'ن'] });
    expect(afterAnswer(mastered, one, true, TODAY).due).toBeNull();
  });

  it('الساعة رجعت للخلف: لا يضيع تقدم، ولا ينتظر أطول من مدته', () => {
    const future = { key: 'س', streak: 2, due: '2027-06-08', last: '2027-06-01', games: ['م'] };
    const sane = withSaneClock(future, TODAY);
    expect(sane).toEqual({ ...future, last: TODAY, due: '2027-01-06' });
    expect(withSaneClock(sane, TODAY)).toBe(sane);
    expect(withSaneClock({ ...future, due: null }, TODAY).due).toBeNull();
    expect(withSaneClock({ ...future, streak: 0 }, TODAY).due).toBe('2026-12-31');
    // والساعة تقدمت: فقط يحين وقته
    const normal = afterAnswer(undefined, one, true, TODAY);
    expect(withSaneClock(normal, '2028-01-01')).toBe(normal);
  });
});

describe('الدوال نفسها للألغاز والافتتاحيات', () => {
  const [puzzle] = PRACTICED as unknown as [PracticeRecord];
  const answer = (record: PracticeRecord | undefined, clean: boolean, day: string): PracticeRecord => ({
    ...puzzle,
    ...scheduleAfter(record, clean, day),
    clean,
  });

  it('المدد نفسها حتى الإتقان، والغلط يبدأ من جديد، وباقي السجل لا يتغير', () => {
    let record = answer(undefined, true, TODAY);
    const waits: (string | null)[] = [record.due];
    while (record.due) {
      expect(stateAt(record, addDays(record.due, -1))).toBe('waiting');
      expect(stateAt(record, record.due)).toBe('due');
      record = answer(record, true, record.due);
      waits.push(record.due);
    }
    expect(waits).toEqual(['2027-01-02', '2027-01-09', '2027-01-30', null]);
    expect(stateAt(record, '2030-01-01')).toBe('mastered');
    expect(record).toEqual({ ...puzzle, streak: 4, due: null, last: '2027-01-30' });
    expect(answer(record, false, '2027-02-01')).toMatchObject({ streak: 0, due: '2027-02-02' });
    expect(stateAt(undefined, TODAY)).toBe('new');
  });

  it('صح قبل موعده لا يقدّمه، وتمرين بالخطوات نفسها يعطي المواعيد نفسها', () => {
    let drilled: DrillRecord | undefined;
    let practiced: PracticeRecord | undefined;
    for (const [day, clean] of [
      ['2026-12-30', true],
      ['2026-12-31', true],
      ['2027-01-02', true],
      ['2027-01-05', false],
      ['2027-01-06', true],
    ] as const) {
      drilled = afterAnswer(drilled, drill('س'), clean, day);
      practiced = answer(practiced, clean, day);
      const { streak, due, last } = drilled;
      expect(practiced).toMatchObject({ streak, due, last });
    }
    expect(practiced).toMatchObject({ streak: 1, due: '2027-01-09' });
  });

  it('الساعة رجعت للخلف: السجل كامل بموعد من اليوم', () => {
    const future = { ...puzzle, streak: 2, due: '2027-06-08', last: '2027-06-01' };
    expect(withSaneClock(future, TODAY)).toEqual({ ...future, last: TODAY, due: '2027-01-06' });
  });
});

describe('الجلسة', () => {
  const records = (...list: [string, string | null][]) =>
    new Map(list.map(([key, due]) => [key, { key, streak: 1, due, last: '2026-12-20', games: ['م'] }]));

  it('ما حان وقته أولًا ثم الجديد، والأكبر خسارة أولًا، وخمسة أو أقل', () => {
    const drills = [drill('أ', 90), drill('ب', 80, 'hung-piece'), drill('ج', 70, 'pinned'), drill('د', 60, 'missed-mate'), drill('هـ', 50, 'lost-pawn'), drill('و', 40, 'discovered'), drill('ز', 30)];
    const saved = records(['ز', TODAY], ['د', '2026-12-01'], ['أ', '2027-01-05'], ['ب', null]);
    expect(pickSession(drills, saved, TODAY).map(({ key }) => key)).toEqual(['د', 'ز', 'ج', 'هـ', 'و']);
    expect(readyDrills(drills, saved, TODAY)).toHaveLength(5);
    expect(pickSession(drills.slice(0, 2), saved, TODAY)).toEqual([]);
    expect(pickSession(drills, new Map(), TODAY)).toHaveLength(SESSION_SIZE);
  });

  it('ينوّع الأسباب إذا أمكن، ويكمل بالمكرر إذا لا يوجد غيره', () => {
    const same = ['أ', 'ب', 'ج', 'د'].map((key, i) => drill(key, 90 - i, 'hung-piece'));
    const mixed = [...same, drill('هـ', 20, 'missed-mate'), drill('و', 10, 'pinned')];
    expect(pickSession(mixed, new Map(), TODAY).map(({ key }) => key)).toEqual(['أ', 'ب', 'هـ', 'و', 'ج']);
    expect(pickSession(same, new Map(), TODAY)).toHaveLength(4);
    // ما حان وقته لا يسبقه جديد مهما تكرر سببه
    const due = records(['أ', TODAY], ['ب', TODAY], ['ج', TODAY]);
    expect(pickSession(mixed, due, TODAY).slice(0, 3).map(({ key }) => key)).toEqual(['أ', 'ب', 'ج']);
  });

  it('«تدرّب عليها»: السبب وحده، وإذا لم يحن شيء فما ينتظر', () => {
    const drills = [drill('أ', 90, 'hung-piece'), drill('ب', 80, 'pinned'), drill('ج', 70, 'hung-piece')];
    expect(pickSession(drills, new Map(), TODAY, 'hung-piece').map(({ key }) => key)).toEqual(['أ', 'ج']);
    const waiting = records(['أ', '2027-01-09'], ['ج', null]);
    expect(pickSession(drills, waiting, TODAY, 'hung-piece').map(({ key }) => key)).toEqual(['أ']);
    expect(pickSession(drills, records(['أ', null], ['ج', null]), TODAY, 'hung-piece')).toHaveLength(2);
    expect(pickSession(drills, waiting, TODAY, 'missed-mate')).toEqual([]);
  });
});

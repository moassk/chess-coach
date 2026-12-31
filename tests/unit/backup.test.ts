import { describe, expect, it } from 'vitest';
import type { DrillRecord } from '../../src/coach/drills/schedule';
import { gameCountText } from '../../src/coach/countText';
import { BackupError, backupName, readBackup, withAnswers, writeBackup } from '../../src/data/backup';
import { LocalData } from '../../src/data/localData';
import { DEFAULT_CHOICES, type GameRecord, type PlacementRecord, type PracticeRecord } from '../../src/data/records';
import { PRACTICED } from '../practice';
import { DRAWN, LOST, manyGames, UNFINISHED, WON } from '../games';
import { measured, placement } from '../placement';

const NOW = new Date('2026-12-27T17:30:00Z');
const choices = { ...DEFAULT_CHOICES, coachId: 'noura' as const, strengths: { noura: 1200 } };
const fileOf = (
  games: GameRecord[],
  placements: PlacementRecord[] = [],
  drills: DrillRecord[] = [],
  practice: PracticeRecord[] = [],
) => writeBackup({ games, placements, drills, practice, choices }, NOW);

/** يغيّر الملف بعد قراءته كـ JSON. */
function tamper(change: (file: Record<string, any>) => void, games = [WON, UNFINISHED]): string {
  const file = JSON.parse(fileOf(games));
  change(file);
  return JSON.stringify(file);
}
function problemOf(text: string): string {
  try {
    readBackup(text);
  } catch (error) {
    if (error instanceof BackupError) return error.problem;
    throw error;
  }
  return 'accepted';
}

const TRAINED: GameRecord = {
  ...UNFINISHED,
  mode: 'training',
  training: {
    stops: [
      { kind: 'threat', n: 4, returned: [] },
      { kind: 'loss', n: 9, returned: ['e2e4', 'd2d4'] },
    ],
    questions: [{ n: 4, right: true, wrongTaps: 1 }],
  },
};

const emptyDatabase = {
  readAll: async () => ({ games: [], placements: [], drills: [], practice: [], choices: null }),
  write: async () => undefined,
};

const loaded = async (games: GameRecord[]) => {
  const data = new LocalData({ ...emptyDatabase, readAll: async () => ({ games, placements: [], drills: [], practice: [], choices: null }) });
  await data.load();
  return data;
};

describe('ملف النسخة', () => {
  it('50 مباراة وناقصة ذهابًا وإيابًا: نفسها بالضبط', () => {
    const games = [...manyGames(50), UNFINISHED];
    expect(readBackup(fileOf(games))).toEqual({ games, placements: [], drills: [], practice: [], choices });
    expect(backupName(NOW)).toBe('chess-coach-2026-12-27.json');
  });

  it('بدون مباريات: الاختيارات فقط', () => {
    expect(readBackup(fileOf([]))).toEqual({ games: [], placements: [], drills: [], practice: [], choices });
  });

  it.each([
    ['فاضي', ''],
    ['نص عادي', 'مرحبا'],
    ['مقطوع من آخره', fileOf([WON]).slice(0, -40)],
    ['JSON من تطبيق ثاني', '{"app":"other","version":1,"games":[],"choices":{}}'],
    ['قائمة', '[]'],
    ['بدون مباريات', tamper((file) => delete file.games)],
    ['بدون اختيارات', tamper((file) => delete file.choices)],
    ['نقلة غير قانونية', tamper((file) => (file.games[0].moves[3] = 'a1a8'))],
    ['نقلة ناقصة من النص', tamper((file) => file.games[0].moves.splice(10, 1))],
    ['نتيجة لا تطابق الموقف', tamper((file) => (file.games[0].outcome.winner = 'b'))],
    ['منتهية مكتوبة كناقصة', tamper((file) => (file.games[0].outcome = null))],
    [
      'استسلام الخصم',
      tamper((file) => (file.games[1].outcome = { winner: 'w', reason: 'resignation' })),
    ],
    ['مدرب غير معروف', tamper((file) => (file.games[0].coachId = 'toString'))],
    ['قوة خارج المدى', tamper((file) => (file.games[0].strength = 9000))],
    ['تاريخ غلط', tamper((file) => (file.games[0].startedAt = 'أمس'))],
    ['معرّف مكرر', tamper((file) => (file.games[1].id = file.games[0].id))],
    ['إعداد غلط', tamper((file) => (file.choices.settings.coachStops = 40))],
  ])('يرفض: %s', (_, text) => {
    expect(problemOf(text)).toBe('damaged');
  });

  it('ملف من نسخة أحدث له رسالته', () => {
    expect(problemOf(tamper((file) => (file.version = 6)))).toBe('newer');
  });

  it('نسخة الإصدار 1 تُقرأ: مباريات حرة، بلا إعداد «كلام المدرب»', () => {
    const old = tamper((file) => {
      file.version = 1;
      delete file.choices.settings.coachStyle;
    });
    expect(readBackup(old)).toEqual({ games: [WON, UNFINISHED], placements: [], drills: [], practice: [], choices });
  });

  it('نسخة الإصدار 2 تُقرأ كما هي: حرة وتدريب', () => {
    const old = tamper((file) => (file.version = 2), [WON, TRAINED]);
    expect(readBackup(old)).toEqual({ games: [WON, TRAINED], placements: [], drills: [], practice: [], choices });
  });

  it('المصنفة: نفسها ذهابًا وإيابًا، وترجع معها النقاط نفسها', async () => {
    const rated = manyGames(12).map((game): GameRecord => ({ ...game, mode: 'rated' }));
    const from = await loaded(rated);
    const file = readBackup(writeBackup({ games: rated, placements: [], drills: [], practice: [], choices }, NOW));
    expect(file).toEqual({ games: rated, placements: [], drills: [], practice: [], choices });
    const to = await loaded([]);
    to.restore(file);
    expect(from.snapshot.rating.ratedGames).toBe(12);
    expect(from.snapshot.rating.points).not.toBe(700);
    expect(to.snapshot.rating).toEqual(from.snapshot.rating);
  });

  it('اختبار المستوى: الناقص والمنتهي بأجوبتهما ونقلاتهما، نفسها ذهابًا وإيابًا', () => {
    const tests = [measured('t', '2026-12-05T10:00:00.000Z', 940), placement()];
    expect(readBackup(fileOf([WON], tests))).toEqual({ games: [WON], placements: tests, choices, drills: [], practice: [] });
  });

  it('نسخة قبل الخطوة 7 بلا اختبارات: تُقرأ كلها، ولا يضيع شيء على الجهاز', async () => {
    const mine = measured('t', '2026-12-05T10:00:00.000Z', 940);
    const old = tamper((file) => {
      file.version = 2;
      delete file.placements;
    });
    const data = await loaded([TRAINED]);
    data.savePlacement(mine);
    data.restore(readBackup(old));
    expect(data.snapshot.games).toHaveLength(2);
    expect(data.snapshot.placements).toEqual([mine]);
  });

  it.each([
    ['بلا اختبارات في الإصدار 3', (file: any) => delete file.placements],
    ['أجوبة أكثر من المواقف', (file: any) => (file.placements[0].items = [])],
    ['نقلة غير قانونية', (file: any) => (file.placements[0].game.moves = ['e2e5'])],
    ['نتيجة بلا هامش', (file: any) => (file.placements[0].result = { finishedAt: NOW, level: 700 })],
  ])('يرفض اختبارًا خربانًا: %s', (_, change) => {
    const file = JSON.parse(fileOf([WON], [placement()]));
    change(file);
    expect(problemOf(JSON.stringify(file))).toBe('damaged');
  });

  it('مباراة التدريب بتوقفاتها وأسئلتها: نفسها ذهابًا وإيابًا', () => {
    expect(readBackup(fileOf([TRAINED]))).toEqual({ games: [TRAINED], placements: [], drills: [], practice: [], choices });
  });

  it('أزمنة النقلات مع مباراتها، وبدونها كما هي، والعدد أو القيمة الغلط تُرفض', () => {
    const [game] = manyGames(1) as [GameRecord];
    const trip = (record: GameRecord) =>
      readBackup(writeBackup({ games: [record], placements: [], drills: [], practice: [], choices: DEFAULT_CHOICES }, new Date())).games[0];
    for (const [playerColor, own] of [['w', Math.ceil(game.moves.length / 2)], ['b', Math.floor(game.moves.length / 2)]] as const) {
      const base = { ...game, playerColor, outcome: game.outcome && { ...game.outcome } };
      const times = Array.from({ length: own }, (_, i) => (i === 0 ? null : 1000 + i));
      expect(trip({ ...base, times })).toEqual({ ...base, times });
      expect(trip(base)).toEqual(base);
      expect(trip(base)).not.toHaveProperty('times');
      for (const bad of [times.slice(1), [...times, 5], times.map(() => -1), times.map(() => 1.5), 'x']) {
        expect(() => trip({ ...base, times: bad as number[] })).toThrow();
      }
    }
  });

  it('أجوبة المراجعة مع مباراتها، وجواب غير معروف يُرفض', () => {
    const answered: GameRecord = { ...WON, answers: [{ n: 20, intent: 'missed-threat' }] };
    expect(readBackup(fileOf([answered]))).toEqual({ games: [answered], placements: [], drills: [], practice: [], choices });
    const broken = tamper((file) => (file.games[0].answers[0].intent = 'x'), [answered]);
    expect(problemOf(broken)).toBe('damaged');
  });

  it.each([
    ['بلا سجل', (game: any) => delete game.training],
    ['نوع توقف غير معروف', (game: any) => (game.training.stops[0].kind = 'x')],
    ['رقم نقلة غلط', (game: any) => (game.training.stops[0].n = -1)],
    ['سؤال بلا جواب', (game: any) => delete game.training.questions[0].right],
    ['وضع غير معروف', (game: any) => (game.mode = 'blitz')],
  ])('يرفض سجل تدريب خربان: %s', (_, change) => {
    expect(problemOf(tamper((file) => change(file.games[0]), [TRAINED]))).toBe('damaged');
  });
});

describe('الاسترجاع', () => {
  async function deviceWith(games: GameRecord[]) {
    const data = new LocalData(emptyDatabase);
    await data.load();
    for (const game of games) data.saveGame(game);
    return data;
  }
  const ids = (data: LocalData) => data.snapshot.games.map((game) => game.id);

  it('يضيف الناقص ولا يحذف الموجود', async () => {
    const all = manyGames(6);
    const data = await deviceWith(all.slice(3));
    const result = data.restore({ games: all.slice(0, 5), placements: [], drills: [], practice: [], choices });
    expect(result).toEqual({ added: 3, kept: 2 });
    expect(ids(data)).toEqual(all.map((game) => game.id));
    expect(data.snapshot.choices).toMatchObject({ coachId: 'noura', strengths: { noura: 1200 } });
  });

  it('اختبار المستوى: الأكمل يغلب، والمنتهي لا يتغير', async () => {
    const data = await deviceWith([]);
    const restore = (one: PlacementRecord) => data.restore({ games: [], placements: [one], drills: [], practice: [], choices });
    restore(placement());
    restore(placement({ answers: ['e2e4'], game: { ...placement().game, moves: [] } }));
    expect(data.snapshot.placements).toEqual([placement()]);
    const done = placement({ result: { finishedAt: '2026-12-01T08:10:00.000Z', level: 800, margin: 90 } });
    restore(done);
    restore({ ...done, answers: [null, null] });
    expect(data.snapshot.placements).toEqual([done]);
  });

  it('نفس الملف مرتين لا يكرر شيئًا', async () => {
    const data = await deviceWith([]);
    const backup = { games: manyGames(5), placements: [], drills: [], practice: [], choices };
    expect(data.restore(backup)).toEqual({ added: 5, kept: 0 });
    expect(data.restore(backup)).toEqual({ added: 0, kept: 5 });
    expect(ids(data)).toHaveLength(5);
  });

  it('نسخة أقدم من المباراة لا ترجّعها للخلف، ونسخة أكملتها تكملها', async () => {
    const older = { ...UNFINISHED, moves: UNFINISHED.moves.slice(0, 8) };
    const data = await deviceWith([UNFINISHED]);
    expect(data.restore({ games: [older], placements: [], drills: [], practice: [], choices })).toEqual({ added: 0, kept: 1 });
    expect(data.snapshot.unfinished.free?.moves).toHaveLength(20);

    const behind = await deviceWith([older]);
    expect(behind.restore({ games: [UNFINISHED], placements: [], drills: [], practice: [], choices })).toEqual({ added: 1, kept: 0 });
    expect(behind.snapshot.unfinished.free?.moves).toHaveLength(20);
    // نفس المعرّف بنقلات مختلفة: يبقى الموجود
    const other = { ...UNFINISHED, moves: DRAWN.moves, outcome: DRAWN.outcome };
    expect(behind.restore({ games: [other], placements: [], drills: [], practice: [], choices })).toEqual({ added: 0, kept: 1 });
  });

  it('التمارين ترجع كما هي، والأحدث تدريبًا يغلب، ونسخة قديمة بلا تمارين تُسترجع', async () => {
    const key = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq -';
    const drill = { key, streak: 2, due: '2027-01-06', last: '2026-12-30', games: [WON.id] };
    const done = { ...drill, key: key.replace('w', 'b'), streak: 4, due: null };
    expect(readBackup(fileOf([WON], [], [drill, done])).drills).toEqual([drill, done]);

    const data = await loaded([WON]);
    data.restore(readBackup(fileOf([WON], [], [drill])));
    expect(data.snapshot.drills.get(key)).toEqual(drill);
    data.restore(readBackup(fileOf([WON], [], [{ ...drill, streak: 0, last: '2026-12-29' }])));
    expect(data.snapshot.drills.get(key)).toEqual(drill);
    data.restore(readBackup(fileOf([WON], [], [{ ...drill, streak: 3, last: '2027-01-07' }])));
    expect(data.snapshot.drills.get(key)?.streak).toBe(3);

    const old = tamper((file) => {
      file.version = 3;
      delete file.drills;
    });
    expect(readBackup(old)).toMatchObject({ drills: [], practice: [], games: [WON, UNFINISHED] });
    for (const change of [{ key: 'x' }, { due: 'بكرة' }, { last: null }, { streak: -1 }, { games: 'x' }]) {
      const file = JSON.parse(fileOf([WON], [], [drill]));
      Object.assign(file.drills[0], change);
      expect(problemOf(JSON.stringify(file))).toBe('damaged');
    }
  });

  it('الألغاز و«كمّل الفوز» والافتتاحيات ترجع كما هي، والأحدث جوابًا يغلب', async () => {
    expect(readBackup(fileOf([WON], [], [], [...PRACTICED])).practice).toEqual(PRACTICED);
    const [puzzle] = PRACTICED as unknown as [PracticeRecord];
    const data = await loaded([WON]);
    const restore = (record: PracticeRecord) => data.restore(readBackup(fileOf([], [], [], [record])));
    const saved = () => data.snapshot.practice.get(puzzle.key);
    restore(puzzle);
    expect(saved()).toEqual(puzzle);
    // اليوم نفسه، وقبله بساعة
    restore({ ...puzzle, streak: 0, at: '2026-12-30T09:00:00.000Z' });
    expect(saved()).toEqual(puzzle);
    restore({ ...puzzle, streak: 2, at: '2026-12-30T11:00:00.000Z' });
    expect(saved()?.streak).toBe(2);
  });

  it.each([
    ['مفتاح لا يطابق نوعه', { key: 'win:7' }],
    ['مفتاح بلا رقم', { key: 'puzzle:' }],
    ['نوع غير معروف', { kind: 'x', key: 'x:1' }],
    ['موعد غلط', { due: 'بكرة' }],
    ['وقت غلط', { at: 'أمس' }],
    ['صح أو غلط ناقص', { clean: null }],
    ['مستوى نص', { level: '900' }],
    ['مرحلة سالبة', { stage: -1 }],
  ])('يرفض سجلًا خربانًا: %s', (_, change) => {
    const file = JSON.parse(fileOf([], [], [], [...PRACTICED]));
    Object.assign(file.practice[0], change);
    expect(problemOf(JSON.stringify(file))).toBe('damaged');
  });

  it('تنبيهات المدرب وخططه وخط الافتتاحية: نفسها ذهابًا وإيابًا، والغلط يُرفض', () => {
    const game: GameRecord = {
      ...TRAINED,
      opening: 'italian-1',
      training: {
        stops: [],
        questions: [],
        alerts: [{ kind: 'missed-mate', n: 7 }, { kind: 'stalemate', n: 40 }, { kind: 'mate-threat', n: 9 }],
        plans: [{ kind: 'open-file', from: 8, to: 12 }, { kind: 'castle', from: 13, to: null }],
      },
    };
    expect(readBackup(fileOf([game])).games).toEqual([game]);
    for (const change of [
      (one: any) => (one.opening = ''),
      (one: any) => (one.training.alerts[0].kind = 'x'),
      (one: any) => (one.training.alerts = 'x'),
      (one: any) => (one.training.plans[0].to = 3),
      (one: any) => delete one.training.plans[0].kind,
    ]) {
      expect(problemOf(tamper((file) => change(file.games[0]), [game]))).toBe('damaged');
    }
  });

  it('«المدرب ساكت» من الاختيارات، والإصدار 4 بلاه وبلا ألغاز يُقرأ كما هو', () => {
    const quiet = { ...choices, coachQuiet: true };
    const file = writeBackup({ games: [TRAINED], placements: [], drills: [], practice: [...PRACTICED], choices: quiet }, NOW);
    expect(readBackup(file).choices).toEqual(quiet);
    const old = JSON.parse(file);
    old.version = 4;
    delete old.practice;
    delete old.choices.coachQuiet;
    expect(readBackup(JSON.stringify(old))).toEqual({ games: [TRAINED], placements: [], drills: [], practice: [], choices });
    expect(problemOf(JSON.stringify({ ...old, choices: { ...old.choices, coachQuiet: 'نعم' } }))).toBe('damaged');
    // في 5 المخزن لازم موجود
    expect(problemOf(JSON.stringify({ ...old, version: 5 }))).toBe('damaged');
  });

  it('مباراة تُركت بلا نتيجة: ترجع كما هي، ولا يكملها ملف أقدم، وتُنهي الناقصة نفسها', async () => {
    const left: GameRecord = { ...UNFINISHED, abandoned: true };
    expect(readBackup(fileOf([left])).games).toEqual([left]);
    const data = await loaded([left]);
    const longer = { ...UNFINISHED, moves: WON.moves.slice(0, 22) };
    expect(data.restore({ games: [longer], placements: [], drills: [], practice: [], choices })).toEqual({ added: 0, kept: 1 });
    expect(data.snapshot.unfinished.free).toBeNull();
    const open = await loaded([UNFINISHED]);
    expect(open.restore({ games: [left], placements: [], drills: [], practice: [], choices })).toEqual({ added: 1, kept: 0 });
    expect(open.snapshot.unfinished.free).toBeNull();
    // لا نتيجة معها، وليست مصنفة
    for (const change of [{ outcome: WON.outcome }, { mode: 'rated' }, { abandoned: 'نعم' }]) {
      expect(problemOf(tamper((file) => Object.assign(file.games[0], change), [left]))).toBe('damaged');
    }
  });

  it('«تخطّى» محفوظ من نسخة سابقة ليس جوابًا: جواب الملف يحل محله، ولا يحل هو محل شيء', () => {
    const skipped: GameRecord = { ...WON, answers: [{ n: 20, intent: 'skip' }] };
    const answered: GameRecord = { ...WON, answers: [{ n: 20, intent: 'attack' }] };
    expect(withAnswers(skipped, answered)?.answers).toEqual([{ n: 20, intent: 'attack' }]);
    expect(withAnswers(answered, skipped)).toBeNull();
    expect(withAnswers({ ...WON }, skipped)).toBeNull();
    // والملف القديم ما زال يُقرأ
    expect(readBackup(fileOf([skipped])).games).toHaveLength(1);
  });

  it('أجوبة المراجعة من الملف تنضاف للمباراة نفسها، والموجود منها يبقى', async () => {
    const mine: GameRecord = { ...WON, answers: [{ n: 20, intent: 'attack' }] };
    const theirs: GameRecord = {
      ...WON,
      answers: [
        { n: 13, intent: 'unsure' },
        { n: 20, intent: 'protect' },
      ],
    };
    const data = await deviceWith([mine]);
    expect(data.restore({ games: [theirs], placements: [], drills: [], practice: [], choices })).toEqual({ added: 1, kept: 0 });
    expect(data.snapshot.games[0]?.answers).toEqual([
      { n: 13, intent: 'unsure' },
      { n: 20, intent: 'attack' },
    ]);
    expect(data.restore({ games: [theirs], placements: [], drills: [], practice: [], choices })).toEqual({ added: 0, kept: 1 });
    // مباراة ثانية بالمعرّف نفسه لا تعطي أجوبتها
    const other = { ...theirs, moves: DRAWN.moves, outcome: DRAWN.outcome };
    expect((await deviceWith([WON])).restore({ games: [other], placements: [], drills: [], practice: [], choices })).toEqual({
      added: 0,
      kept: 1,
    });
  });

  it('الملف لا يرجّع أول دخول لمن تجاوزها', async () => {
    const data = await deviceWith([]);
    data.changeChoices({ welcomed: true });
    data.restore({ games: [], placements: [], drills: [], practice: [], choices });
    expect(data.snapshot.choices.welcomed).toBe(true);
  });
});

it('آخر مباراة مكتملة هي اللي تعرضها شاشة النهاية', async () => {
  const data = new LocalData(emptyDatabase);
  data.saveGame(LOST);
  data.saveGame(UNFINISHED);
  expect(data.snapshot.lastFinished?.id).toBe(LOST.id);
});

it('عدد المباريات بالعربي', () => {
  expect([0, 1, 2, 3, 10, 11, 50, 100, 103].map(gameCountText)).toEqual([
    'ولا مباراة',
    'مباراة وحدة',
    'مباراتين',
    '3 مباريات',
    '10 مباريات',
    '11 مباراة',
    '50 مباراة',
    '100 مباراة',
    '103 مباريات',
  ]);
});

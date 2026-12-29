import { describe, expect, it } from 'vitest';
import { gameCountText } from '../../src/coach/countText';
import { BackupError, backupName, readBackup, writeBackup } from '../../src/data/backup';
import { LocalData } from '../../src/data/localData';
import { DEFAULT_CHOICES, type GameRecord } from '../../src/data/records';
import { DRAWN, LOST, manyGames, UNFINISHED, WON } from '../games';

const NOW = new Date('2026-12-27T17:30:00Z');
const choices = { ...DEFAULT_CHOICES, coachId: 'noura' as const, strengths: { noura: 1200 } };
const fileOf = (games: GameRecord[]) => writeBackup({ games, choices }, NOW);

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
  readAll: async () => ({ games: [], choices: null }),
  write: async () => undefined,
};

const loaded = async (games: GameRecord[]) => {
  const data = new LocalData({ ...emptyDatabase, readAll: async () => ({ games, choices: null }) });
  await data.load();
  return data;
};

describe('ملف النسخة', () => {
  it('50 مباراة وناقصة ذهابًا وإيابًا: نفسها بالضبط', () => {
    const games = [...manyGames(50), UNFINISHED];
    expect(readBackup(fileOf(games))).toEqual({ games, choices });
    expect(backupName(NOW)).toBe('chess-coach-2026-12-27.json');
  });

  it('بدون مباريات: الاختيارات فقط', () => {
    expect(readBackup(fileOf([]))).toEqual({ games: [], choices });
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
    expect(problemOf(tamper((file) => (file.version = 4)))).toBe('newer');
  });

  it('نسخة الإصدار 1 تُقرأ: مباريات حرة، بلا إعداد «كلام المدرب»', () => {
    const old = tamper((file) => {
      file.version = 1;
      delete file.choices.settings.coachStyle;
    });
    expect(readBackup(old)).toEqual({ games: [WON, UNFINISHED], choices });
  });

  it('نسخة الإصدار 2 تُقرأ كما هي: حرة وتدريب', () => {
    const old = tamper((file) => (file.version = 2), [WON, TRAINED]);
    expect(readBackup(old)).toEqual({ games: [WON, TRAINED], choices });
  });

  it('المصنفة: نفسها ذهابًا وإيابًا، وترجع معها النقاط نفسها', async () => {
    const rated = manyGames(12).map((game): GameRecord => ({ ...game, mode: 'rated' }));
    const from = await loaded(rated);
    const file = readBackup(writeBackup({ games: rated, choices }, NOW));
    expect(file).toEqual({ games: rated, choices });
    const to = await loaded([]);
    to.restore(file);
    expect(from.snapshot.rating.ratedGames).toBe(12);
    expect(from.snapshot.rating.points).not.toBe(700);
    expect(to.snapshot.rating).toEqual(from.snapshot.rating);
  });

  it('مباراة التدريب بتوقفاتها وأسئلتها: نفسها ذهابًا وإيابًا', () => {
    expect(readBackup(fileOf([TRAINED]))).toEqual({ games: [TRAINED], choices });
  });

  it('أجوبة المراجعة مع مباراتها، وجواب غير معروف يُرفض', () => {
    const answered: GameRecord = { ...WON, answers: [{ n: 20, intent: 'missed-threat' }] };
    expect(readBackup(fileOf([answered]))).toEqual({ games: [answered], choices });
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
    const result = data.restore({ games: all.slice(0, 5), choices });
    expect(result).toEqual({ added: 3, kept: 2 });
    expect(ids(data)).toEqual(all.map((game) => game.id));
    expect(data.snapshot.choices).toMatchObject({ coachId: 'noura', strengths: { noura: 1200 } });
  });

  it('نفس الملف مرتين لا يكرر شيئًا', async () => {
    const data = await deviceWith([]);
    const backup = { games: manyGames(5), choices };
    expect(data.restore(backup)).toEqual({ added: 5, kept: 0 });
    expect(data.restore(backup)).toEqual({ added: 0, kept: 5 });
    expect(ids(data)).toHaveLength(5);
  });

  it('نسخة أقدم من المباراة لا ترجّعها للخلف، ونسخة أكملتها تكملها', async () => {
    const older = { ...UNFINISHED, moves: UNFINISHED.moves.slice(0, 8) };
    const data = await deviceWith([UNFINISHED]);
    expect(data.restore({ games: [older], choices })).toEqual({ added: 0, kept: 1 });
    expect(data.snapshot.unfinished.free?.moves).toHaveLength(20);

    const behind = await deviceWith([older]);
    expect(behind.restore({ games: [UNFINISHED], choices })).toEqual({ added: 1, kept: 0 });
    expect(behind.snapshot.unfinished.free?.moves).toHaveLength(20);
    // نفس المعرّف بنقلات مختلفة: يبقى الموجود
    const other = { ...UNFINISHED, moves: DRAWN.moves, outcome: DRAWN.outcome };
    expect(behind.restore({ games: [other], choices })).toEqual({ added: 0, kept: 1 });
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
    expect(data.restore({ games: [theirs], choices })).toEqual({ added: 1, kept: 0 });
    expect(data.snapshot.games[0]?.answers).toEqual([
      { n: 13, intent: 'unsure' },
      { n: 20, intent: 'attack' },
    ]);
    expect(data.restore({ games: [theirs], choices })).toEqual({ added: 0, kept: 1 });
    // مباراة ثانية بالمعرّف نفسه لا تعطي أجوبتها
    const other = { ...theirs, moves: DRAWN.moves, outcome: DRAWN.outcome };
    expect((await deviceWith([WON])).restore({ games: [other], choices })).toEqual({
      added: 0,
      kept: 1,
    });
  });

  it('الملف لا يرجّع أول دخول لمن تجاوزها', async () => {
    const data = await deviceWith([]);
    data.changeChoices({ welcomed: true });
    data.restore({ games: [], choices });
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

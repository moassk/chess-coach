import type { DrillRecord } from '../../src/coach/drills/schedule';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Changes, Database, SavedData } from '../../src/data/database';
import { LocalData } from '../../src/data/localData';
import {
  DEFAULT_CHOICES,
  type Choices,
  type GameRecord,
  type PlacementRecord,
  type PracticeRecord,
} from '../../src/data/records';
import { placement } from '../placement';
import { PRACTICED } from '../practice';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** قاعدة في الذاكرة، تتعطل بأمر. */
class FakeDatabase implements Database {
  games = new Map<string, GameRecord>();
  placements = new Map<string, PlacementRecord>();
  drills = new Map<string, DrillRecord>();
  practice = new Map<string, PracticeRecord>();
  choices: Partial<Choices> | null = null;
  broken = false;
  hangs = false;
  writes = 0;

  async #work<T>(result: () => T): Promise<T> {
    if (this.hangs) await new Promise(() => undefined);
    await Promise.resolve();
    if (this.broken) throw new Error('القرص ممتلئ');
    return result();
  }
  readAll = (): Promise<SavedData> =>
    this.#work(() => ({
      games: [...this.games.values()],
      placements: [...this.placements.values()],
      drills: [...this.drills.values()],
      practice: [...this.practice.values()],
      choices: this.choices,
    }));
  write = ({ clear, games, placements, drills, forgotten, practice, forgottenPractice, choices }: Changes) =>
    this.#work(() => {
      this.writes += 1;
      if (clear) {
        this.games.clear();
        this.placements.clear();
        this.drills.clear();
        this.practice.clear();
        this.choices = null;
      }
      for (const game of games) this.games.set(game.id, game);
      for (const placement of placements) this.placements.set(placement.id, placement);
      for (const drill of drills) this.drills.set(drill.key, drill);
      for (const key of forgotten) this.drills.delete(key);
      for (const record of practice) this.practice.set(record.key, record);
      for (const key of forgottenPractice) this.practice.delete(key);
      if (choices) this.choices = choices;
    });
}

const game = (id: string, change: Partial<GameRecord> = {}): GameRecord => ({
  id,
  startedAt: `2026-12-27T10:00:0${id}.000Z`,
  savedAt: '',
  mode: 'free',
  coachId: 'abu-saleh',
  strength: 700,
  playerColor: 'w',
  moves: ['e2e4'],
  outcome: null,
  ...change,
});
const lost = { winner: 'b', reason: 'resignation' } as const;

async function open(database = new FakeDatabase(), askPersistence = () => undefined) {
  const data = new LocalData(database, askPersistence);
  await data.load();
  return { data, database };
}

describe('أول تشغيل والقراءة', () => {
  it('بدون بيانات: اختيارات البداية، وأول مباراة بالأبيض', async () => {
    const { data } = await open();
    expect(data.snapshot).toEqual({
      choices: DEFAULT_CHOICES,
      games: [],
      placements: [],
      drills: new Map(),
      practice: new Map(),
      unfinished: { free: null, training: null, rated: null },
      rating: { points: 700, ratedGames: 0, steps: new Map() },
      lastFinished: null,
      saveFailed: false,
    });
    expect(data.nextColor('free')).toBe('w');
  });

  it('المباراة الناقصة ترجع، واللون عكس آخر مباراة', async () => {
    const database = new FakeDatabase();
    database.games.set('2', game('2', { playerColor: 'b' }));
    database.games.set('1', game('1', { outcome: lost }));
    const { data } = await open(database);
    expect(data.snapshot.games.map(({ id }) => id)).toEqual(['1', '2']);
    expect(data.snapshot.unfinished.free?.id).toBe('2');
    expect(data.nextColor('free')).toBe('w');
  });

  it('مباراة ناقصة لكل وضع، وكل وضع يبدّل لونه وحده', async () => {
    const { data } = await open();
    data.saveGame(game('1'));
    data.saveGame(game('2', { mode: 'training' }));
    data.saveGame(game('3', { mode: 'training', playerColor: 'b' }));
    expect(data.snapshot.unfinished.free?.id).toBe('1');
    expect(data.snapshot.unfinished.training?.id).toBe('3');
    expect([data.nextColor('free'), data.nextColor('training')]).toEqual(['b', 'w']);
    data.saveGame(game('3', { mode: 'training', playerColor: 'b', outcome: lost }));
    expect(data.snapshot.unfinished.free?.id).toBe('1');
  });

  it('نقاطك من المصنفات المنتهية وحدها، وترجع نفسها بعد القراءة', async () => {
    const { data, database } = await open();
    const won = { winner: 'w', reason: 'checkmate' } as const;
    data.saveGame(game('1', { outcome: won }));
    data.saveGame(game('2', { mode: 'training', outcome: lost }));
    data.saveGame(game('3', { mode: 'rated' }));
    expect(data.snapshot.rating).toMatchObject({ points: 700, ratedGames: 0 });
    expect(data.snapshot.unfinished.rated?.id).toBe('3');
    data.saveGame(game('3', { mode: 'rated', outcome: won }));
    const { points, steps } = data.snapshot.rating;
    expect(points).toBeGreaterThan(700);
    expect(steps.get('3')).toEqual({ before: 700, after: points, n: 1 });
    // بالأسود: نتيجة «b» فوز لك
    const mated = { winner: 'b', reason: 'checkmate' } as const;
    data.saveGame(game('4', { mode: 'rated', playerColor: 'b', outcome: mated }));
    expect(data.snapshot.rating.points).toBeGreaterThan(points);
    await data.settled();
    const again = await open(database);
    expect(again.data.snapshot.rating).toEqual(data.snapshot.rating);
    data.clear();
    expect(data.snapshot.rating).toMatchObject({ points: 700, ratedGames: 0 });
  });

  it('اختبار المستوى يُحفظ بعد كل خطوة ويرجع، والمسح يمسحه', async () => {
    const { data, database } = await open();
    data.savePlacement(placement({ answers: [] }));
    data.savePlacement(placement());
    await data.settled();
    const again = await open(database);
    expect(again.data.snapshot.placements).toEqual([placement()]);
    expect(again.data.snapshot.rating.points).toBe(900);
    again.data.clear();
    await again.data.settled();
    expect(database.placements.size).toBe(0);
    expect(again.data.snapshot.rating.points).toBe(700);
  });

  it('سجل خربان لا يوقف التطبيق ولا يُحذف', async () => {
    const database = new FakeDatabase();
    database.games.set('1', game('1', { moves: ['e2e5'] }));
    const { data } = await open(database);
    expect(data.snapshot.unfinished.free).toBeNull();
    expect(data.snapshot.games).toHaveLength(1);
  });

  it('إعداد جديد في تحديث للتطبيق يأخذ قيمته الأولى', async () => {
    const database = new FakeDatabase();
    database.choices = { coachId: 'noura', settings: { coachStops: 2 } as Choices['settings'] };
    const { data } = await open(database);
    expect(data.snapshot.choices).toMatchObject({ coachId: 'noura', welcomed: false, strengths: {} });
    expect(data.snapshot.choices.settings).toEqual({
      coachStops: 2,
      coachStyle: 'chatty',
      confirmMove: true,
      coordinates: true,
    });
  });
});

describe('الحفظ', () => {
  it('جواب المراجعة يُحفظ مع مباراته بترتيب النقلات، والجديد يحل محل القديم', async () => {
    const { data, database } = await open();
    data.saveGame(game('1', { outcome: lost }));
    data.saveAnswer('1', { n: 9, intent: 'attack' });
    data.saveAnswer('1', { n: 4, intent: 'unsure' });
    data.saveAnswer('1', { n: 9, intent: 'missed-threat' });
    data.saveAnswer('غير موجودة', { n: 1, intent: 'skip' });
    await data.settled();
    const saved = database.games.get('1');
    expect(saved?.answers).toEqual([
      { n: 4, intent: 'unsure' },
      { n: 9, intent: 'missed-threat' },
    ]);
    expect(saved).toMatchObject({ moves: ['e2e4'], outcome: lost, mode: 'free' });
    expect(database.games.size).toBe(1);
  });

  it('كل نقلة تنكتب، وآخر نسخة هي اللي تبقى', async () => {
    const { data, database } = await open();
    data.saveGame(game('1'));
    data.saveGame(game('1', { moves: ['e2e4', 'e7e5'] }));
    data.saveGame(game('1', { moves: ['e2e4', 'e7e5', 'g1f3'] }));
    await data.settled();
    expect(database.games.get('1')?.moves).toHaveLength(3);
    expect(data.snapshot.saveFailed).toBe(false);
  });

  it('كل تغيير يبدأ كتابته فورًا، بدون انتظار اللي قبله', async () => {
    const { data, database } = await open();
    const started: number[] = [];
    const write = database.write;
    database.write = (changes) => {
      started.push(changes.games[0]?.moves.length ?? 0);
      return write(changes);
    };
    data.saveGame(game('1'));
    data.saveGame(game('1', { moves: ['e2e4', 'e7e5'] }));
    // قبل أي انتظار: الكتابتان بدأتا
    expect(started).toEqual([1, 2]);
    await data.settled();
  });

  it('كتابة قديمة فشلت لا ترجع فوق الجديدة', async () => {
    const { data, database } = await open();
    const write = database.write;
    let calls = 0;
    database.write = async (changes) => {
      calls += 1;
      if (calls === 1) {
        // الأولى تفشل متأخرة، بعد ما نجحت الثانية
        await vi.advanceTimersByTimeAsync(10);
        throw new Error('انقطع الاتصال');
      }
      return write(changes);
    };
    data.saveGame(game('1'));
    data.saveGame(game('1', { moves: ['e2e4', 'e7e5'] }));
    await data.settled();
    expect(database.games.get('1')?.moves).toHaveLength(2);
    expect(data.snapshot.saveFailed).toBe(false);
  });

  it('الفشل يظهر، وما يضيع شي، وينحفظ لوحده لما يرجع القرص', async () => {
    const { data, database } = await open();
    database.broken = true;
    data.saveGame(game('1'));
    await data.settled();
    expect(data.snapshot.saveFailed).toBe(true);
    expect(data.snapshot.unfinished.free?.id).toBe('1');

    // نجاح حفظ الاختيارات وحدها ما يخفي فشل المباراة: الاثنان ينكتبان معًا
    database.broken = false;
    await vi.advanceTimersByTimeAsync(5000);
    await data.settled();
    expect(data.snapshot.saveFailed).toBe(false);
    expect(database.games.has('1')).toBe(true);
  });

  it('طلب التخزين الدائم مرة وحدة، مع أول مباراة', async () => {
    const ask = vi.fn();
    const { data } = await open(new FakeDatabase(), ask);
    data.changeChoices({ welcomed: true });
    expect(ask).not.toHaveBeenCalled();
    data.saveGame(game('1'));
    data.saveGame(game('1', { moves: ['e2e4', 'e7e5'] }));
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('امسح التقدم يمسح الجهاز والذاكرة، والحفظ بعده يعمل', async () => {
    const database = new FakeDatabase();
    database.games.set('1', game('1'));
    database.choices = { ...DEFAULT_CHOICES, welcomed: true };
    const { data } = await open(database);
    data.clear();
    data.saveGame(game('2'));
    await data.settled();
    expect([...database.games.keys()]).toEqual(['2']);
    expect(data.snapshot.choices.welcomed).toBe(false);
  });
});

describe('قاعدة معطّلة عند الفتح', () => {
  it('التطبيق يفتح والرسالة تظهر، والاختيارات القديمة ما تنمسح', async () => {
    const database = new FakeDatabase();
    database.choices = { ...DEFAULT_CHOICES, coachId: 'noura', welcomed: true };
    database.games.set('1', game('1'));
    database.broken = true;
    const { data } = await open(database);
    expect(data.snapshot).toMatchObject({ saveFailed: true, games: [] });

    // تغيير واحد بعد ما رجعت القاعدة: يُقرأ القديم أولًا ثم يُضاف التغيير
    database.broken = false;
    data.changeChoices({ strengths: { noura: 1200 } });
    await data.settled();
    expect(database.choices).toMatchObject({ coachId: 'noura', welcomed: true });
    expect(database.choices).toMatchObject({ strengths: { noura: 1200 } });
    expect(data.snapshot.unfinished.free?.id).toBe('1');
    expect(data.snapshot.saveFailed).toBe(false);
  });

  it('قاعدة معلّقة بدون رد: ما توقف التطبيق أكثر من 3 ثوان', async () => {
    const database = new FakeDatabase();
    database.hangs = true;
    const data = new LocalData(database);
    const loading = data.load();
    await vi.advanceTimersByTimeAsync(3000);
    await loading;
    expect(data.snapshot.saveFailed).toBe(true);
  });
});

describe('التمارين', () => {
  const record = (key: string, change: Partial<DrillRecord> = {}): DrillRecord => ({
    key,
    streak: 1,
    due: '2027-01-02',
    last: '2026-12-30',
    games: ['1'],
    ...change,
  });

  it('تُحفظ وترجع، وتُحذف بمفتاحها، ولا تمس المباريات', async () => {
    const { data, database } = await open();
    data.saveGame(game('1', { outcome: lost }));
    data.saveDrills([record('س'), record('ص')]);
    data.forgetDrills(['س', 'غير موجود']);
    await data.settled();
    expect([...database.drills.keys()]).toEqual(['ص']);
    const { data: again } = await open(database);
    expect([...again.snapshot.drills.values()]).toEqual([record('ص')]);
    expect(again.snapshot.games).toHaveLength(1);
  });

  it('«امسح التقدم» يمسحها', async () => {
    const { data, database } = await open();
    data.saveDrills([record('س')]);
    data.clear();
    await data.settled();
    expect(database.drills.size).toBe(0);
    expect(data.snapshot.drills.size).toBe(0);
  });

  it('فشل الحفظ: تُعاد مع غيرها', async () => {
    const { data, database } = await open();
    database.broken = true;
    data.saveDrills([record('س')]);
    await data.settled();
    expect(data.snapshot.saveFailed).toBe(true);
    database.broken = false;
    data.saveDrills([record('ص')]);
    await data.settled();
    expect([...database.drills.keys()].sort()).toEqual(['س', 'ص'].sort());
  });
});

describe('الألغاز و«كمّل الفوز» والافتتاحيات', () => {
  const [puzzle, win, opening] = PRACTICED as unknown as [PracticeRecord, PracticeRecord, PracticeRecord];

  it('تُحفظ وترجع، وتُحذف بمفتاحها، ولا تمس التمارين ولا المباريات', async () => {
    const { data, database } = await open();
    data.saveGame(game('1', { outcome: lost }));
    data.saveDrills([{ key: 'س', streak: 1, due: null, last: '2026-12-30', games: ['1'] }]);
    data.savePractice(PRACTICED);
    data.savePractice([{ ...puzzle, streak: 2 }]);
    data.forgetPractice([win.key, 'win:غير موجود', 'س']);
    await data.settled();
    expect([...database.practice.values()]).toEqual([{ ...puzzle, streak: 2 }, opening]);
    const { data: again } = await open(database);
    expect(again.snapshot.practice).toEqual(data.snapshot.practice);
    expect([again.snapshot.drills.size, again.snapshot.games.length]).toEqual([1, 1]);
  });

  it('فشل الحفظ يظهر، ولا يضيع شيء، ويُعاد وحده. والحذف مثله', async () => {
    const { data, database } = await open();
    data.savePractice([win]);
    await data.settled();
    database.broken = true;
    data.savePractice([puzzle]);
    data.forgetPractice([win.key]);
    await data.settled();
    expect(data.snapshot.saveFailed).toBe(true);
    expect([...data.snapshot.practice.keys()]).toEqual([puzzle.key]);
    expect([...database.practice.keys()]).toEqual([win.key]);
    database.broken = false;
    await vi.advanceTimersByTimeAsync(5000);
    await data.settled();
    expect(data.snapshot.saveFailed).toBe(false);
    expect([...database.practice.keys()]).toEqual([puzzle.key]);
  });

  it('حُذف ثم حُفظ من جديد: يبقى', async () => {
    const { data, database } = await open();
    data.savePractice([puzzle]);
    data.forgetPractice([puzzle.key]);
    data.savePractice([puzzle]);
    await data.settled();
    expect([...database.practice.keys()]).toEqual([puzzle.key]);
  });

  it('كل حفظ لقطة جديدة، وأول لغز يطلب التخزين الدائم، و«امسح التقدم» يمسحها', async () => {
    const ask = vi.fn();
    const { data, database } = await open(new FakeDatabase(), ask);
    const before = data.snapshot.practice;
    data.savePractice([puzzle]);
    expect(data.snapshot.practice).not.toBe(before);
    expect(ask).toHaveBeenCalledTimes(1);
    data.clear();
    await data.settled();
    expect([database.practice.size, data.snapshot.practice.size]).toEqual([0, 0]);
  });
});

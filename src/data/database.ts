import { withActiveLimit } from '../engine/activeTimer';
import type { DrillRecord } from '../coach/drills/schedule';
import type { AnalysisRecord, Choices, GameRecord, PlacementRecord, PracticeRecord } from './records';

export interface SavedData {
  games: GameRecord[];
  placements: PlacementRecord[];
  /** متى يرجع كل تمرين تدرّبت عليه */
  drills: DrillRecord[];
  /** الألغاز و«كمّل الفوز» والافتتاحيات */
  practice: PracticeRecord[];
  /** null في أول تشغيل */
  choices: Partial<Choices> | null;
}

export interface Changes {
  /** يمسح كل شيء قبل الكتابة: «امسح التقدم» */
  clear: boolean;
  games: readonly GameRecord[];
  placements: readonly PlacementRecord[];
  drills: readonly DrillRecord[];
  /** مفاتيح تمارين تُحذف: مبارياتها حُذفت كلها */
  forgotten: readonly string[];
  practice: readonly PracticeRecord[];
  /** مفاتيح تدريب تُحذف */
  forgottenPractice: readonly string[];
  /** null إذا ما تغيّرت */
  choices: Choices | null;
}

/** التخزين الدائم. LocalData لا يعرف أنه IndexedDB. */
export interface Database {
  readAll(): Promise<SavedData>;
  /** تنكتب كلها أو ولا شيء منها. والكتابات المتتالية تصل بترتيب استدعائها. */
  write(changes: Changes): Promise<void>;
}

/** تحليلات المباريات. مستقلة: فشلها لا يمس حفظ المباريات. */
export interface AnalysisDatabase {
  readAnalysis(id: string): Promise<AnalysisRecord | null>;
  writeAnalysis(record: AnalysisRecord): Promise<void>;
}

const NAME = 'chess-coach';
/** 1: المباريات والاختيارات. 2: التحليلات. 3: اختبارات المستوى. 4: تمارين غلطاتك. 5: التدريب خارج المباريات */
const VERSION = 5;
const GAMES = 'games';
const CHOICES = 'choices';
const ANALYSES = 'analyses';
const PLACEMENTS = 'placements';
const DRILLS = 'drills';
const PRACTICE = 'practice';
const CHOICES_KEY = 'device';
/** iOS قد يعلّق القاعدة بدون خطأ، فنعتبرها فشلت */
const REPLY_LIMIT_MS = 4_000;

const asPromise = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });

export class BrowserDatabase implements Database, AnalysisDatabase {
  #connection: Promise<IDBDatabase> | null = null;

  async readAll(): Promise<SavedData> {
    return this.#run('readonly', [GAMES, PLACEMENTS, DRILLS, PRACTICE, CHOICES], async (transaction) => {
      const [games, placements, drills, practice, choices] = await Promise.all([
        asPromise(transaction.objectStore(GAMES).getAll() as IDBRequest<GameRecord[]>),
        asPromise(transaction.objectStore(PLACEMENTS).getAll() as IDBRequest<PlacementRecord[]>),
        asPromise(transaction.objectStore(DRILLS).getAll() as IDBRequest<DrillRecord[]>),
        asPromise(transaction.objectStore(PRACTICE).getAll() as IDBRequest<PracticeRecord[]>),
        asPromise(
          transaction.objectStore(CHOICES).get(CHOICES_KEY) as IDBRequest<Choices | undefined>,
        ),
      ]);
      return { games, placements, drills, practice, choices: choices ?? null };
    });
  }

  async write(changes: Changes): Promise<void> {
    const { clear, games, placements, drills, forgotten, practice, forgottenPractice, choices } = changes;
    const stores = [GAMES, PLACEMENTS, DRILLS, PRACTICE, CHOICES, ...(clear ? [ANALYSES] : [])];
    await this.#run('readwrite', stores, (transaction) => {
      const gameStore = transaction.objectStore(GAMES);
      const placementStore = transaction.objectStore(PLACEMENTS);
      const drillStore = transaction.objectStore(DRILLS);
      const practiceStore = transaction.objectStore(PRACTICE);
      const choiceStore = transaction.objectStore(CHOICES);
      if (clear) {
        gameStore.clear();
        placementStore.clear();
        drillStore.clear();
        practiceStore.clear();
        choiceStore.clear();
        transaction.objectStore(ANALYSES).clear();
      }
      for (const game of games) gameStore.put(game);
      for (const placement of placements) placementStore.put(placement);
      for (const drill of drills) drillStore.put(drill);
      for (const key of forgotten) drillStore.delete(key);
      for (const record of practice) practiceStore.put(record);
      for (const key of forgottenPractice) practiceStore.delete(key);
      if (choices) choiceStore.put(choices, CHOICES_KEY);
      // يثبّتها الآن بدون انتظار الصفحة، فإغلاقها بعد لحظة لا يلغيها
      transaction.commit?.();
    });
  }

  async readAnalysis(id: string): Promise<AnalysisRecord | null> {
    return this.#run('readonly', [ANALYSES], async (transaction) => {
      const request: IDBRequest<AnalysisRecord | undefined> = transaction
        .objectStore(ANALYSES)
        .get(id);
      return (await asPromise(request)) ?? null;
    });
  }

  async writeAnalysis(record: AnalysisRecord): Promise<void> {
    await this.#run('readwrite', [ANALYSES], (transaction) => {
      transaction.objectStore(ANALYSES).put(record);
      transaction.commit?.();
    });
  }

  /**
   * ينفّذ عملية وينتظر اكتمالها على القرص.
   * iOS يقطع الاتصال أحيانًا بعد الرجوع من الخلفية، فبعد أي فشل نفتح اتصالًا جديدًا.
   */
  async #run<T>(
    mode: IDBTransactionMode,
    stores: string[],
    work: (transaction: IDBTransaction) => T | Promise<T>,
  ): Promise<T> {
    const attempt = async () => {
      const connection = await this.#open();
      const transaction = connection.transaction(stores, mode);
      const done = finished(transaction);
      const [result] = await Promise.all([work(transaction), done]);
      return result;
    };
    try {
      return await withActiveLimit(attempt(), REPLY_LIMIT_MS, 'قاعدة البيانات لم ترد');
    } catch (error) {
      this.#forget();
      throw error;
    }
  }

  #open(): Promise<IDBDatabase> {
    this.#connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(NAME, VERSION);
      // كل إصدار يضيف فوق الذي قبله، ولا يلمس المخازن الموجودة
      request.onupgradeneeded = ({ oldVersion }) => {
        if (oldVersion < 1) {
          request.result.createObjectStore(GAMES, { keyPath: 'id' });
          request.result.createObjectStore(CHOICES);
        }
        if (oldVersion < 2) request.result.createObjectStore(ANALYSES, { keyPath: 'id' });
        if (oldVersion < 3) request.result.createObjectStore(PLACEMENTS, { keyPath: 'id' });
        if (oldVersion < 4) request.result.createObjectStore(DRILLS, { keyPath: 'key' });
        if (oldVersion < 5) request.result.createObjectStore(PRACTICE, { keyPath: 'key' });
      };
      request.onsuccess = () => {
        const connection = request.result;
        // نسخة أحدث من التطبيق في نافذة ثانية تحتاج تغيير القاعدة، فلا نمنعها
        connection.onversionchange = () => this.#forget();
        connection.onclose = () => this.#forget();
        resolve(connection);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('قاعدة البيانات مشغولة'));
    });
    return this.#connection;
  }

  #forget(): void {
    void this.#connection?.then(
      (connection) => connection.close(),
      () => undefined,
    );
    this.#connection = null;
  }
}

import { withActiveLimit } from '../engine/activeTimer';
import type { Choices, GameRecord } from './records';

export interface SavedData {
  games: GameRecord[];
  /** null في أول تشغيل */
  choices: Partial<Choices> | null;
}

/** التخزين الدائم. LocalData لا يعرف أنه IndexedDB. */
export interface Database {
  readAll(): Promise<SavedData>;
  saveGame(game: GameRecord): Promise<void>;
  saveChoices(choices: Choices): Promise<void>;
  /** يمسح المباريات والاختيارات */
  clear(): Promise<void>;
}

const NAME = 'chess-coach';
const VERSION = 1;
const GAMES = 'games';
const CHOICES = 'choices';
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

export class BrowserDatabase implements Database {
  #connection: Promise<IDBDatabase> | null = null;

  async readAll(): Promise<SavedData> {
    return this.#run('readonly', async (transaction) => {
      const [games, choices] = await Promise.all([
        asPromise(transaction.objectStore(GAMES).getAll() as IDBRequest<GameRecord[]>),
        asPromise(
          transaction.objectStore(CHOICES).get(CHOICES_KEY) as IDBRequest<Choices | undefined>,
        ),
      ]);
      return { games, choices: choices ?? null };
    });
  }

  async saveGame(game: GameRecord): Promise<void> {
    await this.#run('readwrite', (transaction) => {
      transaction.objectStore(GAMES).put(game);
    });
  }

  async saveChoices(choices: Choices): Promise<void> {
    await this.#run('readwrite', (transaction) => {
      transaction.objectStore(CHOICES).put(choices, CHOICES_KEY);
    });
  }

  async clear(): Promise<void> {
    await this.#run('readwrite', (transaction) => {
      transaction.objectStore(GAMES).clear();
      transaction.objectStore(CHOICES).clear();
    });
  }

  /**
   * ينفّذ عملية وينتظر اكتمالها على القرص.
   * iOS يقطع الاتصال أحيانًا بعد الرجوع من الخلفية، فتُعاد مرة واحدة باتصال جديد.
   */
  async #run<T>(
    mode: IDBTransactionMode,
    work: (transaction: IDBTransaction) => T | Promise<T>,
  ): Promise<T> {
    const once = async () => {
      const connection = await this.#open();
      const transaction = connection.transaction([GAMES, CHOICES], mode);
      const done = finished(transaction);
      const [result] = await Promise.all([work(transaction), done]);
      return result;
    };
    const attempt = () => withActiveLimit(once(), REPLY_LIMIT_MS, 'قاعدة البيانات لم ترد');
    try {
      return await attempt();
    } catch {
      this.#forget();
      return attempt();
    }
  }

  #open(): Promise<IDBDatabase> {
    this.#connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(NAME, VERSION);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(GAMES, { keyPath: 'id' });
        request.result.createObjectStore(CHOICES);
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

import type { Page } from '@playwright/test';
import type { GameRecord } from '../../src/data/records';

/** ما هو مكتوب فعلًا في القاعدة، بدون المرور على التطبيق. */
export const readDatabase = (page: Page): Promise<GameRecord[]> =>
  page.evaluate(async () => {
    const connection = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('chess-coach');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const games = await new Promise<unknown[]>((resolve, reject) => {
      const request = connection.transaction('games').objectStore('games').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    connection.close();
    return games as GameRecord[];
  });

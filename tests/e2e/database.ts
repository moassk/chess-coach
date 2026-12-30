import type { Page } from '@playwright/test';
import type { DrillRecord } from '../../src/coach/drills/schedule';
import type { GameRecord, PlacementRecord } from '../../src/data/records';

/** ما هو مكتوب فعلًا في القاعدة، بدون المرور على التطبيق. */
export const readStore = (page: Page, name: string): Promise<unknown[]> =>
  page.evaluate(async (store) => {
    const connection = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('chess-coach');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const all = await new Promise<unknown[]>((resolve, reject) => {
      const request = connection.transaction(store).objectStore(store).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    connection.close();
    return all;
  }, name);

/** كل ما على الجهاز حرفيًا، بكل المخازن. */
export const readEverything = async (page: Page): Promise<string> =>
  JSON.stringify(
    await Promise.all(['choices', 'games', 'analyses', 'placements', 'drills'].map((name) => readStore(page, name))),
  );

export const readDatabase = async (page: Page) => (await readStore(page, 'games')) as GameRecord[];
export const readDrills = async (page: Page) => (await readStore(page, 'drills')) as DrillRecord[];
export const readPlacements = async (page: Page) =>
  (await readStore(page, 'placements')) as PlacementRecord[];

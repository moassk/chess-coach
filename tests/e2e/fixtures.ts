import { test as base, type Page } from '@playwright/test';
import { DEFAULT_CHOICES, type Choices, type GameRecord } from '../../src/data/records';
import type { MaiaReply, MaiaRequest } from '../../src/engine/maia/protocol';
import { DEV_SITE, SITE } from './urls';

/** سلوك الخصم الوهمي. الخصم الحقيقي يُختبر في check:maia. */
export interface FakeOpponent {
  /** نقلاته بالترتيب، لكل المباريات في الصفحة */
  replies?: string[];
  /** كم مرة يفشل قبل أن يرد */
  failures?: number;
  /** كم مرة يسكت بدون رد */
  silences?: number;
  /** يقف التحميل عند هذه النسبة */
  stuckAt?: number;
}

/** يستبدل Worker في الصفحة. يُستدعى قبل فتحها. */
export async function setOpponent(page: Page, opponent: FakeOpponent): Promise<void> {
  await page.addInitScript((plan: FakeOpponent) => {
    const replies = [...(plan.replies ?? [])];
    let failures = plan.failures ?? 0;
    let silences = plan.silences ?? 0;
    const requests: MaiaRequest[] = [];
    Object.assign(window, { maiaRequests: requests });
    class FakeWorker {
      onmessage: ((event: { data: MaiaReply }) => void) | null = null;
      postMessage(message: MaiaRequest) {
        requests.push(message);
        const send = (data: MaiaReply) => setTimeout(() => this.onmessage?.({ data }), 5);
        if (message.type === 'load') {
          if (plan.stuckAt !== undefined) {
            send({ type: 'progress', ratio: plan.stuckAt });
            return;
          }
          const report = { fromCache: true, saved: true, downloadMs: 0, setupMs: 0 };
          send({ type: 'ready', report });
        } else if (silences > 0) {
          silences -= 1;
        } else if (failures > 0) {
          failures -= 1;
          send({ type: 'failed', id: message.id, message: 'فشل مقصود' });
        } else {
          const uci = replies.shift();
          if (!uci) return;
          const value = { loss: 0, draw: 1, win: 0 };
          const result = { moves: [{ uci, probability: 1 }], value, milliseconds: 1 };
          send({ type: 'result', id: message.id, result });
        }
      }
      terminate() {
        this.onmessage = null;
      }
    }
    Object.defineProperty(window, 'Worker', { value: FakeWorker, configurable: true });
  }, opponent);
}

/** كل ما وصل إلى محرك الخصم الوهمي منذ فتح الصفحة. */
export const maiaRequests = (page: Page) =>
  page.evaluate(() => (window as unknown as { maiaRequests: MaiaRequest[] }).maiaRequests);

/** ما على الجهاز قبل فتح الصفحة، بصيغة Playwright لقاعدة IndexedDB. */
export function savedState(choices: Partial<Choices> | null, games: GameRecord[] = []) {
  const stores = [
    {
      name: 'choices',
      autoIncrement: false,
      indexes: [],
      records: choices ? [{ key: 'device', value: { ...DEFAULT_CHOICES, ...choices } }] : [],
    },
    {
      name: 'games',
      autoIncrement: false,
      keyPath: 'id',
      indexes: [],
      records: games.map((value) => ({ value })),
    },
  ];
  const indexedDB = [{ name: 'chess-coach', version: 1, stores }];
  const origins = [SITE, DEV_SITE].map((site) => ({
    origin: new URL(site).origin,
    localStorage: [],
    indexedDB,
  }));
  return { cookies: [], origins };
}

/** لاعب دخل من قبل. أول تشغيل: test.use({ storageState: savedState(null) }). */
export const RETURNING_PLAYER = savedState({ welcomed: true });

/** كل اختبارات check بخصم وهمي ساكت، فلا تنزّل أي صفحة المحرك الحقيقي. */
export const test = base.extend({
  storageState: RETURNING_PLAYER,
  page: async ({ page }, use) => {
    await setOpponent(page, {});
    await use(page);
  },
});
export { expect } from '@playwright/test';

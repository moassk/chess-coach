import { test as base, type Page } from '@playwright/test';
import type { MaiaReply, MaiaRequest } from '../../src/engine/maia/protocol';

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
    class FakeWorker {
      onmessage: ((event: { data: MaiaReply }) => void) | null = null;
      postMessage(message: MaiaRequest) {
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

/** كل اختبارات check بخصم وهمي ساكت، فلا تنزّل أي صفحة المحرك الحقيقي. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await setOpponent(page, {});
    await use(page);
  },
});
export { expect } from '@playwright/test';

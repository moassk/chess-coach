import { test as base, type Page } from '@playwright/test';
import {
  DEFAULT_CHOICES,
  type AnalysisRecord,
  type Choices,
  type GameRecord,
  type PlacementRecord,
  type PracticeRecord,
  type Settings,
} from '../../src/data/records';
import type { DrillRecord } from '../../src/coach/drills/schedule';
import type { MaiaReply, MaiaRequest } from '../../src/engine/maia/protocol';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { StockfishReply, StockfishRequest } from '../../src/engine/stockfish/protocol';
import { DEV_SITE, SITE } from './urls';

/** سلوك الخصم الوهمي. الخصم الحقيقي يُختبر في check:maia. */
export interface FakeOpponent {
  /** نقلاته بالترتيب، لكل المباريات في الصفحة */
  replies?: string[];
  /** نقلته لكل موقف بـ FEN، ولا تُؤخذ من replies. يجاوب بها قياس القوة أيضًا */
  replyTo?: Record<string, string>;
  /** كم مرة يفشل قبل أن يرد */
  failures?: number;
  /** كم مرة يسكت بدون رد */
  silences?: number;
  /** يقف التحميل عند هذه النسبة */
  stuckAt?: number;
  /** جواب محرك التحليل لكل موقف بترتيبه. بعد آخرها يسكت */
  analysis?: readonly PositionLines[];
  /** جوابه لموقف بنقلاته كلها، بدل analysis. معه لا يسكت: جوابه لغيرها بلا نقلات */
  positions?: Record<string, PositionLines>;
  /** جوابه لموقف خارج المباراة، بـ FEN */
  probes?: Record<string, PositionLines>;
  /** كم يتأخر جوابه عن موقف بـ FEN، بالمللي ثانية */
  probeDelays?: Record<string, number>;
  /** جوابه لموقف بحساب أعمق من المعتاد، وكم يتأخر كل واحد. بدونه مثل probes */
  deeper?: Record<string, PositionLines>;
  deeperDelay?: number;
  /** كم يأخذ كل موقف من مباراة، بالمللي ثانية */
  analysisDelay?: number;
  /** كم مرة يفشل محرك التحليل قبل أن يجاوب */
  analysisFailures?: number;
}

/** يستبدل Worker في الصفحة: محرك الخصم ومحرك التحليل. يُستدعى قبل فتحها. */
export async function setOpponent(page: Page, opponent: FakeOpponent): Promise<void> {
  await page.addInitScript((plan: FakeOpponent) => {
    const replies = [...(plan.replies ?? [])];
    let failures = plan.failures ?? 0;
    let silences = plan.silences ?? 0;
    const requests: MaiaRequest[] = [];
    const analyzed: number[] = [];
    let analysisFailures = plan.analysisFailures ?? 0;
    const probed: string[] = [];
    const deepened: string[] = [];
    Object.assign(window, { maiaRequests: requests, analyzed, probed, deepened });
    class FakeStockfish {
      onmessage: ((event: { data: StockfishReply }) => void) | null = null;
      postMessage(message: StockfishRequest) {
        const send = (data: StockfishReply, after = 1) => setTimeout(() => this.onmessage?.({ data }), after);
        if (message.type === 'load') send({ type: 'ready', fromCache: true });
        if (message.type === 'probe') {
          probed.push(message.fen);
          const isDeeper = (message.limit?.depth ?? 0) > 12 && message.limit?.lines === 1;
          const lines = (isDeeper && plan.deeper?.[message.fen]) || (plan.probes?.[message.fen] ?? []);
          if (isDeeper) deepened.push(message.fen);
          send({ type: 'result', id: message.id, lines }, isDeeper ? plan.deeperDelay : plan.probeDelays?.[message.fen]);
        }
        if (message.type !== 'analyze') return;
        analyzed.push(message.moves.length);
        if (analysisFailures > 0) {
          analysisFailures -= 1;
          send({ type: 'failed', id: message.id, message: 'فشل مقصود' });
          return;
        }
        const { moves } = message;
        const lines = plan.positions
          ? (plan.positions[moves.join(' ')] ?? [])
          : plan.analysis?.[moves.length];
        if (lines) send({ type: 'result', id: message.id, lines }, plan.analysisDelay);
      }
      terminate() {
        this.onmessage = null;
      }
    }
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
          const uci = plan.replyTo?.[message.input.fen] ?? replies.shift();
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
    const create = function (url: string | URL) {
      return String(url).includes('stockfish') ? new FakeStockfish() : new FakeWorker();
    };
    Object.defineProperty(window, 'Worker', { value: create, configurable: true });
  }, opponent);
}

/** كل ما وصل إلى محرك الخصم الوهمي منذ فتح الصفحة. */
export const maiaRequests = (page: Page) =>
  page.evaluate(() => (window as unknown as { maiaRequests: MaiaRequest[] }).maiaRequests);

/** أرقام المواقف التي طُلب تحليلها، بترتيبها. */
export const analyzedPositions = (page: Page) =>
  page.evaluate(() => (window as unknown as { analyzed: number[] }).analyzed);

/** المواقف التي سُئل عنها محرك التحليل خارج المباراة، بترتيبها. */
export const probedPositions = (page: Page) =>
  page.evaluate(() => (window as unknown as { probed: string[] }).probed);

/** المواقف التي طُلب لها حساب أعمق. */
export const deepenedPositions = (page: Page) =>
  page.evaluate(() => (window as unknown as { deepened: string[] }).deepened);

/** قد يكون حُفظ قبل إضافة إعداد جديد */
export type SavedChoices = Partial<Omit<Choices, 'settings'>> & { settings?: Partial<Settings> };

/**
 * ما على الجهاز قبل فتح الصفحة، بصيغة Playwright لقاعدة IndexedDB.
 * version: 1 قاعدة قبل الخطوة 4، بلا مخزن التحليلات. 2 قبل الخطوة 7، بلا مخزن الاختبارات. 3 قبل 7د، بلا التمارين. 4 قبل 7هـ، بلا practice.
 */
export function savedState(
  choices: SavedChoices | null,
  games: GameRecord[] = [],
  analyses: AnalysisRecord[] = [],
  {
    version = 5,
    placements = [],
    drills = [],
    practice = [],
  }: {
    version?: 1 | 2 | 3 | 4 | 5;
    placements?: PlacementRecord[];
    drills?: DrillRecord[];
    practice?: readonly PracticeRecord[];
  } = {},
) {
  const stores: object[] = [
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
  if (version >= 2) {
    const records = analyses.map((value) => ({ value }));
    stores.push({ name: 'analyses', autoIncrement: false, keyPath: 'id', indexes: [], records });
  }
  if (version >= 3) {
    const records = placements.map((value) => ({ value }));
    stores.push({ name: 'placements', autoIncrement: false, keyPath: 'id', indexes: [], records });
  }
  if (version >= 4) {
    const records = drills.map((value) => ({ value }));
    stores.push({ name: 'drills', autoIncrement: false, keyPath: 'key', indexes: [], records });
  }
  if (version >= 5) {
    const records = practice.map((value) => ({ value }));
    stores.push({ name: 'practice', autoIncrement: false, keyPath: 'key', indexes: [], records });
  }
  const indexedDB = [{ name: 'chess-coach', version, stores }];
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

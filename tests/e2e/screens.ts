import type { Page } from '@playwright/test';
import type { GameRecord } from '../../src/data/records';
import { analysesOf, DRAWN, LOST, USER_A, WON } from '../games';
import {
  playMove,
  QUIET_MOVES,
  QUIET_SCRIPT,
  THREAT_MOVES,
  THREAT_SCRIPT,
  trainingGame,
} from '../training';
import { savedState, setOpponent, type FakeOpponent } from './fixtures';
import { openScreen } from './inspect';
import { DEV_SITE, SITE } from './urls';

/** كل شاشة وحالة لها صورة. الاسم هو اسم ملف الصورة في screenshots/. */
export interface ScreenCase {
  name: string;
  path: string;
  /** الأزرار المعطّلة فقط. مكتوبة في docs/STATUS.md مع رقم خطوتها */
  disabled: string[];
  /** شاشة رقعة: ممنوع تتمرر على الجوال */
  fits?: boolean;
  /** تظهر في أول تشغيل فقط */
  firstVisit?: boolean;
  /** شاشة ببيانات تجريبية: غير منشورة، وتُفحص على خادم التطوير */
  devOnly?: boolean;
  /** المباريات المحفوظة قبل فتحها، ومعها تحليلها */
  games?: GameRecord[];
  opponent?: FakeOpponent;
  /** عنصر يظهر بعد أن تجهز الشاشة */
  shows?: string;
  /** بعد الفتح: يوصل الشاشة إلى حالتها */
  prepare?: (page: Page) => Promise<void>;
}

/** يلعب 5.d3، والخصم يرد b5 ويسأل. */
async function askThreat(page: Page): Promise<void> {
  await playMove(page, 'd2d3');
  await page.getByText('وش أهدد الحين؟').waitFor();
}
const TALK = { games: [USER_A], disabled: [], fits: true };
const TRAINING = {
  path: '/play/training',
  games: [trainingGame(THREAT_MOVES)],
  opponent: THREAT_SCRIPT,
  fits: true,
};

export const SCREENS: ScreenCase[] = [
  { ...TRAINING, name: '01-training', disabled: [], prepare: askThreat },
  { name: '01-training-start', path: '/play/training', disabled: ['تراجع'], fits: true },
  {
    ...TRAINING,
    name: '02-what-to-do',
    games: [trainingGame(QUIET_MOVES)],
    opponent: QUIET_SCRIPT,
    disabled: [],
    prepare: async (page) => {
      await page.getByRole('button', { name: 'وش أسوي؟' }).click();
      await page.locator('.step--current').waitFor();
    },
  },
  { name: '03-free-play', path: '/play/free', disabled: [], fits: true },
  { name: '03-rated', path: '/play/rated', disabled: [], fits: true },
  { name: '04-sample-result', path: '/dev/result', devOnly: true, disabled: [] },
  { name: '04-won', path: '/result', games: [WON], disabled: [] },
  { name: '04-rated', path: '/result', games: [{ ...WON, mode: 'rated' }], disabled: [] },
  { name: '04-lost', path: '/result', games: [LOST], disabled: [] },
  { name: '04-draw', path: '/result', games: [DRAWN], disabled: [] },
  { ...TALK, name: '05-talk-start', path: '/review' },
  { ...TALK, name: '05-talk-ask', path: '/review?view=key&at=16', shows: '.talk-answers' },
  { ...TALK, name: '05-talk-explain', path: '/review?view=all&at=16' },
  { ...TALK, name: '05-talk-his-move', path: '/review?view=all&at=17' },
  { ...TALK, name: '05-talk-end', path: '/review?at=end' },
  { name: '05-talk-white', path: '/review?view=all&at=39', games: [WON], disabled: [], fits: true },
  { name: 'games', path: '/games', games: [WON], disabled: [] },
  { name: '05-review', path: '/dev/review', devOnly: true, disabled: [], fits: true },
  {
    name: '05-review-no-text',
    path: '/dev/review?move=15',
    devOnly: true,
    disabled: [],
    fits: true,
  },
  { name: '05-review-all', path: '/dev/review?view=all', devOnly: true, disabled: [], fits: true },
  { name: '06-welcome', path: '/', disabled: ['اعرف مستواي'], firstVisit: true },
  { name: '07-placement', path: '/test', devOnly: true, disabled: ['ما أدري، التالي'] },
  { name: '08-home', path: '/', disabled: [] },
  { name: '09-coaches', path: '/coaches', disabled: [] },
  {
    name: '10-settings',
    path: '/settings',
    disabled: [],
  },
  { name: 'speed', path: '/speed', disabled: [] },
  {
    ...TRAINING,
    name: '11-training-why',
    disabled: [],
    prepare: async (page) => {
      await askThreat(page);
      await page.getByRole('button', { name: 'ليش؟' }).click();
      await page.locator('.square--focus').waitFor();
    },
  },
];

export const siteOf = ({ devOnly }: ScreenCase) => (devOnly ? DEV_SITE : SITE);

/** ما على الجهاز قبل فتح الشاشة. */
export const stateOf = ({ firstVisit, games = [] }: ScreenCase) => {
  // الناقصة بلا تحليل محفوظ
  const finished = games.filter(({ outcome }) => outcome !== null);
  return savedState(firstVisit ? null : { welcomed: true }, games, analysesOf(finished));
};

/** يفتح الشاشة ويوصلها إلى حالتها. */
export async function openCase(page: Page, screen: ScreenCase): Promise<void> {
  if (screen.opponent) await setOpponent(page, screen.opponent);
  await openScreen(page, screen.path, siteOf(screen));
  await page.locator(screen.shows ?? 'main').first().waitFor();
  // «ناقشني» يجهّز كلامه أولًا
  if (screen.path.startsWith('/review')) await page.locator('.talk').waitFor();
  await screen.prepare?.(page);
}

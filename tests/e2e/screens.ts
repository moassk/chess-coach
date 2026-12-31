import type { Page } from '@playwright/test';
import bank from '../../src/coach/placement/bank.json' with { type: 'json' };
import { answerOf, type PlacementItem } from '../../src/coach/placement/item';
import type { DrillRecord } from '../../src/coach/drills/schedule';
import type { GameRecord, PlacementRecord, PracticeRecord } from '../../src/data/records';
import { analysesOf, DRAWN, longGame, LOST, UNFINISHED, USER_A, WON } from '../games';
import {
  playMove,
  QUIET_MOVES,
  QUIET_SCRIPT,
  THREAT_MOVES,
  THREAT_SCRIPT,
  trainingGame,
} from '../training';
import { placement } from '../placement';
import { COACH_CASES } from './coach/cases';
import { savedState, setOpponent, type FakeOpponent, type SavedChoices } from './fixtures';
import { openScreen } from './inspect';
import { PUZZLE_CASES } from './puzzles/cases';
import { fakeLines } from '../trial';
import { DEV_SITE, SITE } from './urls';

/** كل شاشة وحالة لها صورة. الاسم هو اسم ملف الصورة في screenshots/. */
export interface ScreenCase {
  name: string;
  path: string;
  /** الأزرار المعطّلة فقط. مكتوبة في docs/STATUS.md مع سببها */
  disabled: string[];
  /** على الكمبيوتر إذا كانت غيرها */
  disabledOnDesktop?: string[];
  /** شاشة رقعة: ممنوع تتمرر على الجوال */
  fits?: boolean;
  /** تظهر في أول تشغيل فقط */
  firstVisit?: boolean;
  /** شاشة ببيانات تجريبية: غير منشورة، وتُفحص على خادم التطوير */
  devOnly?: boolean;
  /** المباريات المحفوظة قبل فتحها، ومعها تحليلها */
  games?: GameRecord[];
  /** اختبارات المستوى المحفوظة قبل فتحها */
  placements?: PlacementRecord[];
  /** سجلات التمارين والتدريب المحفوظة، والاختيارات فوق «دخل من قبل» */
  drills?: DrillRecord[];
  practice?: readonly PracticeRecord[];
  choices?: SavedChoices;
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
/** اختبار بثمانية مواقف من البنك: 3 حماية و3 تهديد و2 خطة، والثالث أولها جوابه غلط. */
const ITEMS = bank as unknown as PlacementItem[];
const EIGHT = [0, 1, 2, 45, 46, 47, 90, 91].flatMap((i) => ITEMS[i] ?? []);
const testAt = (answered: number, change: Partial<PlacementRecord> = {}) =>
  placement({
    items: EIGHT.map(({ id }) => id),
    answers: EIGHT.slice(0, answered).map((item, i) => (i % 3 === 2 ? null : answerOf(item))),
    ...change,
  });
const TEST_DONE = testAt(8, {
  result: { finishedAt: '2026-12-01T08:10:00.000Z', level: 860, margin: 150 },
});

/** التفرج أثناء اللعب: على آخر نقلة لا شيء بعدها، وقبل أول نقلة لا شيء في الجهتين. */
const LIVE = { disabled: ['النقلة التالية'], disabledOnDesktop: ['النقلة التالية', 'آخر المباراة'] };
const FIRST = {
  disabled: ['النقلة السابقة', 'النقلة التالية'],
  disabledOnDesktop: ['أول المباراة', 'النقلة السابقة', 'النقلة التالية', 'آخر المباراة'],
};

/** مباراة ناقصة في كل وضع. */
const ALL_OPEN = [
  longGame(5),
  trainingGame(THREAT_MOVES),
  { ...UNFINISHED, id: 'open-rated', mode: 'rated' as const },
];

const TALK = { games: [USER_A], disabled: [], fits: true };
const TRAINING = {
  path: '/play/training',
  games: [trainingGame(THREAT_MOVES)],
  opponent: THREAT_SCRIPT,
  fits: true,
};

export const SCREENS: ScreenCase[] = [
  { ...TRAINING, name: '01-training', ...LIVE, prepare: askThreat },
  {
    name: '01-training-start',
    path: '/play/training',
    disabled: [...FIRST.disabled, 'تراجع'],
    disabledOnDesktop: [...FIRST.disabledOnDesktop, 'تراجع'],
    fits: true,
  },
  {
    ...TRAINING,
    name: '02-what-to-do',
    games: [trainingGame(QUIET_MOVES)],
    opponent: QUIET_SCRIPT,
    ...LIVE,
    // الخطوات مكان سطر «أنت»
    disabled: [],
    prepare: async (page) => {
      await page.getByRole('button', { name: 'وش أسوي؟' }).click();
      await page.locator('.step--current').waitFor();
    },
  },
  { name: '03-quiet-training', path: '/play/free', ...FIRST, fits: true },
  { name: '03-rated', path: '/play/rated', ...FIRST, fits: true },
  { name: '04-sample-result', path: '/dev/result', devOnly: true, disabled: [] },
  { name: '04-won', path: '/result', games: [WON], disabled: [] },
  { name: '04-rated', path: '/result', games: [{ ...WON, mode: 'rated' }], disabled: [] },
  { name: '04-lost', path: '/result', games: [LOST], disabled: [] },
  { name: '04-draw', path: '/result', games: [DRAWN], disabled: [] },
  {
    ...TALK,
    name: '05-talk-start',
    path: '/review',
    disabled: ['السابق'],
    disabledOnDesktop: ['أول المباراة', 'النقلة السابقة'],
  },
  {
    ...TALK,
    name: '05-talk-ask',
    path: '/review?view=key&at=16',
    shows: '.talk-answers',
    // قبل جوابك: البطاقة تكشفه
    disabledOnDesktop: ['نسخ بطاقة الحقائق'],
  },
  { ...TALK, name: '05-talk-explain', path: '/review?view=all&at=16' },
  {
    ...TALK,
    name: '05-talk-best',
    path: '/review?view=all&at=16',
    prepare: (page) => page.getByRole('button', { name: 'الأفضل', exact: true }).click(),
  },
  {
    ...TALK,
    name: '05-talk-show',
    path: '/review?view=all&at=16',
    prepare: async (page) => {
      await page.getByRole('button', { name: 'ورّني وش يصير' }).click();
      await page.locator('.talk-steps').waitFor();
    },
  },
  {
    ...TALK,
    name: '05-talk-trial',
    path: '/review?view=all&at=16',
    opponent: { probes: fakeLines([[...USER_A.moves.slice(0, 16), 'b1c3']]) },
    prepare: async (page) => {
      await page.locator('[data-square="b1"]').click();
      await page.locator('[data-square="c3"]').click();
      await page.locator('.arrow').waitFor();
    },
  },
  { ...TALK, name: '05-talk-his-move', path: '/review?view=all&at=17' },
  {
    ...TALK,
    name: '05-talk-end',
    path: '/review?at=end',
    disabledOnDesktop: ['النقلة التالية', 'آخر المباراة'],
  },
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
  { name: '06-welcome', path: '/', disabled: [], firstVisit: true },
  { name: '07-placement', path: '/test', placements: [testAt(2)], disabled: [], fits: true, shows: '.board' },
  { name: '07-start', path: '/test', disabled: [] },
  { name: '07-game', path: '/test', placements: [testAt(8)], ...LIVE, fits: true, shows: '.board' },
  {
    name: '07-result',
    path: `/test?result=${TEST_DONE.id}`,
    placements: [TEST_DONE],
    disabled: [],
  },
  {
    name: '07-review',
    path: `/test?result=${TEST_DONE.id}&review=1`,
    placements: [TEST_DONE],
    disabled: ['السابق'],
    fits: true,
    shows: '.board',
  },
  { name: '08-home', path: '/', disabled: [] },
  { name: '08-home-resume', path: '/', games: ALL_OPEN, disabled: [] },
  { name: '20-train', path: '/train', disabled: [] },
  // أطول حالة: ناقصة من كل نوع، ونورة، والمدرب يتكلم
  { name: '20-train-both', path: '/train', games: ALL_OPEN, choices: { coachId: 'noura' }, disabled: [] },
  { name: '20-train-quiet', path: '/train', choices: { coachId: 'noura', coachQuiet: true }, disabled: [] },
  { name: '21-puzzles', path: '/puzzles', disabled: [] },
  // بلا مباراة محللة لا تمارين، والسبب جنبه
  { name: '21-mistakes', path: '/puzzles?tab=mistakes', disabled: ['درّبني على غلطاتي'] },
  { name: '21-wins', path: '/puzzles?tab=wins', disabled: [] },
  { name: '21-puzzle-play', path: '/puzzles/play', disabled: [] },
  { name: '21-win-play', path: '/puzzles/win', disabled: [] },
  { name: '22-openings', path: '/openings', disabled: [] },
  { name: '22-opening-learn', path: '/openings/learn', disabled: [] },
  { name: '23-rated', path: '/rated', disabled: [] },
  { name: '23-rated-resume', path: '/rated', games: ALL_OPEN, disabled: [] },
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
    ...LIVE,
    prepare: async (page) => {
      await askThreat(page);
      await page.getByRole('button', { name: 'ليش؟' }).click();
      await page.locator('.square--focus').waitFor();
    },
  },
  ...PUZZLE_CASES,
  ...COACH_CASES,
];

export const siteOf = ({ devOnly }: ScreenCase) => (devOnly ? DEV_SITE : SITE);

/** ما على الجهاز قبل فتح الشاشة. */
export const stateOf = (screen: ScreenCase) => {
  const { firstVisit, games = [], placements = [], drills = [], practice = [], choices } = screen;
  // الناقصة بلا تحليل محفوظ
  const finished = games.filter(({ outcome }) => outcome !== null);
  return savedState(firstVisit ? null : { welcomed: true, ...choices }, games, analysesOf(finished), {
    placements,
    drills,
    practice,
  });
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

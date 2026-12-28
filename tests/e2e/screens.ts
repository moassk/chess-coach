import type { GameRecord } from '../../src/data/records';
import { DRAWN, LOST, WON } from '../games';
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
}

export const SCREENS: ScreenCase[] = [
  { name: '01-training', path: '/play/training', devOnly: true, disabled: ['تراجع'], fits: true },
  { name: '02-what-to-do', path: '/play/training?state=think', devOnly: true, disabled: ['تراجع'], fits: true },
  { name: '03-free-play', path: '/play/free', disabled: [], fits: true },
  { name: '03-rated', path: '/play/rated', devOnly: true, disabled: ['استسلام'], fits: true },
  { name: '04-sample-result', path: '/dev/result', devOnly: true, disabled: [] },
  { name: '04-won', path: '/result', games: [WON], disabled: [] },
  { name: '04-lost', path: '/result', games: [LOST], disabled: [] },
  { name: '04-draw', path: '/result', games: [DRAWN], disabled: [] },
  { name: '05-real-white', path: '/review', games: [WON], disabled: ['السابق'], fits: true },
  { name: '05-real-black', path: '/review', games: [LOST], disabled: ['السابق'], fits: true },
  {
    name: '05-real-all',
    path: '/review?view=all&move=20',
    games: [WON],
    disabled: [],
    fits: true,
  },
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
  { name: '08-home', path: '/', disabled: ['تدريب', 'مصنفة'] },
  { name: '09-coaches', path: '/coaches', disabled: [] },
  {
    name: '10-settings',
    path: '/settings',
    disabled: [],
  },
  { name: 'speed', path: '/speed', disabled: [] },
  { name: '11-training-why', path: '/play/training?state=why', devOnly: true, disabled: ['تراجع'], fits: true },
];

export const siteOf = ({ devOnly }: ScreenCase) => (devOnly ? DEV_SITE : SITE);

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
}

export const SCREENS: ScreenCase[] = [
  { name: '01-training', path: '/play/training', disabled: ['تراجع'], fits: true },
  { name: '02-what-to-do', path: '/play/training?state=think', disabled: ['تراجع'], fits: true },
  { name: '03-free-play', path: '/play/free', disabled: [], fits: true },
  { name: '03-rated', path: '/play/rated', disabled: ['استسلام'], fits: true },
  { name: '04-result', path: '/result', disabled: [] },
  { name: '05-review', path: '/review', disabled: ['جرّبها بنفسك'], fits: true },
  {
    name: '05-review-no-text',
    path: '/review?move=15',
    disabled: ['جرّبها بنفسك'],
    fits: true,
  },
  { name: '05-review-all', path: '/review?view=all', disabled: ['جرّبها بنفسك'], fits: true },
  { name: '06-welcome', path: '/', disabled: ['اعرف مستواي'], firstVisit: true },
  { name: '07-placement', path: '/test', disabled: ['ما أدري، التالي'] },
  { name: '08-home', path: '/', disabled: ['تدريب', 'مصنفة'] },
  { name: '09-coaches', path: '/coaches', disabled: [] },
  {
    name: '10-settings',
    path: '/settings',
    disabled: ['تنزيل', 'اختيار'],
  },
  { name: '12-maia-lab', path: '/maia', disabled: [] },
  { name: '11-training-why', path: '/play/training?state=why', disabled: ['تراجع'], fits: true },
];

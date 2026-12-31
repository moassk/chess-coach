import type { PlayMode } from './records';

/**
 * أوضاع اللعب: الاسم والوصف في مكان واحد لكل الشاشات.
 * resume: نص الزر إذا فيه مباراة ناقصة.
 */
export const MODES = {
  training: {
    id: 'training',
    name: 'تدريب',
    /** ثابت إلى أن توجد الخطة في الخطوة 8 */
    title: 'تدريب: حماية القطع',
    startLine: 'المدرب يوقفك ويسألك',
    resume: 'كمّل التدريب',
    path: '/play/training',
  },
  /** «المدرب ساكت». اسمه القديم «لعب حر»، والمعرّف والمسار باقيان للمباريات والنسخ القديمة */
  free: {
    id: 'free',
    name: 'تدريب هادي',
    startLine: 'المدرب ساكت، والتحليل بعد المباراة',
    resume: 'كمّل التدريب الهادي',
    note: 'المدرب ساكت ونقاطك ما تتغير. التحليل يجيك بعد المباراة.',
    path: '/play/free',
  },
  rated: {
    id: 'rated',
    name: 'مصنفة',
    startLine: 'بدون مساعدة، وتغيّر نقاطك',
    resume: 'كمّل مصنفتك',
    note: 'المدرب ساكت، والنتيجة تغيّر نقاطك.',
    path: '/play/rated',
  },
} as const;

export interface Slot {
  name: string;
  homeLine: string;
  path: string;
  /** المباراة الناقصة في أحدها تظهر على زر الخانة */
  modes: readonly PlayMode[];
}

/** خانات الرئيسية الثلاث، بترتيب أزرارها. الأولى هي الأساسية. */
export const SLOTS = {
  training: { name: 'تدريب', homeLine: 'مع المدرب، أو وهو ساكت', path: '/train', modes: ['training', 'free'] },
  puzzles: { name: 'ألغاز', homeLine: 'مواقف تحلها، ومنها غلطاتك', path: '/puzzles', modes: [] },
  rated: { name: 'مصنّف', homeLine: 'بدون مساعدة، وتغيّر نقاطك', path: '/rated', modes: ['rated'] },
} as const satisfies Record<string, Slot>;

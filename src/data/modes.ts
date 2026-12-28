/**
 * أوضاع اللعب: الاسم والوصف في مكان واحد لكل الشاشات.
 * ready: هل الوضع يشتغل فعلًا. غير الجاهز زره معطّل في الرئيسية (المصنفة خطوة 7).
 * resume: نص الزر إذا فيه مباراة ناقصة.
 */
export const MODES = {
  training: {
    id: 'training',
    name: 'تدريب',
    /** ثابت إلى أن توجد الخطة في الخطوة 8 */
    title: 'تدريب: حماية القطع',
    homeLine: 'المدرب يوقفك ويسألك',
    resume: 'كمّل التدريب',
    path: '/play/training',
    ready: true,
  },
  free: {
    id: 'free',
    name: 'لعب حر',
    homeLine: 'المدرب ساكت، والتحليل بعد المباراة',
    resume: 'كمّل مباراتك',
    note: 'المدرب ساكت ونقاطك ما تتغير. التحليل يجيك بعد المباراة.',
    path: '/play/free',
    ready: true,
  },
  rated: {
    id: 'rated',
    name: 'مصنفة',
    homeLine: 'بدون مساعدة، وتغيّر نقاطك',
    note: 'المدرب ساكت، والنتيجة تغيّر نقاطك.',
    path: '/play/rated',
    ready: false,
  },
} as const;

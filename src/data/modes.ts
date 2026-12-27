/**
 * أوضاع اللعب: الاسم والوصف في مكان واحد لكل الشاشات.
 * ready: هل الوضع يشتغل فعلًا. غير الجاهز زره معطّل في الرئيسية (التدريب خطوة 6، والمصنفة 7).
 * الوعد بالتحليل بعد المباراة محذوف من النصوص إلى الخطوة 4.
 */
export const MODES = {
  training: {
    name: 'تدريب',
    homeLine: 'المدرب يوقفك ويسألك',
    path: '/play/training',
    ready: false,
  },
  free: {
    name: 'لعب حر',
    homeLine: 'المدرب ساكت',
    note: 'المدرب ساكت ونقاطك ما تتغير.',
    path: '/play/free',
    ready: true,
  },
  rated: {
    name: 'مصنفة',
    homeLine: 'بدون مساعدة، وتغيّر نقاطك',
    note: 'المدرب ساكت، والنتيجة تغيّر نقاطك.',
    path: '/play/rated',
    ready: false,
  },
} as const;

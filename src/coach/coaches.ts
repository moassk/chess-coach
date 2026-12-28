export type CoachId = 'abu-saleh' | 'noura';

export interface Coach {
  id: CoachId;
  name: string;
  /** الحرف داخل الدائرة */
  letter: string;
  style: string;
  teaches: string;
  /** السطر تحت الاسم في الرئيسية */
  homeLine: string;
  strengthLabel: string;
  chooseLabel: string;
  currentLabel: string;
}

export const COACHES: Record<CoachId, Coach> = {
  'abu-saleh': {
    id: 'abu-saleh',
    name: 'أبو صالح',
    letter: 'ص',
    style: 'هادي ويسألك كثير',
    teaches: 'يعلمك تحمي قطعك، ووش تسوي بعد ما تطلّعها.',
    homeLine: 'هادي، يعلمك وش تسوي بعد الافتتاح',
    strengthLabel: 'قوته',
    chooseLabel: 'اختره',
    currentLabel: 'مدربك الحين',
  },
  noura: {
    id: 'noura',
    name: 'نورة',
    letter: 'ن',
    style: 'جريئة ومتحمسة',
    teaches: 'تعلمك تشوف التهديد عليك، وتلقى متى تهجم أنت.',
    homeLine: 'جريئة ومتحمسة',
    strengthLabel: 'قوتها',
    chooseLabel: 'اخترها',
    currentLabel: 'مدربتك الحين',
  },
};

/** التدريب مع أبو صالح وحده، إلى أن تتكلم نورة في الخطوة 8. */
export const TRAINING_COACH: CoachId = 'abu-saleh';

export const COACH_LIST = Object.values(COACHES);

import type { CoachId } from '../coach/coaches';
import type { Color, Outcome } from '../engine/game';

/** سجل مباراة واحدة. كل ما بعده (النقاط والخطة والتحليل) يُحسب من هذه السجلات. */
export interface GameRecord {
  /** ثابت للأبد، وبه تتزامن المباراة بين الأجهزة في الخطوة 5 */
  id: string;
  /** وقت البداية وآخر حفظ، بصيغة ISO */
  startedAt: string;
  savedAt: string;
  mode: 'free';
  coachId: CoachId;
  strength: number;
  playerColor: Color;
  /** «e2e4»، من بداية المباراة */
  moves: readonly string[];
  /** النتيجة وسببها. null يعني أن المباراة لم تنتهِ */
  outcome: Outcome | null;
}

export interface Settings {
  coachStops: number;
  confirmMove: boolean;
  coordinates: boolean;
}

/** اختيارات اللاعب. سجل واحد لكل جهاز. */
export interface Choices {
  coachId: CoachId;
  /** القوة اليدوية لكل مدرب. الغائب منها تلقائي */
  strengths: Partial<Record<CoachId, number>>;
  settings: Settings;
  /** تجاوز شاشة أول دخول */
  welcomed: boolean;
}

export const DEFAULT_CHOICES: Choices = {
  coachId: 'abu-saleh',
  strengths: {},
  settings: { coachStops: 4, confirmMove: true, coordinates: true },
  welcomed: false,
};

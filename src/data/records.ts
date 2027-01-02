import type { CoachId } from '../coach/coaches';
import type { Chattiness } from '../coach/comment';
import type { GameMistake } from '../coach/drills/mistakes';
import type { Day, Scheduled } from '../coach/drills/schedule';
import type { GameSkills } from '../coach/skills';
import type { Passes } from '../coach/talk/game';
import type { ReviewAnswer } from '../coach/talk/question';
import type { TrainingLog } from '../coach/trainer';
import type { Color, Outcome } from '../engine/game';
import type { PositionLines } from '../engine/stockfish/lines';

export type PlayMode = 'free' | 'training' | 'rated';
export const PLAY_MODES: readonly PlayMode[] = ['free', 'training', 'rated'];

/** سجل مباراة واحدة. كل ما بعده (النقاط والخطة والتحليل) يُحسب من هذه السجلات. */
export interface GameRecord {
  /** ثابت للأبد، وبه تتزامن المباراة بين الأجهزة في الخطوة 5 */
  id: string;
  /** وقت البداية وآخر حفظ، بصيغة ISO */
  startedAt: string;
  savedAt: string;
  mode: PlayMode;
  coachId: CoachId;
  strength: number;
  playerColor: Color;
  /** «e2e4»، من بداية المباراة */
  moves: readonly string[];
  /** النتيجة وسببها. null يعني أن المباراة لم تنتهِ */
  outcome: Outcome | null;
  /** في التدريب فقط: توقفات المدرب، وكل سؤال وجوابه */
  training?: TrainingLog;
  /** أجوبتك على «وش كان في بالك؟» في المراجعة، بترتيب النقلات */
  answers?: readonly ReviewAnswer[];
  /**
   * زمن كل نقلة لك بالمللي ثانية، بترتيب نقلاتك، بلا وقت إخفاء الصفحة. لا يُعرض الآن.
   * null: نقلة لُعبت قبل أن نقيس. والمباريات القديمة بلا الحقل كله
   */
  times?: readonly (number | null)[];
  /** بدأت غيرها قبل أن تكملها: لا نتيجة لها، ولا تُكمل، ولا تُحسب في شيء. outcome معها null. ليست للمصنفة */
  abandoned?: true;
  /** رقم خط الافتتاحية الذي بدأت منه المباراة */
  opening?: string;
}

/** نقلاتك أنت من نقلات المباراة كلها. الأبيض يبدأ. */
export const ownMoveCount = (moves: readonly string[], playerColor: Color): number =>
  Math.floor((moves.length + (playerColor === 'w' ? 1 : 0)) / 2);

/** استسلام قبل أن تلعب هذا العدد يلغي المباراة. */
export const LEAST_MOVES_TO_COUNT = 4;

/** لو استسلمت الآن: تُلغى، أو تُحسب خسارة. */
export const wouldBeVoided = ({ moves, playerColor }: Pick<GameRecord, 'moves' | 'playerColor'>): boolean =>
  ownMoveCount(moves, playerColor) < LEAST_MOVES_TO_COUNT;

/**
 * «ملغاة»: انتهت بالاستسلام ولعبت فيها أقل من 4 نقلات، في أي وضع. كش المات والتعادل يُحسبان مهما قصرت.
 * تُحسب من السجل ولا تُحفظ، فتشمل المباريات القديمة. المصدر الوحيد لها.
 */
export const isVoided = (game: Pick<GameRecord, 'outcome' | 'moves' | 'playerColor'>): boolean =>
  game.outcome?.reason === 'resignation' && wouldBeVoided(game);

/** انتهت وليست ملغاة: وحدها تدخل النقاط والمهارات والتحليل والتمارين والأعداد. */
export const isCounted = (game: Pick<GameRecord, 'outcome' | 'moves' | 'playerColor'>): boolean =>
  game.outcome !== null && !isVoided(game);

export type PracticeKind = 'puzzle' | 'win' | 'opening';
export const PRACTICE_KINDS: readonly PracticeKind[] = ['puzzle', 'win', 'opening'];

/**
 * ما يُحفظ لتدريب خارج المباريات: لغز، أو «كمّل الفوز»، أو خط افتتاحية. متى يرجع: schedule.ts.
 * سجل واحد لكل مفتاح، وآخر جواب يحل محل الذي قبله.
 */
export interface PracticeRecord extends Scheduled {
  /** «puzzle:<رقم اللغز>» أو «win:<رقم المباراة>» أو «opening:<رقم الخط>»: practiceKey */
  key: string;
  kind: PracticeKind;
  streak: number;
  due: Day | null;
  last: Day;
  /** وقت آخر جواب، ISO */
  at: string;
  /** آخر جواب صح من أول مرة بلا تلميح */
  clean: boolean;
  /** مستوى الألغاز بعد هذا الجواب. null لغير الألغاز */
  level: number | null;
  /** مرحلة تعلم الافتتاحية. صفر لغيرها */
  stage: number;
}

export const practiceKey = (kind: PracticeKind, id: string): string => `${kind}:${id}`;

/** ما قاسه اختبار منتهٍ. */
export interface PlacementResult {
  finishedAt: string;
  level: number;
  margin: number;
}

/**
 * اختبار «اعرف مستواي»، ناقص أو منتهٍ. كل جواب وكل نقلة تُحفظ فيه، فالخروج يحفظ المكان.
 * مباراته القصيرة ليست من «مبارياتي»: تقف بعد 20 نقلة بلا نتيجة.
 */
export interface PlacementRecord {
  id: string;
  startedAt: string;
  savedAt: string;
  /** الرقم الذي اخترته لنفسك قبله */
  chosen: number;
  /** معرّفات المواقف في البنك، بترتيبها */
  items: readonly string[];
  /** أجوبتك بالترتيب نفسه. null: «ما أدري» */
  answers: readonly (string | null)[];
  game: {
    coachId: CoachId;
    strength: number;
    playerColor: Color;
    moves: readonly string[];
    resigned: boolean;
  };
  /** null إلى أن ينتهي */
  result: PlacementResult | null;
}

/**
 * تحليل مباراة منتهية، بمعرّفها. يُعاد حسابه إذا ضاع، فلا يدخل النسخة الاحتياطية.
 * نحفظ جواب المحرك فقط، والتصنيف والشرح يُحسبان منه كل مرة.
 */
export interface AnalysisRecord {
  id: string;
  /** ANALYSIS_ENGINE وقت التحليل */
  engine: string;
  /** لكل موقف: قبل أول نقلة، ثم بعد كل نقلة */
  lines: readonly PositionLines[];
  /** تحليل «لو مرّرت دورك»، لكلام المدرب في المراجعة. يُحسب أول مرة */
  passes?: Passes;
  /** دقة اللاعب، لقائمة «مبارياتي». null: لا نقلات تكفي */
  accuracy?: number | null;
  /** ما قالته المباراة عن مهاراتك، للرئيسية */
  skills?: GameSkills;
  /** غلطاتك فيها، للتمارين و«أكثر أخطائك». version: MISTAKES_VERSION وقت حسابها، وإذا تغيّر تُحسب من جديد */
  mistakes?: { version: number; list: readonly GameMistake[] };
}

export interface Settings {
  coachStops: number;
  /** «هادي» يعلّق على المهم فقط */
  coachStyle: Chattiness;
  confirmMove: boolean;
  coordinates: boolean;
}

/** اختيارات اللاعب. سجل واحد لكل جهاز. */
export interface Choices {
  coachId: CoachId;
  /** القوة اليدوية لكل مدرب. الغائب منها تلقائي */
  strengths: Partial<Record<CoachId, number>>;
  settings: Settings;
  /** «المدرب ساكت»: مباراة التدريب الجديدة هادية، بوضع free */
  coachQuiet: boolean;
  /** تجاوز شاشة أول دخول */
  welcomed: boolean;
}

export const DEFAULT_CHOICES: Choices = {
  coachId: 'abu-saleh',
  strengths: {},
  settings: { coachStops: 4, coachStyle: 'chatty', confirmMove: true, coordinates: true },
  coachQuiet: false,
  welcomed: false,
};

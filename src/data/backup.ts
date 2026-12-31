import { COACHES, type CoachId } from '../coach/coaches';
import { STRENGTH } from '../coach/strength';
import type { DrillRecord } from '../coach/drills/schedule';
import { ALERT_KINDS, type Question, type TrainingAlert, type TrainingLog, type TrainingPlan } from '../coach/trainer';
import type { Stop } from '../coach/stops';
import { INTENTS, realAnswers, type Intent, type ReviewAnswer } from '../coach/talk/question';
import { Game, otherColor, type EndReason, type Outcome } from '../engine/game';
import {
  DEFAULT_CHOICES,
  PLAY_MODES,
  PRACTICE_KINDS,
  practiceKey,
  type Choices,
  type GameRecord,
  type PlacementRecord,
  type PlacementResult,
  type PlayMode,
  type PracticeKind,
  type PracticeRecord,
  type Settings,
} from './records';

const APP = 'chess-coach';
/**
 * يزيد فقط إذا تغيّر شكل الملف بما لا تفهمه النسخ القديمة.
 * 2: مباريات التدريب وسجل توقفاتها. 3: المصنفات واختبارات المستوى. 4: مباريات تُركت بلا نتيجة، وتمارين غلطاتك.
 * 5: الألغاز و«كمّل الفوز» والافتتاحيات، و«المدرب ساكت»، وتنبيهات المدرب وخططه في سجل التدريب.
 * الأقدم يُقرأ كما هو.
 */
const VERSION = 5;

export interface Backup {
  games: GameRecord[];
  placements: PlacementRecord[];
  drills: DrillRecord[];
  practice: PracticeRecord[];
  choices: Choices;
}

export type BackupProblem = 'damaged' | 'newer';

/** الملف مرفوض كله، ولم يتغير شيء على الجهاز. */
export class BackupError extends Error {
  readonly problem: BackupProblem;
  constructor(problem: BackupProblem, detail: string) {
    super(detail);
    this.problem = problem;
  }
}

export const backupName = (now: Date): string =>
  `${APP}-${now.toISOString().slice(0, 10)}.json`;

export function writeBackup({ games, placements, drills, practice, choices }: Backup, now: Date): string {
  const head = { app: APP, version: VERSION, savedAt: now.toISOString() };
  return JSON.stringify({ ...head, choices, games, placements, drills, practice });
}

function check(valid: boolean, detail: string): asserts valid {
  if (!valid) throw new BackupError('damaged', detail);
}

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isCoach = (value: unknown): value is CoachId =>
  typeof value === 'string' && Object.hasOwn(COACHES, value);
const isTime = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isStrength = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= STRENGTH.min &&
  (value as number) <= STRENGTH.max;

const REASONS: readonly EndReason[] = [
  'checkmate',
  'resignation',
  'stalemate',
  'repetition',
  'fifty-moves',
  'insufficient-material',
];

function readOutcome(value: unknown): Outcome | null {
  if (value === null) return null;
  check(isObject(value), 'النتيجة');
  const { winner, reason } = value;
  check(winner === null || winner === 'w' || winner === 'b', 'الفائز');
  check(REASONS.includes(reason as EndReason), 'سبب النهاية');
  return { winner, reason: reason as EndReason };
}

/** النقلات تُلعب من جديد، والنتيجة لازم تطابق الموقف الأخير. */
function checkPlayed({ moves, outcome, playerColor }: GameRecord): void {
  let ended: Outcome | null;
  try {
    ended = new Game(moves).position.outcome;
  } catch {
    throw new BackupError('damaged', 'نقلة غير قانونية');
  }
  if (outcome?.reason === 'resignation') {
    check(!ended && outcome.winner === otherColor(playerColor), 'الاستسلام');
  } else {
    check(JSON.stringify(ended) === JSON.stringify(outcome), 'النتيجة لا تطابق الموقف');
  }
}

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 100;
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

/** توقفات المدرب وأسئلته. أرقامها أرقام نقلات اللاعب. */
function readTraining(value: unknown): TrainingLog {
  check(isObject(value), 'سجل التدريب');
  const { stops, questions, alerts, plans } = value;
  check(Array.isArray(stops) && Array.isArray(questions), 'سجل التدريب');
  return {
    stops: stops.map((stop: unknown): Stop => {
      check(isObject(stop) && isCount(stop.n), 'التوقف');
      const { kind, n, returned } = stop;
      check(kind === 'threat' || kind === 'loss', 'نوع التوقف');
      check(Array.isArray(returned) && returned.every((move) => typeof move === 'string'), 'التوقف');
      return { kind, n: n as number, returned };
    }),
    questions: questions.map((question: unknown): Question => {
      check(isObject(question) && isCount(question.n) && isCount(question.wrongTaps), 'السؤال');
      const { n, right, wrongTaps } = question;
      check(typeof right === 'boolean', 'جواب السؤال');
      return { n: n as number, right, wrongTaps: wrongTaps as number };
    }),
    ...(alerts === undefined ? {} : { alerts: readAlerts(alerts) }),
    ...(plans === undefined ? {} : { plans: readPlans(plans) }),
  };
}

function readAlerts(value: unknown): TrainingAlert[] {
  check(Array.isArray(value), 'تنبيهات المدرب');
  return value.map((alert: unknown): TrainingAlert => {
    check(isObject(alert) && isCount(alert.n), 'تنبيه المدرب');
    check(ALERT_KINDS.includes(alert.kind as TrainingAlert['kind']), 'نوع التنبيه');
    return { kind: alert.kind as TrainingAlert['kind'], n: alert.n };
  });
}

function readPlans(value: unknown): TrainingPlan[] {
  check(Array.isArray(value), 'خطط المباراة');
  return value.map((plan: unknown): TrainingPlan => {
    check(isObject(plan) && isId(plan.kind) && isCount(plan.from), 'خطة المباراة');
    const { kind, from, to } = plan;
    check(to === null || (isCount(to) && to >= from), 'نهاية الخطة');
    return { kind, from, to };
  });
}

function readAnswers(value: unknown): ReviewAnswer[] {
  check(Array.isArray(value), 'أجوبة المراجعة');
  return value.map((answer: unknown): ReviewAnswer => {
    check(isObject(answer) && isCount(answer.n), 'جواب المراجعة');
    check(INTENTS.includes(answer.intent as Intent), 'جواب المراجعة');
    return { n: answer.n as number, intent: answer.intent as Intent };
  });
}

/** رقم أو null لكل نقلة لك، بعددها بالضبط. */
function readTimes(value: unknown, moves: readonly string[], playerColor: 'w' | 'b'): (number | null)[] {
  const own = Math.ceil((moves.length - (playerColor === 'w' ? 0 : 1)) / 2);
  check(Array.isArray(value) && value.length === own, 'أزمنة النقلات');
  check(value.every((time) => time === null || isCount(time)), 'أزمنة النقلات');
  return value as (number | null)[];
}

function readGame(value: unknown): GameRecord {
  check(isObject(value), 'المباراة');
  const { id, startedAt, savedAt, mode, coachId, strength, playerColor, moves } = value;
  check(isId(id), 'المعرّف');
  check(isTime(startedAt) && isTime(savedAt), 'الوقت');
  check(PLAY_MODES.includes(mode as PlayMode), 'الوضع');
  check(isCoach(coachId), 'المدرب');
  check(isStrength(strength), 'القوة');
  check(playerColor === 'w' || playerColor === 'b', 'اللون');
  check(Array.isArray(moves) && moves.every((move) => typeof move === 'string'), 'النقلات');
  const outcome = readOutcome(value.outcome);
  const base = { id, startedAt, savedAt, coachId, strength, playerColor } as const;
  const training = mode === 'training' ? { training: readTraining(value.training) } : {};
  const answers = value.answers === undefined ? {} : { answers: readAnswers(value.answers) };
  const times =
    value.times === undefined ? {} : { times: readTimes(value.times, moves, playerColor) };
  const { abandoned, opening } = value;
  check(opening === undefined || isId(opening), 'الافتتاحية');
  check(abandoned === undefined || (abandoned === true && !outcome && mode !== 'rated'), 'مباراة متروكة');
  const game: GameRecord = {
    ...base,
    mode: mode as PlayMode,
    moves,
    outcome,
    ...training,
    ...answers,
    ...times,
    ...(abandoned ? { abandoned } : {}),
    ...(opening === undefined ? {} : { opening }),
  };
  checkPlayed(game);
  return game;
}

function readPlacementResult(value: unknown): PlacementResult | null {
  if (value === null) return null;
  check(isObject(value), 'نتيجة الاختبار');
  const { finishedAt, level, margin } = value;
  check(isTime(finishedAt) && isCount(level) && isCount(margin) && margin > 0, 'نتيجة الاختبار');
  return { finishedAt, level, margin };
}

function readPlacement(value: unknown): PlacementRecord {
  check(isObject(value), 'الاختبار');
  const { id, startedAt, savedAt, chosen, items, answers, game } = value;
  check(isId(id), 'معرّف الاختبار');
  check(isTime(startedAt) && isTime(savedAt) && isCount(chosen), 'الاختبار');
  check(Array.isArray(items) && items.every((item) => typeof item === 'string'), 'مواقف الاختبار');
  check(
    Array.isArray(answers) &&
      answers.length <= items.length &&
      answers.every((move) => move === null || typeof move === 'string'),
    'أجوبة الاختبار',
  );
  check(isObject(game), 'مباراة الاختبار');
  const { coachId, strength, playerColor, moves, resigned } = game;
  check(isCoach(coachId) && isStrength(strength), 'مباراة الاختبار');
  check(playerColor === 'w' || playerColor === 'b', 'مباراة الاختبار');
  check(typeof resigned === 'boolean', 'مباراة الاختبار');
  check(Array.isArray(moves) && moves.every((move) => typeof move === 'string'), 'مباراة الاختبار');
  try {
    new Game(moves);
  } catch {
    throw new BackupError('damaged', 'نقلة غير قانونية');
  }
  return {
    id,
    startedAt,
    savedAt,
    chosen,
    items,
    answers,
    game: { coachId, strength, playerColor, moves, resigned },
    result: readPlacementResult(value.result),
  };
}

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

function readDrill(value: unknown): DrillRecord {
  check(isObject(value), 'التمرين');
  const { key, streak, due, last, games } = value;
  check(typeof key === 'string' && isCount(streak) && isDay(last), 'التمرين');
  check(due === null || isDay(due), 'موعد التمرين');
  check(Array.isArray(games) && games.every((id) => typeof id === 'string'), 'مباريات التمرين');
  try {
    new Game([], `${key} 0 1`);
  } catch {
    throw new BackupError('damaged', 'موقف التمرين');
  }
  return { key, streak, due, last, games };
}

function readPractice(value: unknown): PracticeRecord {
  check(isObject(value), 'سجل التدريب');
  const { key, kind, streak, due, last, at, clean, level, stage } = value;
  check(PRACTICE_KINDS.includes(kind as PracticeKind), 'نوع سجل التدريب');
  const start = practiceKey(kind as PracticeKind, '');
  check(typeof key === 'string' && key.startsWith(start) && key.length > start.length, 'مفتاح سجل التدريب');
  check(isCount(streak) && isDay(last) && (due === null || isDay(due)), 'موعد سجل التدريب');
  check(isTime(at) && typeof clean === 'boolean' && isCount(stage), 'سجل التدريب');
  check(level === null || (Number.isFinite(level) && (level as number) >= 0), 'مستوى الألغاز');
  return { key, kind: kind as PracticeKind, streak, due, last, at, clean, level: level as number | null, stage };
}

function readChoices(value: unknown): Choices {
  check(isObject(value), 'الاختيارات');
  const { coachId, strengths, settings, welcomed, coachQuiet = DEFAULT_CHOICES.coachQuiet } = value;
  check(isCoach(coachId), 'المدرب المختار');
  check(isObject(strengths), 'القوى');
  for (const [coach, strength] of Object.entries(strengths)) {
    check(isCoach(coach) && isStrength(strength), 'قوة المدرب');
  }
  check(isObject(settings), 'الإعدادات');
  // قبل 5 بلا coachQuiet
  check(typeof coachQuiet === 'boolean', 'المدرب ساكت');
  // الإصدار 1 بدون coachStyle
  const { coachStops, confirmMove, coordinates } = settings;
  const coachStyle = settings.coachStyle ?? DEFAULT_CHOICES.settings.coachStyle;
  check(
    [1, 2, 3, 4].includes(coachStops as number) &&
      (coachStyle === 'calm' || coachStyle === 'chatty') &&
      typeof confirmMove === 'boolean' &&
      typeof coordinates === 'boolean',
    'الإعدادات',
  );
  return {
    ...DEFAULT_CHOICES,
    coachId,
    strengths: strengths as Choices['strengths'],
    settings: { coachStops, coachStyle, confirmMove, coordinates } as Settings,
    coachQuiet,
    welcomed: welcomed === true,
  };
}

/** يقرأ الملف كله ويفحصه، أو يرمي BackupError. لا يلمس المحفوظ على الجهاز. */
export function readBackup(text: string): Backup {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new BackupError('damaged', 'ليس JSON');
  }
  check(isObject(file) && file.app === APP, 'ليس من هذا التطبيق');
  check(Number.isInteger(file.version) && (file.version as number) >= 1, 'رقم النسخة');
  if ((file.version as number) > VERSION) throw new BackupError('newer', `نسخة ${file.version}`);
  check(Array.isArray(file.games), 'المباريات');
  const games = file.games.map(readGame);
  check(new Set(games.map((game) => game.id)).size === games.length, 'معرّف مكرر');
  // الإصداران 1 و2 قبل الاختبار
  const placements = (file.version as number) < 3 ? [] : file.placements;
  check(Array.isArray(placements), 'الاختبارات');
  // قبل 4 بلا تمارين
  const drills = (file.version as number) < 4 ? [] : file.drills;
  check(Array.isArray(drills), 'التمارين');
  // قبل 5 بلا ألغاز ولا افتتاحيات
  const practice = (file.version as number) < 5 ? [] : file.practice;
  check(Array.isArray(practice), 'سجلات التدريب');
  return {
    games,
    placements: placements.map(readPlacement),
    drills: drills.map(readDrill),
    practice: practice.map(readPractice),
    choices: readChoices(file.choices),
  };
}

/**
 * المباراة من الملف تحل محل الموجودة فقط إذا كانت نفسها وأكملت بعدها.
 * الموجود لا يُحذف ولا يرجع لنسخة أقدم.
 */
export function continues(fromFile: GameRecord, existing: GameRecord): boolean {
  if (existing.outcome || existing.abandoned) return false;
  const ended = fromFile.outcome !== null || fromFile.abandoned === true;
  const longer = fromFile.moves.length > existing.moves.length || ended;
  return longer && existing.moves.every((move, i) => fromFile.moves[i] === move);
}

/** الاختبار نفسه، وفي الملف أكمل بعد الموجود. المنتهي لا يتغير. */
export function continuesTest(fromFile: PlacementRecord, existing: PlacementRecord): boolean {
  if (existing.result) return false;
  const steps = ({ answers, game, result }: PlacementRecord) =>
    answers.length + game.moves.length + (result ? 1 : 0);
  return steps(fromFile) > steps(existing);
}

/** المباراة الموجودة ومعها أجوبة الملف الناقصة عنها. null إذا لا جديد، أو ليست المباراة نفسها. */
export function withAnswers(existing: GameRecord, fromFile: GameRecord): GameRecord | null {
  if (existing.moves.join() !== fromFile.moves.join()) return null;
  const mine = realAnswers(existing.answers);
  const missing = realAnswers(fromFile.answers).filter(({ n }) => !mine.some((one) => one.n === n));
  if (missing.length === 0) return null;
  return { ...existing, answers: [...mine, ...missing].sort((a, b) => a.n - b.n) };
}

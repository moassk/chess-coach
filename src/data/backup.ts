import { COACHES, type CoachId } from '../coach/coaches';
import { STRENGTH } from '../coach/strength';
import { Game, otherColor, type EndReason, type Outcome } from '../engine/game';
import { DEFAULT_CHOICES, type Choices, type GameRecord } from './records';

const APP = 'chess-coach';
/** يزيد فقط إذا تغيّر شكل الملف بما لا تفهمه النسخ القديمة. */
const VERSION = 1;

export interface Backup {
  games: GameRecord[];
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

export function writeBackup({ games, choices }: Backup, now: Date): string {
  const head = { app: APP, version: VERSION, savedAt: now.toISOString() };
  return JSON.stringify({ ...head, choices, games });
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

function readGame(value: unknown): GameRecord {
  check(isObject(value), 'المباراة');
  const { id, startedAt, savedAt, mode, coachId, strength, playerColor, moves } = value;
  check(typeof id === 'string' && id.length > 0 && id.length <= 100, 'المعرّف');
  check(isTime(startedAt) && isTime(savedAt), 'الوقت');
  check(mode === 'free', 'الوضع');
  check(isCoach(coachId), 'المدرب');
  check(isStrength(strength), 'القوة');
  check(playerColor === 'w' || playerColor === 'b', 'اللون');
  check(Array.isArray(moves) && moves.every((move) => typeof move === 'string'), 'النقلات');
  const outcome = readOutcome(value.outcome);
  const base = { id, startedAt, savedAt, mode, coachId, strength, playerColor } as const;
  const game: GameRecord = { ...base, moves, outcome };
  checkPlayed(game);
  return game;
}

function readChoices(value: unknown): Choices {
  check(isObject(value), 'الاختيارات');
  const { coachId, strengths, settings, welcomed } = value;
  check(isCoach(coachId), 'المدرب المختار');
  check(isObject(strengths), 'القوى');
  for (const [coach, strength] of Object.entries(strengths)) {
    check(isCoach(coach) && isStrength(strength), 'قوة المدرب');
  }
  check(isObject(settings), 'الإعدادات');
  const { coachStops, confirmMove, coordinates } = settings;
  check(
    [1, 2, 3, 4].includes(coachStops as number) &&
      typeof confirmMove === 'boolean' &&
      typeof coordinates === 'boolean',
    'الإعدادات',
  );
  return {
    ...DEFAULT_CHOICES,
    coachId,
    strengths: strengths as Choices['strengths'],
    settings: { coachStops: coachStops as number, confirmMove, coordinates } as Choices['settings'],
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
  return { games, choices: readChoices(file.choices) };
}

/**
 * المباراة من الملف تحل محل الموجودة فقط إذا كانت نفسها وأكملت بعدها.
 * الموجود لا يُحذف ولا يرجع لنسخة أقدم.
 */
export function continues(fromFile: GameRecord, existing: GameRecord): boolean {
  if (existing.outcome) return false;
  const longer = fromFile.moves.length > existing.moves.length || fromFile.outcome !== null;
  return longer && existing.moves.every((move, i) => fromFile.moves[i] === move);
}

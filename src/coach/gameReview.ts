import type { PositionLines } from '../engine/stockfish/lines';
import { kingWindow, type KingWindow } from './backRank';
import { classifyGame, givesAway, hasMateInOne, LIMITS } from './classify';
import { timesText } from './countText';
import { explainMistake, isReason, type Explanation, type ReasonKind } from './explain';
import type { AnalyzedMove, LabeledMove, Side } from './moves';
import { summarizeSide, type SideSummary } from './summary';
import { winChance } from './winChance';

/** نقلة للاعب في شاشة التحليل. لكل خطأ جملة: سببه إذا ثبت، وإلا أقوى رد. */
export interface ReviewedMove extends LabeledMove {
  explanation: Explanation | null;
  /** الموقف قبلها، لـ«جرّبها بنفسك» */
  fenBefore: string;
  /** نقلة ثانية قريبة من الأفضل، تُقبل في «جرّبها بنفسك» */
  alsoGood: string | null;
  /** بعدها عند خصمك كش مات، والأفضل ما يسمح به. ولو لم ينقص فرصتك */
  allowsMate: boolean;
  /** من classify.ts: givesAway */
  gaveAway: boolean;
}

export interface GameReview {
  /** كل نقلات المباراة للونين */
  moves: readonly LabeledMove[];
  /** نقلات اللاعب فقط */
  mine: ReviewedMove[];
  /** أهم اللحظات بترتيب المباراة. 5 أو أقل */
  moments: ReviewedMove[];
  summary: Record<Side, SideSummary>;
  /** null إذا لا يوجد خطأ كبير، ولم يثبت سبب لأي خطأ */
  lesson: string | null;
}

/** مباراة حقيقية: كل نقلة ومعها فرصتها. مباراة المثال بلا فرص. */
export interface RealReview extends GameReview {
  moves: readonly AnalyzedMove[];
  /** مات الصف الأخير، انتهت به أو سمحت به: البيدق الذي كان يفتح لملكك مخرجًا. null: ليس كذلك */
  window: KingWindow | null;
}

export const MOMENTS = 5;

/** صاحب الدور عنده كش مات قادم، أو قادم عليه. */
const isMating = ([best]: PositionLines) => !!best && 'mate' in best.score && best.score.mate > 0;
const isMated = ([best]: PositionLines) => !!best && 'mate' in best.score && best.score.mate < 0;

const MISTAKES = new Set(['weak', 'miss', 'mistake', 'blunder']);
export const isMistake = ({ label }: LabeledMove): boolean => MISTAKES.has(label);

/**
 * أكبر الأخطاء، ومعها أفضل «رائع» إن وُجدت، وأول مات في نقلة فاتك: قد لا ينقص فرصتك، فلا يظهر
 * بحجم خسارته. البقية منه لا تدخل، حتى لا تمتلئ القائمة بالشيء نفسه. missedMates أرقام نقلاتها.
 */
function pickMoments(
  mine: readonly ReviewedMove[],
  gaps: ReadonlyMap<number, number>,
  missedMates: readonly number[],
) {
  const [great] = mine
    .filter(({ label }) => label === 'great')
    .sort((a, b) => (gaps.get(b.n) ?? 0) - (gaps.get(a.n) ?? 0));
  const mate = mine.find(({ n }) => n === missedMates[0]);
  const always = [great, mate].filter((move) => move !== undefined);
  const mistakes = mine
    .filter((move) => isMistake(move) && !missedMates.includes(move.n))
    .sort((a, b) => b.loss - a.loss || a.n - b.n)
    .slice(0, MOMENTS - always.length);
  return [...mistakes, ...always].sort((a, b) => a.n - b.n);
}

/** لكل نوع: كم مرة، ثم عادة تمنعه. شاشة النهاية تعرضهما معًا، والمدرب في الختام يفصلهما. */
const LESSONS: Record<ReasonKind, [lesson: (times: string) => string, habit: string]> = {
  stalemated: [() => '', 'قبل كل نقلة، تأكد إن ملكه يقدر يتحرك أو إنه في كش.'],
  'allowed-mate': [(times) => `سمحت لخصمك بكش مات ${times}.`, 'قبل ما تلعب، شوف وش كشاته عليك.'],
  'ignored-mate': [(times) => `تركت تهديد كش مات ${times}.`, 'قبل ما تلعب، شوف وش كشاته عليك.'],
  'missed-mate': [(times) => `فاتك كش مات ${times}.`, 'إذا ملكه مكشوف، جرّب كل كش بعينك أول.'],
  'hung-piece': [(times) => `تركت قطعة بلا حماية ${times}.`, 'قبل ما تلعب، شوف وش يقدر ياخذ خصمك.'],
  'losing-trade': [(times) => `دخلت تبادل خاسر ${times}.`, 'قبل ما تلعب، احسب وش تاخذ ووش تخسر.'],
  'ignored-threat': [(times) => `تركت قطعة مهددة ${times}.`, 'قبل ما تلعب، شوف وش يهدد خصمك.'],
  'allowed-fork': [(times) => `سمحت لخصمك بشوكة ${times}.`, 'قبل ما تلعب، شوف وين يقدر حصانه يكش ويهاجم.'],
  discovered: [(times) => `وقعت في هجوم مكشوف ${times}.`, 'انتبه لقطعه اللي ورا قطعة ثانية على نفس الخط.'],
  pinned: [(times) => `خسرت قطعة مربوطة ${times}.`, 'القطعة اللي وراها ملكك أو وزيرك، لا تعتمد عليها.'],
  overloaded: [(times) => `حمّلت قطعة وحدة حماية شيئين ${times}.`, 'احسب كم شي تحميه كل قطعة لك.'],
  'check-wins': [(times) => `سمحت بكش يكسب قطعة ${times}.`, 'قبل ما تلعب، شوف كل كش عنده وش ياخذ بعده.'],
  trapped: [(times) => `انحبست لك قطعة ${times}.`, 'قبل ما تحط قطعة، تأكد إن لها مربع ترجع له.'],
  'missed-capture': [(times) => `فاتك أكل مجاني ${times}.`, 'كل نقلة، دوّر على قطعة له بلا حماية.'],
  'missed-fork': [(times) => `فاتتك شوكة ${times}.`, 'دوّر على نقلة تهاجم قطعتين مع بعض.'],
  'missed-attack': [(times) => `فاتك هجوم على قطعة أغلى ${times}.`, 'دوّر على قطعة غالية تقدر تهاجمها بأرخص منها.'],
  'missed-gain': [(times) => `فاتك مكسب ${times}.`, 'كل نقلة، احسب الكش والأكل نقلتين قدام.'],
  'lost-pawn': [(times) => `خسرت بيدق ${times}.`, 'قبل ما تلعب، شوف كل بيدق لك: من يهاجمه ومن يحميه؟'],
  'missed-pawn': [(times) => `فاتك بيدق ${times}.`, 'كل نقلة، دوّر على بيدق له بلا حماية.'],
};

export interface Lesson {
  /** general: أكبر الأخطاء بلا سبب مثبت، فلا ندّعي لها سببًا */
  kind: ReasonKind | 'general' | 'back-rank';
  /** فاضي للجمود: نتيجته تكفي */
  lesson: string;
  habit: string;
}

const GENERAL: Lesson = {
  kind: 'general',
  lesson: 'أكبر أخطائك ما لها سبب واحد أكيد.',
  habit: 'قبل كل نقلة، شوف كل كش وكل أكل.',
};

const windowLesson = ({ from, to }: KingWindow): Lesson => ({
  kind: 'back-rank',
  lesson: `افتح نافذة لملكك. بيدقك من ${from} إلى ${to} كان يعطيه مخرج.`,
  habit: 'إذا ملكك ورا بيادقه، خل له مربع يطلع له.',
});

/** أسباب البيدق آخرًا، حتى لو تكررت: القطعة أهم. */
const isSmall = (kind: ReasonKind) => kind === 'lost-pawn' || kind === 'missed-pawn';

/**
 * السبب المثبت الذي خسّرك أكثر في المباراة كلها، لا الذي تكرر أكثر. والجمود أولًا: ضيّع الفوز كله.
 * ومات الصف الأخير بعده: درسه معروف، وله نقلة تمنعه. مع خطأ كبير أو سماح بكش مات لا يكون البيدق هو الدرس: إذا لم يثبت سبب أكبر منه، فدرس عام.
 */
export function findLesson(mine: readonly ReviewedMove[], window: KingWindow | null = null): Lesson | null {
  const totals = new Map<ReasonKind, { times: number; loss: number }>();
  for (const move of mine.filter(isMistake)) {
    // «أقوى رد» معلومة، فلا نبني عليها درسًا
    if (!isReason(move.explanation)) continue;
    const { kind } = move.explanation;
    const { times, loss } = totals.get(kind) ?? { times: 0, loss: 0 };
    totals.set(kind, { times: times + 1, loss: loss + move.loss });
  }
  const [most] = [...totals].sort(
    ([a, one], [b, two]) =>
      Number(b === 'stalemated') - Number(a === 'stalemated') ||
      Number(isSmall(a)) - Number(isSmall(b)) ||
      two.loss - one.loss ||
      two.times - one.times,
  );
  if (window && most?.[0] !== 'stalemated') return windowLesson(window);
  const isSerious = mine.some(({ label, allowsMate }) => label === 'blunder' || allowsMate);
  if (isSerious && (!most || isSmall(most[0]))) return GENERAL;
  if (!most) return null;
  const [kind, { times }] = most;
  const [lesson, habit] = LESSONS[kind];
  return { kind, lesson: lesson(timesText(times)), habit };
}

/** الدرس والعادة في جملة، لشاشة النهاية. */
export function lessonOf(mine: readonly ReviewedMove[], window: KingWindow | null = null): string | null {
  const found = findLesson(mine, window);
  return found && [found.lesson, found.habit].filter(Boolean).join(' ');
}

/**
 * ثاني أفضل نقلة، إذا كان فرقها عن الأفضل أقل من 5%، ولا تسلّم قطعة ولا تسمح بمات.
 * رد الخصم عليها من خطها نفسه.
 */
export function closeSecond(fenBefore: string, before: PositionLines): string | null {
  const [best, second] = before;
  const [uci, ...pv] = second?.pv ?? [];
  if (!best || !second || !uci) return null;
  if (winChance(best.score) - winChance(second.score) >= LIMITS.weak) return null;
  const { score } = second;
  const his = 'mate' in score ? { mate: -score.mate } : { cp: -score.cp };
  return givesAway({ fenBefore, uci, before, after: [{ score: his, pv }] }) === null ? uci : null;
}

/**
 * انتهت بمات الصف الأخير، أو كانت ستنتهي به: استسلمت قبله، أو كان عند خصمك مباشرة وما لعبه.
 * إذا انتهت بمات عليك من نوع ثانٍ فهو القصة، لا ما نجوت منه قبله.
 */
function findWindow(
  moves: readonly AnalyzedMove[],
  mine: readonly ReviewedMove[],
  lines: readonly PositionLines[],
): KingWindow | null {
  const last = moves[moves.length - 1];
  const own = mine[mine.length - 1];
  if (!last || !own) return null;
  if (last.san.endsWith('#') && last.side !== own.side) return kingWindow(own.fenBefore, own.uci, [last.uci]);
  for (const move of [...mine].reverse()) {
    const { fenBefore, uci, explanation } = move;
    if (explanation?.kind !== 'allowed-mate' && explanation?.kind !== 'ignored-mate') continue;
    const ply = moves.findIndex((one) => one.fenBefore === fenBefore);
    const pv = lines[ply + 1]?.[0]?.pv ?? [];
    const found = pv.length === 1 || move === own ? kingWindow(fenBefore, uci, pv) : null;
    if (found) return found;
  }
  return null;
}

/** كل ما تعرضه شاشتا النهاية والتحليل عن مباراة حقيقية. strength قوة الخصم، لـ«مستوى الأداء». */
export function reviewGame(
  uciMoves: readonly string[],
  lines: readonly PositionLines[],
  player: Side,
  strength: number | null = null,
): RealReview {
  const moves = classifyGame(uciMoves, lines);
  const gaps = new Map<number, number>();
  const missedMates: number[] = [];
  const mine = moves.flatMap((move, ply): ReviewedMove[] => {
    if (move.side !== player) return [];
    const [before, after] = [lines[ply] ?? [], lines[ply + 1] ?? []];
    const [best, second] = before;
    const gap = best && second ? winChance(best.score) - winChance(second.score) : null;
    gaps.set(move.n, gap ?? 0);
    const { fenBefore, uci } = move;
    const explanation = isMistake(move) ? explainMistake({ fenBefore, uci, before, after }) : null;
    if (explanation?.kind === 'missed-mate' && hasMateInOne(fenBefore, before)) {
      missedMates.push(move.n);
    }
    return [
      {
        ...move,
        fenBefore,
        explanation,
        alsoGood: closeSecond(fenBefore, before),
        allowsMate: isMating(after) && !isMated(before),
      },
    ];
  });
  const window = findWindow(moves, mine, lines);
  return {
    moves,
    mine,
    window,
    moments: pickMoments(mine, gaps, missedMates),
    summary: { w: summarizeSide(moves, 'w', strength), b: summarizeSide(moves, 'b', strength) },
    lesson: lessonOf(mine, window),
  };
}

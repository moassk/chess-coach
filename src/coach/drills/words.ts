import { Game } from '../../engine/game';
import { Scene } from '../../engine/scene';
import type { PositionLines } from '../../engine/stockfish/lines';
import { abuSalehSays } from '../abuSaleh';
import type { CoachId } from '../coaches';
import { classifyGame } from '../classify';
import { countText, gameCountText } from '../countText';
import { factsOf } from '../facts';
import type { MistakeReason } from '../findings';
import type { ReasonKind } from '../explain';
import { strongestReply } from '../material';
import { describeMove, uciSquares, type AnalyzedMove } from '../moves';
import { moveBenefits } from '../talk/benefit';
import { say, type Say, type TalkGame } from '../talk/game';
import { bestTalk, findingAt, threatOfReply } from '../talk/moveTalk';
import { showSteps, type ShowStep } from '../talk/showMe';
import { benefitPhrase, rotate, strongestText, VOICES } from '../talk/words';
import { isLoss } from '../yourMove';

/** الموقف ونقلة فيه وتحليلها: ما لعبته في المباراة، أو جوابك الآن. */
export interface DrillMove {
  /** نقلات المباراة قبل الموقف */
  moves: readonly string[];
  uci: string;
  /** تحليل الموقف الذي قبله، والموقف، وما بعد uci */
  previous: PositionLines | undefined;
  before: PositionLines;
  after: PositionLines;
  coachId: CoachId;
}

const COLOR = { w: 'بالأبيض', b: 'بالأسود' } as const;
export const askDrill = (turn: 'w' | 'b'): string => `دورك ${COLOR[turn]}. وش تلعب؟`;
export const THINKING = 'لحظة، أشوفها.';
/** المحرك لم يجب: لا صح ولا غلط. */
export const NO_VERDICT = 'ما قدرت أحسبها الحين. جرّبها مرة ثانية.';

/**
 * النقلة كأنها آخر نقلة في مباراة من نقلتين، فيقول عنها المدرب ما يقوله في المراجعة من القوالب نفسها.
 * معها التي قبلها إذا كان تحليلها محفوظًا: «رديت وأخذت» يحتاجها.
 */
function talkOf({ moves, uci, previous, before, after, coachId }: DrillMove): { game: TalkGame; ply: number } {
  const start = previous?.length && moves.length > 0 ? moves.length - 1 : moves.length;
  const lines = start < moves.length ? [previous as PositionLines, before, after] : [before, after];
  const played: AnalyzedMove[] = classifyGame([...moves.slice(start), uci], lines, fenAfter(moves.slice(0, start)));
  const last = played[played.length - 1] as AnalyzedMove;
  const review = {
    moves: played,
    mine: [],
    moments: [],
    window: null,
    lesson: null,
    summary: {} as TalkGame['review']['summary'],
  };
  return { game: { review, lines, passes: {}, player: last.side, coachId }, ply: played.length - 1 };
}

const fenAfter = (moves: readonly string[]): string => new Game(moves).position.fen;

/** صح: وفائدتها المثبتة. */
export function rightSay(move: DrillMove, variant: number): Say {
  const { moves, uci, before, coachId } = move;
  const voice = VOICES[coachId];
  const scene = new Scene(fenAfter(moves));
  const last = moves[moves.length - 1];
  const takenOn = last ? (new Scene(fenAfter(moves.slice(0, -1))).captured(last)?.square ?? null) : null;
  const line = before.find(({ pv }) => pv[0] === uci) ?? null;
  const [benefit] = moveBenefits(scene, uci, line, takenOn);
  const [, to] = uciSquares(uci);
  const mover = scene.after(uci)?.at(to);
  const isBest = uci === before[0]?.pv[0] || scene.after(uci)?.isCheckmate;
  const why = benefit && mover ? ` ${benefitPhrase(benefit, mover)}.` : '';
  return say(rotate(isBest ? voice.solved : voice.close, variant) + why, [to]);
}

export interface Punishment extends Say {
  /** أقوى رد، لسهمه. null: انتهت المباراة بنقلتك */
  reply: string | null;
}

/** غلط: وش يصير بعدها. لا يذكر الأفضل ولا نوع الفرصة التي فاتت. */
export function punishment(move: DrillMove, variant: number): Punishment {
  const { game, ply } = talkOf(move);
  const reply = move.after[0]?.pv[0] ?? null;
  const finding = findingAt(game, ply);
  if (finding && finding.kind !== 'reply' && isLoss(finding)) {
    return { ...say(abuSalehSays(finding as MistakeReason, variant), finding.focus), reply };
  }
  if (finding?.kind === 'stalemated') return { ...say(abuSalehSays(finding, variant), finding.focus), reply };
  const { fenBefore } = game.review.moves[ply] as AnalyzedMove;
  const facts = factsOf({ fenBefore, uci: move.uci, before: move.before, after: move.after });
  const strongest = facts && strongestReply(facts);
  if (!strongest) return { ...say('فيه أقوى منها بكثير.'), reply };
  return { ...say(`فيه أقوى منها. أقوى رد عندي: ${strongestText(strongest, threatOfReply(game, ply))}.`), reply };
}

/** الجواب بعد غلطتين. played ما لُعب في المباراة، ومنه «ورّني وش يصير» للأفضل. */
export function answerSay(played: DrillMove): { say: Say; steps: ShowStep[] } {
  const { game, ply } = talkOf(played);
  const [text] = bestTalk(game, ply, 0);
  return { say: text ?? say(''), steps: showSteps(game, ply, 'best') };
}

const CAPTURES = 'فيه كش أو أكل؟';
const THREAT = 'وش يهدد خصمك؟';

/**
 * أول تلميح: سؤال حسب السبب. ما فاتك فرصة تبدأ بكش أو أكل، وما خسّرك يبدأ بتهديده. وإذا كان الأفضل نفسه
 * ليس كشًا ولا أكلًا فلا نسأل عنهما، حتى لا يدوّر على شيء غير موجود.
 */
export function hintQuestion(fen: string, best: string, kind: ReasonKind | null): string {
  const scene = new Scene(fen);
  const isForcing = scene.captured(best) !== null || scene.after(best)?.isCheck === true;
  const wasThreatened = kind === 'ignored-mate' || kind === 'ignored-threat';
  return isForcing && !wasThreatened ? CAPTURES : THREAT;
}
export const HINT_PIECE = 'حرّك القطعة المظللة.';

/** «لعبت وقتها: الوزير إلى e2.» */
export const playedThen = (san: string): string => `لعبت وقتها: ${describeMove(san)}.`;

const drillCount = (count: number) =>
  countText(count, { one: 'تمرين واحد', two: 'تمرينين', few: 'تمارين', many: 'تمرين' });

/** نهاية الجلسة: بعددها. */
export function sessionSummary(clean: number, total: number): string {
  if (clean === total) return total === 1 ? 'صح من أول مرة. زين عليك.' : `كلها صح من أول مرة: ${drillCount(total)}. زين عليك.`;
  const again = total - clean;
  const back = again === 1 ? 'واحد يرجع لك بكرة' : again === 2 ? 'اثنين يرجعون لك بكرة' : `${again} يرجعون لك بكرة`;
  return clean === 0 ? `خلصت ${drillCount(total)}، وترجع لك بكرة.` : `صح من أول مرة: ${clean} من ${total}. و${back}.`;
}

/** «5 تمارين جاهزة»، لزر الرئيسية. */
export const readyText = (count: number): string =>
  countText(count, { one: 'تمرين جاهز', two: 'تمرينين جاهزين', few: 'تمارين جاهزة', many: 'تمرين جاهز' });

/** «عندك 3 مباريات ما تحللت». */
export const waitingText = (count: number): string => `عندك ${gameCountText(count)} ما تحللت`;
export const analyzingText = (at: number, total: number): string => `أحلل مبارياتك: ${at} من ${total}`;
export const ANALYSIS_STOPPED = 'ما قدرت أكمّل التحليل. جرّب مرة ثانية';

/** «صار عندك 3 تمارين جديدة من هذي المباراة». null: لا جديد. */
export function newDrillsText(count: number): string | null {
  if (count === 0) return null;
  const text = countText(count, { one: 'تمرين جديد', two: 'تمرينين جديدين', few: 'تمارين جديدة', many: 'تمرين جديد' });
  return `صار عندك ${text} من هذي المباراة`;
}

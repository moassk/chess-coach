import { Game } from '../../engine/game';
import { Scene } from '../../engine/scene';
import type { PositionLines } from '../../engine/stockfish/lines';
import { abuSalehSays } from '../abuSaleh';
import type { CoachId } from '../coaches';
import { classifyGame } from '../classify';
import { countText, gameCountText } from '../countText';
import { factsOf } from '../facts';
import { savedAfter } from './judge';
import type { MistakeReason } from '../findings';
import type { ReasonKind } from '../explain';
import { strongestReply } from '../material';
import { describeApart, describeMove, uciSquares, type AnalyzedMove } from '../moves';
import { say, type Say, type TalkGame } from '../talk/game';
import { bestTalk, findingAt, rescueAt, threatOfReply, topBenefit } from '../talk/moveTalk';
import { rescuePlayed, rescueReason } from '../talk/rescue';
import { showSteps, type ShowStep } from '../talk/showMe';
import { benefitPhrase, rotate, strongestText, VOICES } from '../talk/words';
import { threatenedPieces } from '../threats';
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
  /** «لو مرّرت دورك» في الموقف: يثبت أن قطعة كانت ستضيع. null: لم يُحسب، أو لا قطعة مهددة */
  pass: PositionLines | null;
  coachId: CoachId;
  /** لا يبدأ من أول المباراة: لغز */
  startFen?: string;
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
function talkOf({ moves, uci, previous, before, after, pass, coachId, startFen }: DrillMove): { game: TalkGame; ply: number } {
  // جواب محفوظ ولم يجب المحرك: ما بعده من خطه نفسه
  const then = after.length > 0 ? after : (savedAfter(uci, before) ?? []);
  const start = previous?.length && moves.length > 0 ? moves.length - 1 : moves.length;
  const lines = start < moves.length ? [previous as PositionLines, before, then] : [before, then];
  const played: AnalyzedMove[] = classifyGame([...moves.slice(start), uci], lines, fenAfter(moves.slice(0, start), startFen));
  const last = played[played.length - 1] as AnalyzedMove;
  const review = {
    moves: played,
    mine: [],
    moments: [],
    window: null,
    lesson: null,
    summary: {} as TalkGame['review']['summary'],
  };
  const passes = pass ? { [played.length - 1]: pass } : {};
  return { game: { review, lines, passes, player: last.side, coachId }, ply: played.length - 1 };
}

const fenAfter = (moves: readonly string[], startFen?: string): string => new Game(moves, startFen).position.fen;

/** الموقف الذي نحتاج تحليله «لو مرّرت دورك»: القطعة التي يحرّكها الأفضل مهددة على الرقعة. null: لا نحتاجه. */
export function passNeeded(fen: string, best: string): string | null {
  const scene = new Scene(fen);
  const isThreatened = threatenedPieces(scene).some(({ piece }) => piece.square === best.slice(0, 2));
  return isThreatened ? (scene.pass()?.fen ?? null) : null;
}

/** أقل فرق بين جوابك والأقوى يستحق أن يُذكر. */
const WORTH_SAYING = 2;

/** الأقوى من جوابك الصحيح. null: هو الأقوى، أو الفرق أقل من 2% وما فاتك كش مات. */
function strongerThan(move: DrillMove): string | null {
  const [best] = move.before;
  const uci = best?.pv[0];
  if (!best || !uci || uci === move.uci) return null;
  const { game, ply } = talkOf(move);
  const { san, bestSan, chanceBefore, chanceAfter } = game.review.moves[ply] as AnalyzedMove;
  if (san.endsWith('#')) return null;
  const top = topBenefit(game, ply, uci);
  // كش مات مثبت كله على الرقعة، وجوابك يضيّعه أو يطوّله
  const left = game.lines[ply + 1]?.[0]?.score;
  const mine = left && 'mate' in left && left.mate < 0 ? 1 - left.mate : Infinity;
  const missedMate = top?.benefit.kind === 'mate' && mine > top.benefit.moves;
  if (chanceBefore - chanceAfter < WORTH_SAYING && !missedMate) return null;
  const rescue = rescueAt(game, ply, uci);
  const why = rescue ? rescueReason(rescue) : top ? benefitPhrase(top.benefit, top.mover) : null;
  return `والأقوى ${describeApart(bestSan, uci, san)}${why ? `: ${why}` : ''}.`;
}

/** صح: وفائدتها المثبتة. وإذا كان فيه أقوى منها بفرق، يُذكر بسببه وله خطواته. */
export function rightSay(move: DrillMove, variant: number): { say: Say; stronger: boolean } {
  const { uci, before, coachId } = move;
  const voice = VOICES[coachId];
  const [, to] = uciSquares(uci);
  const stronger = strongerThan(move);
  if (stronger) return { say: say(`${voice.fine} ${stronger}`, [to]), stronger: true };
  const { game, ply } = talkOf(move);
  const { san } = game.review.moves[ply] as AnalyzedMove;
  const isBest = uci === before[0]?.pv[0] || san.endsWith('#');
  const rescue = rescueAt(game, ply, uci);
  const top = topBenefit(game, ply, uci);
  const why = rescue ? ` ${rescuePlayed(rescue)}` : top ? ` ${benefitPhrase(top.benefit, top.mover)}.` : '';
  return { say: say(rotate(isBest ? voice.solved : voice.close, variant) + why, [to]), stronger: false };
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

const CHECKS = 'وش الكشات اللي عندك؟';
const CAPTURES = 'فيه كش أو أكل؟';
const THREAT = 'وش يهدد خصمك؟';

/**
 * أول تلميح: سؤال. الأفضل كش: يسأل عن الكشات. وأكل بلا كش: عن الأكل، حتى لا يدوّر على كش غير موجود.
 * وغيرهما، أو كان سبب الغلط تهديدًا تركه: عن تهديد خصمه.
 */
export function hintQuestion(fen: string, best: string, kind: ReasonKind | null): string {
  if (kind === 'ignored-mate' || kind === 'ignored-threat') return THREAT;
  const scene = new Scene(fen);
  if (scene.after(best)?.isCheck) return CHECKS;
  return scene.captured(best) !== null ? CAPTURES : THREAT;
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

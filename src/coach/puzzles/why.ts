import { sanOf } from '../../engine/replay';
import { Scene, valueOf, type ScenePiece } from '../../engine/scene';
import type { EngineLine } from '../../engine/stockfish/lines';
import { PIECE, REAL_GAIN, type Facts } from '../facts';
import type { MistakeReason } from '../findings';
import { describeMove } from '../moves';
import { mine, mineName } from '../pieceText';
import { allowedBlow } from '../tactics';
import { moveBenefits, type MoveBenefit } from '../talk/benefit';
import { benefitPhrase, NO_REASON, ownMistake } from '../talk/words';
import type { Puzzle } from './puzzle';

/** الحل خطًا كخط المحرك، من نقلة رقم ply. الدرجة لا تُعرض: يكفي أنها فوز أو كش مات. */
export function solutionLine({ fen, moves }: Pick<Puzzle, 'fen' | 'moves'>, ply = 0): EngineLine {
  let scene: Scene | null = new Scene(fen);
  for (const uci of moves) scene = scene?.after(uci) ?? null;
  const left = moves.slice(ply);
  return { score: scene?.isCheckmate ? { mate: Math.ceil(left.length / 2) } : { cp: 500 }, pv: left };
}

/** قالب «سمحت بضربة» في المراجعة هو نفسه سبب نجاح الحل: خصمك سمح به. */
function blowOf(start: Scene, line: EngineLine): MistakeReason | null {
  const color = start.turn;
  let end: Scene | null = start;
  for (const uci of line.pv) end = end?.after(uci) ?? null;
  if (!end) return null;
  // الحل يقف على أكل، فيُحسب ما قد يرجع لخصمك على المربع نفسه
  const last = line.pv[line.pv.length - 1] ?? '';
  const gain = end.balance(color) - start.balance(color) - end.exchange(last.slice(2, 4));
  if (gain < REAL_GAIN) return null;
  // كأن خصمك لعب نقلة أوصلت إلى هذا الموقف، والحل هو الرد عليها. allowedBlow يقرأ هذه وحدها
  const facts = { before: start, after: start, reply: line, replies: [line], bestGain: 0, playedGain: -gain };
  return allowedBlow(facts as unknown as Facts);
}

/** «غلطت: سمحت لك بشوكة: …» يصير «شوكة: …»: الكلام هنا عن نقلتك. والقطعة التي تحمي اثنتين: بلا مربعيهما، حتى تكفي سطرين. */
const blowText = (blow: MistakeReason): string | null =>
  ownMistake(blow)?.replace(/^غلطت: (سمحت لك ب)?/, '').replace(/ على \S\S و(\S+) على \S\S مع بعض/, ' و$1 سوا') ?? null;

/** ضربة تأتي بعد النقلة الأولى: الشوكة باسميها فقط، وغيرها يقوله ما أُكل. التفصيل في «ورّني وش يصير». */
const laterFork = (blow: MistakeReason | null): string | null =>
  blow?.kind === 'allowed-fork' ? `وبعدها شوكة على ${mineName(blow.targets[0])} و${mineName(blow.targets[1])}.` : null;

/** فائدة تكفي وحدها سببًا. «كش» و«يدخل اللعب» لا تقول لماذا نجح الحل. */
function isEnough(benefit: MoveBenefit): boolean {
  switch (benefit.kind) {
    case 'takes':
      return (benefit.how === 'free' || benefit.how === 'wins') && valueOf(benefit.target) >= PIECE;
    case 'mate':
    case 'promotes':
    case 'saves':
    case 'stops-mate':
    case 'threatens-mate':
    case 'threatens':
      return true;
    default:
      return false;
  }
}

interface Step {
  before: Scene;
  line: EngineLine;
  mover: ScenePiece;
  benefits: MoveBenefit[];
}

/** نقلاتك في الحل، بموقف كل واحدة وفوائدها. */
function stepsOf(puzzle: Puzzle): Step[] {
  const steps: Step[] = [];
  let before = new Scene(puzzle.fen);
  let takenOn: string | null = null;
  for (const [ply, uci] of puzzle.moves.entries()) {
    const after = before.after(uci);
    if (!after) throw new Error(`حل غير قانوني: ${puzzle.id}`);
    const mover = after.at(uci.slice(2, 4)) as ScenePiece;
    const line = solutionLine(puzzle, ply);
    if (ply % 2 === 0) steps.push({ before, line, mover, benefits: moveBenefits(before, uci, line, takenOn) });
    takenOn = before.captured(uci)?.square ?? null;
    before = after;
  }
  return steps;
}

/** سبب نجاح الحل. named: لا تحتاج اسم النقلة قبلها. */
interface Why {
  text: string;
  named: boolean;
}

const moveName = ({ before, line }: Step): string => describeMove(sanOf(before.fen, line.pv[0] ?? ''));

/**
 * بالترتيب: كش المات، ثم إيقاف التهديد في ألغازه، ثم الشوكة والربط وأخواتهما، ثم فائدة النقلة، ثم ما أُكل بعدها.
 * كل ما فيها مثبت على الرقعة. بلا سبب مثبت: لا تدّعي سببًا.
 */
function findWhy(puzzle: Puzzle, steps: readonly Step[]): Why {
  const [first, ...later] = steps;
  if (!first) throw new Error(`لغز بلا حل: ${puzzle.id}`);
  const plain = (benefit: MoveBenefit): Why => ({ text: `${benefitPhrase(benefit, first.mover)}.`, named: false });
  const mate = first.benefits.find(({ kind }) => kind === 'mate');
  if (mate) return plain(mate);
  const saved = first.benefits.find(({ kind }) => kind === 'stops-mate' || kind === 'saves');
  const own = first.benefits.find(isEnough);
  if (puzzle.theme === 'defence' && saved) return plain(saved);
  if (puzzle.theme === 'hanging' && own) return plain(own);
  const blow = blowOf(first.before, first.line);
  const now = blow && blowText(blow);
  if (now) return { text: now, named: true };
  for (const step of later) {
    const fork = laterFork(blowOf(step.before, step.line));
    if (fork) return { text: fork, named: false };
  }
  if (own) return plain(own);
  for (const isWanted of [isEnough, ({ kind }: MoveBenefit) => kind === 'takes']) {
    for (const step of later) {
      const wins = step.benefits.find((benefit) => benefit.kind === 'takes' && isWanted(benefit));
      if (wins?.kind === 'takes') {
        return { text: `وبعدها تاخذ ${mine(wins.target)}${wins.how === 'free' ? ' بلا مقابل' : ''}.`, named: false };
      }
    }
  }
  const [weaker] = first.benefits;
  return weaker ? plain(weaker) : { text: NO_REASON.best[0] ?? '', named: true };
}

/** «الحصان إلى d5: يهدد وزيري على b6.» والجملة التي تبدأ بـ«وبعدها» تأتي بعد نقطة. */
const withMove = (move: string, { text }: Why): string => (text.startsWith('وبعدها') ? `${move}. ${text}` : `${move}: ${text}`);

/** لماذا نجح الحل، جملة ثابتة لكل لغز من قوالب المدرب. الحل الطويل يذكر النقلة التي بدأ بها. */
export function whyWorks(puzzle: Puzzle): string {
  const steps = stepsOf(puzzle);
  const why = findWhy(puzzle, steps);
  const isPlain = why.named || puzzle.moves.length === 1 || /^كش مات/.test(why.text);
  return isPlain ? why.text : withMove(moveName(steps[0] as Step), why);
}

/** الجواب بعد غلطتين، من نقلة رقم ply: النقلة وسببها. */
export function answerText(puzzle: Puzzle, ply: number): string {
  let scene: Scene | null = new Scene(puzzle.fen);
  for (const uci of puzzle.moves.slice(0, ply)) scene = scene?.after(uci) ?? null;
  if (!scene) throw new Error(`حل غير قانوني: ${puzzle.id}`);
  const rest: Puzzle = { ...puzzle, fen: scene.fen, moves: puzzle.moves.slice(ply) };
  const steps = stepsOf(rest);
  const why = findWhy(rest, steps);
  const move = moveName(steps[0] as Step);
  if (why.text === NO_REASON.best[0]) return `الأفضل كان ${move}.`;
  return why.named ? why.text : `الأفضل كان ${withMove(move, why)}`;
}

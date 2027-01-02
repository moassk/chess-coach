import { Game } from '../../engine/game';
import type { PositionLines } from '../../engine/stockfish/lines';
import { Scene } from '../../engine/scene';
import type { DrillMove } from '../drills/words';
import type { CoachId } from '../coaches';
import { showSteps, type ShowStep } from '../talk/showMe';
import type { TalkGame } from '../talk/game';
import { classifyGame } from '../classify';
import { solverOf, type Puzzle } from './puzzle';
import { solutionLine } from './why';

/** موقف بلا تحليل: المحرك لم يجب. بلا خط، فلا يثبت منه أي سبب ولا رد. */
const UNKNOWN: PositionLines = [{ score: { cp: 0 }, pv: [] }];

/**
 * نقلتك صح: نقلة الحل نفسها، أو أي كش مات. solved: انتهى اللغز بها.
 * played ما لُعب من الحل قبلها، نقلاتك وردوده.
 */
export function checkMove(puzzle: Puzzle, played: readonly string[], uci: string): { right: boolean; solved: boolean } {
  const next = new Scene(new Game(played, puzzle.fen).position.fen).after(uci);
  if (next?.isCheckmate) return { right: true, solved: true };
  const right = puzzle.moves[played.length] === uci;
  return { right, solved: right && played.length + 1 >= puzzle.moves.length };
}

/** نقلة غلط، كما تقرأها جمل التمارين. now تحليل الموقف، ويُقبل إذا وافق الحل. */
export function wrongMove(
  puzzle: Puzzle,
  played: readonly string[],
  uci: string,
  now: PositionLines | null,
  after: PositionLines | null,
  coachId: CoachId,
): DrillMove {
  const isOver = new Game([...played, uci], puzzle.fen).position.outcome !== null;
  const agrees = now?.[0]?.pv[0] === puzzle.moves[played.length];
  return {
    moves: played,
    uci,
    previous: undefined,
    before: agrees && now ? now : [solutionLine(puzzle, played.length)],
    after: after?.length ? after : isOver ? [] : UNKNOWN,
    pass: null,
    coachId,
    startFen: puzzle.fen,
  };
}

/**
 * «ورّني وش يصير»: الحل كله من نقلة رقم ply. نقلة نقلة، لأن خطوات المراجعة تقف عند أربع أو قبلها،
 * والحل قد يكون خمسًا وآخره هو كش المات.
 */
export function solutionSteps(puzzle: Puzzle, ply: number, coachId: CoachId): ShowStep[] {
  const steps: ShowStep[] = [];
  let { fen } = new Game(puzzle.moves.slice(0, ply), puzzle.fen).position;
  for (const uci of puzzle.moves.slice(ply)) {
    const lines: PositionLines[] = [[{ score: { cp: 0 }, pv: [uci] }], UNKNOWN];
    const review = { moves: classifyGame([uci], lines, fen) } as unknown as TalkGame['review'];
    const [step] = showSteps({ review, lines, passes: {}, player: solverOf(puzzle), coachId }, 0, 'best');
    if (!step) break;
    steps.push(step);
    fen = step.fen;
  }
  return steps;
}

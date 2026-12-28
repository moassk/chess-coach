import type { CoachId } from '../coach/coaches';
import type { GameReview, ReviewedMove } from '../coach/gameReview';
import type { AnalyzedMove } from '../coach/moves';
import { closestMove } from '../coach/review';
import { summarizeSide } from '../coach/summary';
import { START_FEN } from '../engine/fen';
import source from '../../design/sample-game.json' with { type: 'json' };

export interface KeyMoment {
  move: number;
  text?: string;
  focus?: string[];
}

/** المباراة التجريبية المحللة. اللاعب أبيض. */
const keyMoments = source.keyMoments as KeyMoment[];

export const sampleGame = {
  opponent: 'abu-saleh' as CoachId,
  mode: 'free' as const,
  headline: 'فزت بكش مات',
  moves: source.moves as AnalyzedMove[],
  keyMoments,
};

/** الموقف قبل كل نقلة هو الموقف بعد التي قبلها. الملف يحفظ القطع فقط، فالباقي تقديري ولا يؤثر على الرسم. */
const mine = sampleGame.moves.flatMap((move, ply): ReviewedMove[] => {
  if (move.side !== 'w') return [];
  const board = sampleGame.moves[ply - 1]?.fenAfter ?? START_FEN;
  const moment = keyMoments.find((candidate) => candidate.move === move.n);
  return [
    {
      ...move,
      fenBefore: `${board} w - - 0 ${move.n}`,
      explanation: moment?.text
        ? { kind: 'missed-attack', text: moment.text, focus: moment.focus ?? [] }
        : null,
      alsoGood: null,
    },
  ];
});

/** تحليل المثال كما في الصور المرجعية: تصنيفه ودرسه مكتوبان في الملف، لا محسوبان عندنا. */
export const sampleReview: GameReview = {
  moves: sampleGame.moves,
  mine,
  moments: keyMoments.map(({ move }) => closestMove(mine, move)),
  summary: { w: summarizeSide(sampleGame.moves, 'w'), b: summarizeSide(sampleGame.moves, 'b') },
  lesson: source.lesson,
};

import type { CoachId } from '../coach/coaches';
import type { AnalyzedMove } from '../coach/moves';
import source from '../../design/sample-game.json' with { type: 'json' };

export interface KeyMoment {
  move: number;
  text?: string;
  focus?: string[];
}

/** المباراة التجريبية المحللة. اللاعب أبيض. */
export const sampleGame = {
  opponent: 'abu-saleh' as CoachId,
  mode: 'free' as const,
  headline: 'فزت بكش مات',
  result: source.result,
  lesson: source.lesson,
  moves: source.moves as AnalyzedMove[],
  keyMoments: source.keyMoments as KeyMoment[],
};

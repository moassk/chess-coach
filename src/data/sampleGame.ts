import type { AnalyzedMove } from '../coach/moves';
import source from '../../design/sample-game.json';

export interface KeyMoment {
  move: number;
  text?: string;
  focus?: string[];
}

/** المباراة التجريبية المحللة. اللاعب أبيض، والخصم أبو صالح. */
export const sampleGame = {
  result: source.result,
  lesson: source.lesson,
  moves: source.moves as AnalyzedMove[],
  keyMoments: source.keyMoments as KeyMoment[],
};

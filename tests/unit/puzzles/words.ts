import { expect } from 'vitest';
import { solverOf, type Puzzle } from '../../../src/coach/puzzles/puzzle';
import { answerText, whyWorks } from '../../../src/coach/puzzles/why';
import { Game } from '../../../src/engine/game';
import { Scene } from '../../../src/engine/scene';

const NAMES: Record<string, string> = { ملك: 'k', وزير: 'q', قلعت: 'r', فيل: 'b', حصان: 'n', بيدق: 'p' };
const PIECES = /(ملك|وزير|قلعت|فيل|حصان|بيدق)(ي|ك) على ([a-h][1-8])/g;

/** سبب كل لغز وجوابه: كل «وزيري على d8» فيهما كان هناك فعلًا في الحل، بلونه. plain: بلا سبب مثبت. */
export function checkWords(puzzles: readonly Puzzle[]): { plain: number } {
  let plain = 0;
  for (const puzzle of puzzles) {
    const [why, answer] = [whyWorks(puzzle), answerText(puzzle, 0)];
    for (const text of [why, answer]) expect(text, puzzle.id).not.toMatch(/undefined|null|NaN|غلطت/);
    if (/أقوى نقلة|: كش على/.test(why)) plain += 1;
    const scenes = [0, ...puzzle.moves.map((_, i) => i + 1)].map(
      (count) => new Scene(new Game(puzzle.moves.slice(0, count), puzzle.fen).position.fen),
    );
    const [me, him] = solverOf(puzzle) === 'w' ? ['w', 'b'] : ['b', 'w'];
    for (const [, stem = '', whose, square = ''] of `${why} ${answer}`.matchAll(PIECES)) {
      const isThere = scenes.some((scene) => {
        const piece = scene.at(square);
        return piece?.kind === NAMES[stem] && piece?.color === (whose === 'ك' ? me : him);
      });
      expect(isThere, `${puzzle.id}: ${why} | ${answer}`).toBe(true);
    }
  }
  return { plain };
}

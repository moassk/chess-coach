import type { GameRecord } from '../../data/records';
import type { MistakesOfGame } from '../drills/collect';

/** فرصتك قبل النقلة وبعدها: كنت فائزًا، ثم لم تعد. */
export const WAS_WINNING = 85;
export const NOT_WINNING = 70;

/** موقف كنت فيه فائزًا في مباراة لم تفز بها، قبل النقلة التي ضيّعته. */
export interface WonPosition {
  gameId: string;
  /** رقم النقلة في المباراة من صفر */
  ply: number;
  loss: number;
}

/** من كل مباراة موقف واحد: أكبر نقلة أضاعت الفوز. الأحدث أولًا. */
export function collectWins(
  games: readonly Pick<GameRecord, 'id' | 'outcome' | 'playerColor'>[],
  analyzed: readonly MistakesOfGame[],
): WonPosition[] {
  const mistakesOf = new Map(analyzed.map((game) => [game.id, game]));
  const found = games.flatMap(({ id, outcome, playerColor }) => {
    const game = mistakesOf.get(id);
    if (!game || !outcome || outcome.winner === playerColor) return [];
    const [biggest] = game.mistakes
      .filter(({ chanceBefore, chanceAfter }) => chanceBefore >= WAS_WINNING && chanceAfter < NOT_WINNING)
      .sort((a, b) => b.chanceBefore - b.chanceAfter - (a.chanceBefore - a.chanceAfter) || a.ply - b.ply);
    if (!biggest) return [];
    const { ply, chanceBefore, chanceAfter } = biggest;
    return [{ position: { gameId: id, ply, loss: chanceBefore - chanceAfter }, startedAt: game.startedAt }];
  });
  return found.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map(({ position }) => position);
}

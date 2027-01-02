import { isCounted, type GameRecord } from '../data/records';
import { useSavedData } from './data';
import { navigate, useQuery } from './router';

export interface FinishedGame {
  game: GameRecord | null;
  /** «خروج»: إلى «مبارياتي» إذا فُتحت منها، وإلا للرئيسية */
  exit: () => void;
  /** مسار شاشة ثانية للمباراة نفسها */
  pathTo: (path: string) => string;
}

/** رابط شاشة لمباراة معيّنة. */
export const gamePath = (path: string, id: string): string => `${path}?game=${id}`;

/** المباراة التي في الرابط، وبدونها أو إذا حُذفت أو كانت ملغاة: آخر مباراة منتهية. */
export function useFinishedGame(): FinishedGame {
  const { games, lastFinished } = useSavedData();
  const id = useQuery().get('game');
  const chosen = games.find((game) => game.id === id && isCounted(game));
  return {
    game: chosen ?? lastFinished,
    exit: () => navigate(chosen ? '/games' : '/'),
    pathTo: (path) => (chosen ? gamePath(path, chosen.id) : path),
  };
}

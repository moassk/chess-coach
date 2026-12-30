import type { ReasonKind } from '../explain';
import type { Side } from '../moves';
import type { GameMistake } from './mistakes';

/** من أين جاء التمرين: نقلة في مباراة لك. */
export interface DrillSource {
  gameId: string;
  ply: number;
}

/** موقف من مبارياتك غلطت فيه. واحد مهما تكرر. */
export interface Drill {
  /** positionKey، وبه يُحفظ متى يرجع */
  key: string;
  /** سبب أكبر غلطة فيه. null: لم يثبت */
  kind: ReasonKind | null;
  /** أكبر خسارة */
  loss: number;
  /** الأحدث أولًا */
  sources: readonly DrillSource[];
}

export interface MistakesOfGame {
  id: string;
  startedAt: string;
  playerColor: Side;
  mistakes: readonly GameMistake[];
}

/** كل التمارين من المباريات المحللة، الأكبر خسارة أولًا. */
export function collectDrills(games: readonly MistakesOfGame[]): Drill[] {
  const drills = new Map<string, Drill>();
  const newest = [...games].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const { id, mistakes } of newest) {
    for (const { key, kind, loss, ply, fit } of mistakes) {
      if (fit !== 'ok') continue;
      const known = drills.get(key);
      const source = { gameId: id, ply };
      const isBigger = !known || loss > known.loss;
      drills.set(key, {
        key,
        kind: isBigger ? kind : known.kind,
        loss: isBigger ? loss : known.loss,
        sources: [...(known?.sources ?? []), source],
      });
    }
  }
  return [...drills.values()].sort((a, b) => b.loss - a.loss || a.key.localeCompare(b.key));
}

/** تمارين هذه المباراة التي ليست من مباراة ثانية. */
export const newDrillsOf = (drills: readonly Drill[], gameId: string): number =>
  drills.filter(({ sources }) => sources.every((source) => source.gameId === gameId)).length;

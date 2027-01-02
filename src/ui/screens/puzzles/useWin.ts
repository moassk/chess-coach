import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { dayOf } from '../../../coach/drills/schedule';
import { collectWins, type WonPosition } from '../../../coach/wins/collect';
import { readyWins, winKey, winRecord } from '../../../coach/wins/schedule';
import type { GameRecord } from '../../../data/records';
import { useAnalyses } from '../../analyses';
import { useLocalData, useSavedData } from '../../data';
import { useDrillShelf } from '../../drills';
import { useOpponent } from '../../play/MatchProvider';
import { WinStore } from './winStore';

/** مواقف «كمّل الفوز» من مبارياتك المحللة، وما حان وقته منها. */
export function useWins() {
  const { games: analyzed, waiting, isReady, today } = useDrillShelf();
  const { games, practice } = useSavedData();
  const wins = useMemo(() => collectWins(games, analyzed), [games, analyzed]);
  const ready = useMemo(() => readyWins(wins, practice, today), [wins, practice, today]);
  return { wins, ready, waiting, isReady, today };
}

/** موقف واحد يُلعب. الخصم هو خصم المباريات نفسه، ويبقى بعد الخروج. */
export function useWin(position: WonPosition, game: GameRecord) {
  const data = useLocalData();
  const analyses = useAnalyses();
  const base = useRef(data.snapshot.practice.get(winKey(game.id)));
  const opponent = useOpponent();
  const [store, setStore] = useState<WinStore | null>(null);
  useEffect(() => {
    const opened = new WinStore({
      moves: game.moves.slice(0, position.ply),
      player: game.playerColor,
      coachId: game.coachId,
      strength: game.strength,
      playerPoints: data.snapshot.rating.points,
      opponent,
      // ليست مباراة محفوظة: مباراة فاضية باسمها، فيقبل المحرك مواقف خارجها
      probe: (fen, limit) => analyses.study({ id: 'win', moves: [] }, [[]], fen, limit),
      onResult: (result) =>
        data.savePractice([winRecord(game.id, base.current, result, new Date(), dayOf(new Date()))]),
    });
    setStore(opened);
    opened.start();
    return () => opened.close();
  }, []);
  return store;
}

export const useWinView = (store: WinStore) => useSyncExternalStore(store.subscribe, () => store.view);

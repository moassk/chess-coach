import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { reviewGame, type RealReview } from '../coach/gameReview';
import type { Analyses, AnalysisState } from '../data/analyses';
import type { GameRecord } from '../data/records';

const AnalysesContext = createContext<Analyses | null>(null);

export function AnalysesProvider({
  analyses,
  children,
}: {
  analyses: Analyses;
  children: ReactNode;
}) {
  return <AnalysesContext value={analyses}>{children}</AnalysesContext>;
}

export function useAnalyses(): Analyses {
  const analyses = useContext(AnalysesContext);
  if (!analyses) throw new Error('useAnalyses خارج AnalysesProvider');
  return analyses;
}

export interface GameAnalysis {
  state: AnalysisState;
  /** null إلى أن يكتمل التحليل */
  review: RealReview | null;
  retry: () => void;
}

/** تحليل مباراة منتهية. يبدأه إذا لم يكن محفوظًا. */
export function useGameAnalysis(game: GameRecord): GameAnalysis {
  const analyses = useAnalyses();
  const state = useSyncExternalStore(analyses.subscribe, () => analyses.state(game.id));
  useEffect(() => void analyses.open(game), [analyses, game]);
  const review = useMemo(
    () =>
      state.status === 'ready'
        ? reviewGame(game.moves, state.lines, game.playerColor, game.strength)
        : null,
    // جواب جديد في المراجعة يغيّر السجل، ولا يغيّر التحليل
    [state, game.id],
  );
  return { state, review, retry: () => analyses.retry(game) };
}

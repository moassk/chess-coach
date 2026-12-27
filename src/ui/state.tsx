import { createContext, useContext, useState, type ReactNode } from 'react';
import type { CoachId } from '../coach/coaches';
import { autoStrength } from '../coach/strength';
import { player } from '../data/player';

export interface Settings {
  coachStops: number;
  confirmMove: boolean;
  coordinates: boolean;
}

interface AppState {
  coachId: CoachId;
  chooseCoach: (id: CoachId) => void;
  strengthOf: (id: CoachId) => { value: number; auto: boolean };
  setStrength: (id: CoachId, value: number) => void;
  settings: Settings;
  changeSettings: (change: Partial<Settings>) => void;
  /** كل الاختيارات ترجع لبدايتها */
  resetChoices: () => void;
}

const AppStateContext = createContext<AppState | null>(null);

const DEFAULT_COACH: CoachId = 'abu-saleh';
const DEFAULT_SETTINGS: Settings = { coachStops: 4, confirmMove: true, coordinates: true };

/** اختيارات اللاعب في الذاكرة فقط. الحفظ على الجهاز في الخطوة 2. */
export function AppStateProvider({ children }: { children: ReactNode }) {
  const [coachId, chooseCoach] = useState(DEFAULT_COACH);
  const [manual, setManual] = useState<Partial<Record<CoachId, number>>>({});
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const auto = autoStrength(player.points);

  const state: AppState = {
    coachId,
    chooseCoach,
    strengthOf: (id) => ({ value: manual[id] ?? auto, auto: manual[id] === undefined }),
    // الرجوع لرقم «تلقائي» يرجّع الوضع التلقائي
    setStrength: (id, value) =>
      setManual((old) => ({ ...old, [id]: value === auto ? undefined : value })),
    settings,
    changeSettings: (change) => setSettings((old) => ({ ...old, ...change })),
    resetChoices: () => {
      chooseCoach(DEFAULT_COACH);
      setManual({});
      setSettings(DEFAULT_SETTINGS);
    },
  };
  return <AppStateContext value={state}>{children}</AppStateContext>;
}

export function useAppState(): AppState {
  const state = useContext(AppStateContext);
  if (!state) throw new Error('useAppState خارج AppStateProvider');
  return state;
}

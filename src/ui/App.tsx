import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import type { Analyses } from '../data/analyses';
import type { DataSnapshot, LocalData } from '../data/localData';
import { AnalysesProvider } from './analyses';
import { DataProvider, useSavedData } from './data';
import { MatchProvider } from './play/MatchProvider';
import { QuietMatch } from './play/QuietMatch';
import { replacePath, usePath } from './router';
import type { Route } from './routes';
import { CoachesScreen } from './screens/CoachesScreen';
import { DrillsProvider } from './drills';
import { DrillsScreen } from './screens/drills/DrillsScreen';
import { GamesScreen } from './screens/GamesScreen';
import { HomeScreen } from './screens/HomeScreen';
import { OpeningLearnScreen } from './screens/openings/OpeningLearnScreen';
import { OpeningsScreen } from './screens/openings/OpeningsScreen';
import { PlacementScreen } from './screens/placement/PlacementScreen';
import { PuzzlePlayScreen } from './screens/puzzles/PuzzlePlayScreen';
import { PuzzlesScreen } from './screens/puzzles/PuzzlesScreen';
import { WinPlayScreen } from './screens/puzzles/WinPlayScreen';
import { RatedScreen } from './screens/rated/RatedScreen';
import { ResultScreen } from './screens/ResultScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SpeedScreen } from './screens/SpeedScreen';
import { TrainScreen } from './screens/train/TrainScreen';
import { TrainingScreen } from './screens/TrainingScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';
// بعد الشاشات، لأنها تعدّل فراغاتها
import './styles/stages.css';

const SCREENS: Record<Route, ReactNode> = {
  '/': <HomeScreen />,
  '/welcome': <WelcomeScreen />,
  '/train': <TrainScreen />,
  '/play/free': <QuietMatch key="free" mode="free" />,
  '/rated': <RatedScreen />,
  '/play/rated': <QuietMatch key="rated" mode="rated" />,
  '/play/training': <TrainingScreen />,
  '/puzzles': <PuzzlesScreen />,
  '/puzzles/play': <PuzzlePlayScreen />,
  '/puzzles/win': <WinPlayScreen />,
  '/openings': <OpeningsScreen />,
  '/openings/learn': <OpeningLearnScreen />,
  '/test': <PlacementScreen />,
  '/result': <ResultScreen />,
  '/review': <ReviewScreen />,
  '/games': <GamesScreen />,
  '/drills': <DrillsScreen />,
  '/coaches': <CoachesScreen />,
  '/settings': <SettingsScreen />,
  '/speed': <SpeedScreen />,
};

const isRoute = (path: string): path is Route => path in SCREENS;

/** الشاشات التجريبية ومباراة المثال لا تدخل ملفات البناء. */
const DevRoutes = import.meta.env.DEV
  ? lazy(() => import('./DevRoutes').then((module) => ({ default: module.DevRoutes })))
  : null;

/** شاشة أول دخول تظهر مرة وحدة: لمن لم يتجاوزها وليس عنده أي مباراة. */
const isFirstVisit = ({ choices, games }: DataSnapshot) => !choices.welcomed && games.length === 0;

/** المسار المعروض فعلًا. أي شيء غير متاح الآن يرجع للرئيسية. */
function availablePath(path: string, saved: DataSnapshot): string {
  if (path === '/welcome' && !isFirstVisit(saved) && !import.meta.env.DEV) return '/';
  if ((path === '/result' || path === '/review') && !saved.lastFinished) return '/';
  if (!isRoute(path) && !DevRoutes) return '/';
  return path;
}

function CurrentScreen() {
  const saved = useSavedData();
  const requested = usePath();
  const path = availablePath(requested, saved);

  useEffect(() => {
    if (path !== requested) replacePath(path);
  }, [path, requested]);

  if (path === '/' && isFirstVisit(saved)) return SCREENS['/welcome'];
  if (isRoute(path)) return SCREENS[path];
  return <Suspense>{DevRoutes && <DevRoutes path={path} />}</Suspense>;
}

export function App({ data, analyses }: { data: LocalData; analyses: Analyses }) {
  return (
    <DataProvider data={data}>
      <AnalysesProvider analyses={analyses}>
        <MatchProvider>
          <DrillsProvider>
            <CurrentScreen />
          </DrillsProvider>
        </MatchProvider>
      </AnalysesProvider>
    </DataProvider>
  );
}

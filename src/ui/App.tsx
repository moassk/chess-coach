import { lazy, Suspense, type ReactNode } from 'react';
import type { LocalData } from '../data/localData';
import { DataProvider, useSavedData } from './data';
import { MatchProvider } from './play/MatchProvider';
import { usePath } from './router';
import type { Route } from './routes';
import { CoachesScreen } from './screens/CoachesScreen';
import { FreePlayScreen } from './screens/FreePlayScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlacementScreen } from './screens/PlacementScreen';
import { RatedScreen } from './screens/RatedScreen';
import { ResultScreen } from './screens/ResultScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TrainingScreen } from './screens/TrainingScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';
// بعد الشاشات، لأنها تعدّل فراغاتها
import './styles/stages.css';

/** لوحدها، عشان مواقف المقارنة ما تنزل مع كل الشاشات. */
const MaiaLabScreen = lazy(() =>
  import('./screens/MaiaLabScreen').then((module) => ({ default: module.MaiaLabScreen })),
);

const SCREENS: Record<Route, ReactNode> = {
  '/': <HomeScreen />,
  '/welcome': <WelcomeScreen />,
  '/test': <PlacementScreen />,
  '/play/training': <TrainingScreen />,
  '/play/free': <FreePlayScreen />,
  '/play/rated': <RatedScreen />,
  '/result': <ResultScreen />,
  '/review': <ReviewScreen />,
  '/coaches': <CoachesScreen />,
  '/settings': <SettingsScreen />,
  '/maia': (
    <Suspense>
      <MaiaLabScreen />
    </Suspense>
  ),
};

/** /dev في وضع التطوير فقط، ولا تدخل ملفات البناء. */
const DevScreen = import.meta.env.DEV
  ? lazy(() =>
      import('./screens/DevScreen').then((module) => ({ default: module.DevScreen })),
    )
  : null;

/** شاشة أول دخول مرة وحدة: بدل الرئيسية قبلها، والرئيسية بدلها بعدها. */
function screenPath(path: string, welcomed: boolean): string {
  if (path === '/' && !welcomed) return '/welcome';
  if (path === '/welcome' && welcomed && !import.meta.env.DEV) return '/';
  return path;
}

function CurrentScreen() {
  const { choices } = useSavedData();
  const path = screenPath(usePath(), choices.welcomed);
  if (DevScreen && path === '/dev') {
    return (
      <Suspense>
        <DevScreen />
      </Suspense>
    );
  }
  return SCREENS[path as Route] ?? SCREENS['/'];
}

export function App({ data }: { data: LocalData }) {
  return (
    <DataProvider data={data}>
      <MatchProvider>
        <CurrentScreen />
      </MatchProvider>
    </DataProvider>
  );
}

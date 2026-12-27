import { lazy, Suspense, type ReactNode } from 'react';
import { usePath } from './router';
import { CoachesScreen } from './screens/CoachesScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlacementScreen } from './screens/PlacementScreen';
import { QuietPlayScreen } from './screens/QuietPlayScreen';
import { ResultScreen } from './screens/ResultScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TrainingScreen } from './screens/TrainingScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { AppStateProvider } from './state';
// بعد الشاشات، لأنها تعدّل فراغاتها
import './styles/stages.css';

const SCREENS: Record<string, ReactNode> = {
  '/': <HomeScreen />,
  '/welcome': <WelcomeScreen />,
  '/test': <PlacementScreen />,
  '/play/training': <TrainingScreen />,
  '/play/free': <QuietPlayScreen mode="free" />,
  '/play/rated': <QuietPlayScreen mode="rated" />,
  '/result': <ResultScreen />,
  '/review': <ReviewScreen />,
  '/coaches': <CoachesScreen />,
  '/settings': <SettingsScreen />,
};

if (import.meta.env.DEV) {
  const DevScreen = lazy(() =>
    import('./screens/DevScreen').then((module) => ({ default: module.DevScreen })),
  );
  SCREENS['/dev'] = (
    <Suspense>
      <DevScreen />
    </Suspense>
  );
}

export function App() {
  const path = usePath();
  return <AppStateProvider>{SCREENS[path] ?? <HomeScreen />}</AppStateProvider>;
}

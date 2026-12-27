import type { ReactNode } from 'react';
import { DevScreen } from './screens/DevScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlacementScreen } from './screens/PlacementScreen';
import { RatedScreen } from './screens/RatedScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { SampleResultScreen } from './screens/SampleResultScreen';
import { TrainingScreen } from './screens/TrainingScreen';

/** شاشات ببيانات تجريبية، في وضع التطوير فقط. كل واحدة تنتقل إلى ROUTES في خطوتها. */
const DEV_SCREENS: Record<string, ReactNode> = {
  '/dev': <DevScreen />,
  '/dev/result': <SampleResultScreen />,
  '/review': <ReviewScreen />,
  '/play/training': <TrainingScreen />,
  '/play/rated': <RatedScreen />,
  '/test': <PlacementScreen />,
};

export function DevRoutes({ path }: { path: string }) {
  return DEV_SCREENS[path] ?? <HomeScreen />;
}

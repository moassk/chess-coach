import type { ReactNode } from 'react';
import { DevScreen } from './screens/DevScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlacementScreen } from './screens/PlacementScreen';
import { SampleResultScreen, SampleReviewScreen } from './screens/SampleScreens';

/** شاشات ببيانات تجريبية، في وضع التطوير فقط. كل واحدة تنتقل إلى ROUTES في خطوتها. */
const DEV_SCREENS: Record<string, ReactNode> = {
  '/dev': <DevScreen />,
  '/dev/result': <SampleResultScreen />,
  '/dev/review': <SampleReviewScreen />,
  '/test': <PlacementScreen />,
};

export function DevRoutes({ path }: { path: string }) {
  return DEV_SCREENS[path] ?? <HomeScreen />;
}

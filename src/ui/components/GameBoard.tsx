import type { ComponentProps } from 'react';
import { Board } from '../board/Board';
import { useAppState } from '../state';

/** الرقعة مع إعداد «الأرقام والحروف». كل الشاشات تستخدم هذا المكوّن. */
export function GameBoard(props: Omit<ComponentProps<typeof Board>, 'coordinates'>) {
  const { settings } = useAppState();
  return <Board {...props} coordinates={settings.coordinates} />;
}

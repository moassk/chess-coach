import { useSavedData } from '../data';
import './save-warning.css';

/** مكان أضيق: جنب «أنت» في التدريب. */
export const SAVE_FAILED_NOTE = 'ما ينحفظ الحين، لا تغلق التطبيق';

/** تظهر فقط إذا فشل الحفظ على الجهاز، وتختفي لوحدها لما ينجح. */
export function SaveWarning() {
  const { saveFailed } = useSavedData();
  if (!saveFailed) return null;
  return (
    <p className="save-warning" role="alert">
      ما قدرنا نحفظ على جهازك. نحاول من جديد، فلا تغلق التطبيق.
    </p>
  );
}

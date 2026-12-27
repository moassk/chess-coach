import { useSavedData } from '../data';
import './save-warning.css';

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

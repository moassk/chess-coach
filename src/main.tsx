import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/page.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserDatabase } from './data/database';
import { LocalData } from './data/localData';
import { App } from './ui/App';

const root = document.getElementById('root');
if (!root) throw new Error('عنصر root غير موجود في index.html');

/** نطلب من المتصفح ألا يمسح المباريات إذا ضاقت المساحة. قد يرفض، والحفظ يعمل في الحالتين. */
const requestPersistence = () => {
  void navigator.storage?.persist?.().catch(() => undefined);
};

const data = new LocalData(new BrowserDatabase(), requestPersistence);
// القراءة قبل الرسم، عشان ما تظهر شاشة أول دخول لحظة لمن دخل قبل
await data.load();

createRoot(root).render(
  <StrictMode>
    <App data={data} />
  </StrictMode>,
);

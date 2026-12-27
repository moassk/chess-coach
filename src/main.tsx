import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/page.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';

const root = document.getElementById('root');
if (!root) throw new Error('عنصر root غير موجود في index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

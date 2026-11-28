import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applyThemeToDocument, loadSavedTheme } from './utils/themeConfig.ts';

applyThemeToDocument(loadSavedTheme());

createRoot(document.getElementById('root')!).render(<App />);

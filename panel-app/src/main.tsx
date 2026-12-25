import { createRoot } from 'react-dom/client';
import { App } from './App';
import { takeKey } from './api';
import { applyTheme } from './lib/theme';
import './styles/app.css';

takeKey();
applyTheme();
createRoot(document.getElementById('app')!).render(<App />);
if ('serviceWorker' in navigator && !window.sohrabDemo) void navigator.serviceWorker.register('sw.js').catch(() => {});

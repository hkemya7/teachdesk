import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { registerSW } from 'virtual:pwa-register';
import { seedIfNeeded } from './db/seed';
import './index.css';

// Ask the browser to protect our storage from automatic clean-up (important on iOS).
navigator.storage?.persist?.().catch(() => {});

// Offline support. When a new version has been uploaded, switch to it automatically
// (the page reloads once; all data is in the database, so nothing is lost).
// Updates install by themselves. A tab that stays open (e.g. on the classroom laptop) also checks
// every 30 minutes and whenever the teacher comes back to it, so it never keeps running an old version.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  },
});

seedIfNeeded().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>,
  );
});

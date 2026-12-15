import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';
import { registerServiceWorker } from './lib/pwa';
import { InstallPrompt } from './components/InstallPrompt';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageSkeleton } from './components/PageSkeleton';
import { recordError } from './lib/errorLog';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <Suspense fallback={<PageSkeleton />}>
        <App />
      </Suspense>
      <InstallPrompt isArabic={document.documentElement.lang !== 'en'} />
    </ErrorBoundary>
  </React.StrictMode>
);

registerServiceWorker();

// أخطاء مش بتمر على حدود React (كود async، أو ملف فشل تحميله) بنسجّلها برضه
window.addEventListener('error', e => { void recordError(e.error || e.message); });
window.addEventListener('unhandledrejection', e => { void recordError(e.reason); });

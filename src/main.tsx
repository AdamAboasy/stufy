import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';
import { registerServiceWorker } from './lib/pwa';
import { InstallPrompt } from './components/InstallPrompt';
import { OfflineBanner } from './components/OfflineBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageSkeleton } from './components/PageSkeleton';
import { recordError } from './lib/errorLog';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <Suspense fallback={<PageSkeleton />}>
          <App />
        </Suspense>
        <OfflineBanner />
        <InstallPrompt isArabic={document.documentElement.lang !== 'en'} />
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>
);

registerServiceWorker();

// أخطاء مش بتمر على حدود React (كود async، أو ملف فشل تحميله) بنسجّلها برضه
window.addEventListener('error', e => { void recordError(e.error || e.message); });
window.addEventListener('unhandledrejection', e => { void recordError(e.reason); });

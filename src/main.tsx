import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';
import { registerServiceWorker } from './lib/pwa';
import { InstallPrompt } from './components/InstallPrompt';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageSkeleton } from './components/PageSkeleton';
import { PaymentStatusPage } from './components/plans/PaymentStatusPage';

/** الرجوع من بوابة الدفع: /?pay=<ref>&s=<secret> */
const params = new URLSearchParams(window.location.search);
const payRef = params.get('pay');
const paySecret = params.get('s');
const isPaymentReturn = !!payRef && !!paySecret && /^[0-9a-f]{24}$/.test(payRef) && /^[0-9a-f]{32}$/.test(paySecret);

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <Suspense fallback={<PageSkeleton />}>
        {isPaymentReturn ? (
          <PaymentStatusPage refId={payRef as string} secret={paySecret as string} isArabic={document.documentElement.lang !== 'en'} />
        ) : (
          <App />
        )}
      </Suspense>
    </ErrorBoundary>
    <InstallPrompt isArabic={document.documentElement.lang !== 'en'} />
  </React.StrictMode>
);

registerServiceWorker();

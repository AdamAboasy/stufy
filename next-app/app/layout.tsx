import type { Metadata } from 'next';
import './globals.css';
import { Shell } from './shell';
import { Providers } from './providers';
import { SessionProvider } from './session';
import { ToastProvider } from './_lib/toast';
import { AppShellExtras } from './_lib/pwa';

export const metadata: Metadata = {
  title: 'SSP | مخطط الدراسة',
  description: 'SSP - Intelligent Academic Management & Student Monitoring System',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/icon.svg' }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="bg-white text-slate-900 antialiased font-sans">
        <Providers>
          <SessionProvider>
            <ToastProvider>
              <Shell>{children}</Shell>
              <AppShellExtras />
            </ToastProvider>
          </SessionProvider>
        </Providers>
      </body>
    </html>
  );
}

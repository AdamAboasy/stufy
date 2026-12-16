import type { Metadata } from 'next';
import './globals.css';
import { Shell } from './shell';
import { Providers } from './providers';
import { RoleProvider } from './role';

export const metadata: Metadata = {
  title: 'SSP | مخطط الدراسة',
  description: 'SSP - Intelligent Academic Management & Student Monitoring System'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="bg-white text-slate-900 antialiased font-sans">
        <Providers>
          <RoleProvider>
          <Shell>{children}</Shell>
        </RoleProvider>
        </Providers>
      </body>
    </html>
  );
}

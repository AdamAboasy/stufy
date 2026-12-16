import { RequireRole } from '../guard';

/** كل مسارات الأدمن تحت حراسة واحدة: مفيش شاشة أدمن بتترندر لحساب مش أدمن. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <RequireRole allow={['admin', 'superadmin']}>{children}</RequireRole>;
}

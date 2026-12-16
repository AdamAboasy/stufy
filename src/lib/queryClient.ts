/**
 * TanStack Query: عميل واحد للتطبيق كله.
 *
 * استخدمناها في «أسئلتي» الأول لأنها المكان اللي بيتحمّل فيه بنك أسئلة كامل عند
 * الطلب: مفتاح الاستعلام بالـbookKey، والرجوع لدرس مقروء بيرجع من الكاش على طول.
 * إعدادات متحفظة: إعادة محاولة واحدة، ومفيش refetch على التركيز، لأن البيانات
 * دي ملفات ثابتة مش بيانات حيّة.
 */
import { QueryClient } from '@tanstack/react-query';

/** البنك مش بيتغير غير لما نبني الموقع من جديد */
export const BANK_STALE_MS = 30 * 60 * 1000;
/** فهرس البنوك بيتغير مع البناء بس */
export const MANIFEST_STALE_MS = 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      staleTime: 5 * 60 * 1000
    }
  }
});

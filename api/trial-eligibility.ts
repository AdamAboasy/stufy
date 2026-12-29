// Vercel serverless: هل الرقم ده أخد تجربة قبل كده؟
// ================================================
// بيتنادى من `createTrialStudent` (src/lib/activationService.ts) قبل ما ملف
// الطالب يتكتب، بتوكن Firebase بتاع الحساب اللي لسه اتخلق — مش endpoint مفتوح،
// فأي حد بيستعلم لازم يكون داخل بحساب.
//
// Fail-open: لو Firestore أو حساب الخدمة مش متاحين، بنسمح بالتجربة. الإصلاح
// ده بيمنع التكرار المتكرر، ومش المفروض يقفل التسجيل لو خدمة مساعدة وقعت.
import { verifyIdToken } from './_lib/idtoken.js';
import { bearer, isPost, apiGuard, type ApiRequest, type ApiResponse } from './_lib/http.js';
import { decodeFirestoreDocument, runQueryFirestore } from './_lib/firestore.js';
import { isValidPhone } from '../src/lib/contact.js';
import { phoneVariants, trialUsedBy } from './_lib/trialGuard.js';

/** حدّ سريع في النسخة: الاستعلام بيقرا من Firestore، فطلب بلا حدود = فاتورة */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, { count: number; at: number }>();

const throttled = (uid: string, now: number): boolean => {
  const row = hits.get(uid);
  if (!row || now - row.at >= WINDOW_MS) {
    hits.set(uid, { count: 1, at: now });
    if (hits.size > 5000) {
      for (const [key, value] of hits) if (now - value.at >= WINDOW_MS) hits.delete(key);
    }
    return false;
  }
  row.count += 1;
  return row.count > MAX_PER_WINDOW;
};

async function handler(req: ApiRequest, res: ApiResponse): Promise<unknown> {
  if (!isPost(req)) return res.status(405).json({ ok: false, error: 'method' });
  const env = process.env;
  const projectId = env.FIREBASE_PROJECT_ID || 'study-managment-45332';
  const auth = await verifyIdToken(bearer(req.headers), projectId);
  if (!auth.ok) return res.status(401).json({ ok: false, error: 'unauthorized' });

  const now = Date.now();
  if (throttled(auth.uid, now)) return res.status(429).json({ ok: false, error: 'throttled' });

  const { phone } = (req.body || {}) as { phone?: unknown };
  const value = String(phone ?? '');
  if (!isValidPhone(value)) return res.status(400).json({ ok: false, error: 'invalid-phone' });

  // حساب الخدمة مش موجود؟ مفيش قراءة ممكنة. بنسمح (التسجيل أهم من المنع).
  if (!env.FIREBASE_SERVICE_ACCOUNT) return res.status(200).json({ ok: true, allowed: true, degraded: true });

  try {
    const seen: Record<string, unknown>[] = [];
    for (const variant of phoneVariants(value)) {
      const rows = await runQueryFirestore('students', {
        where: { field: 'phoneNumber', value: variant },
        select: ['phoneNumber', 'activationHistory'],
        pageSize: 10
      });
      for (const row of rows) seen.push(decodeFirestoreDocument(row));
    }
    const used = trialUsedBy(seen, value);
    return res.status(200).json({ ok: true, allowed: !used, ...(used ? { reason: 'trial-used' } : {}) });
  } catch {
    // فشل الاستعلام: بنسمح ونسجّل — مش هنقفل تسجيل طالب بسبب قراءة فشلت.
    return res.status(200).json({ ok: true, allowed: true, degraded: true });
  }
}

// أي خطأ غير متوقع بيرجع { ok:false, error } بدل 500 فاضي (شوف apiGuard)
export default apiGuard(handler);

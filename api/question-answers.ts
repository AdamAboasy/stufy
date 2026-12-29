// Vercel serverless: إجابات بنك واحد — بعد تحقق الهوية والاستحقاق.
// ======================================================================
// الإجابات كانت بتتنزل ساكنة مع ملف البنك ( `/data/questions/*.json` )،
// فأي حد على النت كان يقدر ينزّل ١٩٨ ألف إجابة من غير ما يسجّل دخول.
// دلوقتي ملف البنك الساكن من غير إجابة، والإجابة جاية من هنا بس، وبعد ما:
//   ١) الـFirebase ID token يتأكد (المستخدم هو اللي يقول إنه مين)، و
//   ٢) السيرفر يتأكد إن البنك ده من بنوكه (نفس فلتر banksForStudent).
//
// الطلب: GET /api/question-answers?bank=<مفتاح البنك>
// الرد:   { ok: true, bank, answers: { <سؤال>: { answer, answerNote?, explain? } } }
import { verifyIdToken } from './_lib/idtoken.js';
import { bearer, queryValue, apiGuard, type ApiRequest, type ApiResponse } from './_lib/http.js';
import { resolveBankAccess } from './_lib/entitlement.js';
import { loadBankAnswers } from './_lib/protectedQuestions.js';
import { deployBaseUrls, loadLessonPool } from './_lib/answerPools.js';
import { onlyPooledAnswers } from '../src/lib/protectedQuestions.js';

/**
 * حدّ سريع جوه النسخة: كل طلب = قراءة من Firestore، فطلب بلا حدود = فاتورة
 * Firestore مفتوحة. الحد الأساسي الموزّع مش محتاجينه هنا لأن الطلب الواحد
 * بيجيب بنك واحد بس (مش список بنك كاملة).
 */
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 60;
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
  return row.count > MAX_REQUESTS_PER_WINDOW;
};

async function handler(req: ApiRequest, res: ApiResponse): Promise<unknown> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'GET') return res.status(405).json({ ok: false, error: 'method' });

  const env = process.env;
  const projectId = env.FIREBASE_PROJECT_ID || 'study-managment-45332';
  const auth = await verifyIdToken(bearer(req.headers), projectId);
  if (!auth.ok) return res.status(401).json({ ok: false, error: 'unauthorized' });

  const now = Date.now();
  if (throttled(auth.uid, now)) return res.status(429).json({ ok: false, error: 'throttled' });

  const bookKey = queryValue(req, 'bank');

  const access = await resolveBankAccess(auth.uid, bookKey);
  if (!access.ok) {
    return res.status(access.status).json({ ok: false, error: access.error ?? 'forbidden' });
  }

  const answers = await loadBankAnswers(bookKey);
  if (!answers) return res.status(404).json({ ok: false, error: 'answers-not-found' });

  // حد الباقة بيتطبق هنا، مش في الواجهة بس: الباقة المحدودة بتاخد إجابات
  // الأسئلة اللي مسموح لها تشوفها (أول N لكل درس)، والباقي مابينزلش أصلًا.
  const cap = access.maxQuestionsPerLesson ?? Infinity;
  let served = answers;
  if (Number.isFinite(cap)) {
    const pool = await loadLessonPool(bookKey, cap, deployBaseUrls(req.headers));
    // مقدرناش نقرا البنك الساكن: بنرفض بدل ما نرجّع مفتاح الإجابات كله.
    // (الملف بيتخدم من نفس النشر، فالحالة دي نادرة ومؤقتة.)
    if (!pool) return res.status(503).json({ ok: false, error: 'answers-unavailable' });
    served = onlyPooledAnswers(answers, pool);
  }

  // رد خاص بالمستخدم: مينفعش يتخزّن في كاش مشترك.
  res.setHeader?.('Cache-Control', 'private, no-store');
  return res.status(200).json({ ok: true, bank: bookKey, answers: served });
}

// أي خطأ غير متوقع بيرجع { ok:false, error } بدل 500 فاضي (شوف apiGuard)
export default apiGuard(handler);

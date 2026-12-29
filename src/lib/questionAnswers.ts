/**
 * طلب إجابات بنك واحد من السيرفر.
 * ================================
 * الإجابة مبعوتةش مع ملف البنك الساكن — السيرفر بيرجّعها بعد ما يتأكد من
 * هوية الطالب (Firebase ID token) ومن إن البنك ده من بنوكه.
 *
 * ليه مزوّد التوكين **مسجّل من برّه** (مش import من `authService`)؟
 * `src/data/questions/index.ts` بيُستورد في اختبارات Node، ولو ده سحب
 * `firebase/auth` معاه الاختبارات هتقع (Firebase Auth مش بيشتغل في Node).
 * فالمزوّد بيتسجّل مرة واحدة من التطبيق (`src/lib/answersAuth.ts`).
 *
 * الوحدة دي نقية كمان: مفيش Firebase ولا DOM.
 */
import { ANSWERS_API_PATH, type BankAnswers } from './protectedQuestions.ts';

export type AnswersTokenProvider = () => Promise<string | null>;

/** مزوّد التوكين المسجّل. null = مفيش جلسة → الإجابات مش متاحة */
let tokenProvider: AnswersTokenProvider | null = null;

/** سجّل مزوّد التوكين (من `answersAuth.ts`). null بيلغي التسجيل. */
export const setAnswersTokenProvider = (provider: AnswersTokenProvider | null): void => {
  tokenProvider = provider;
};

/** إزاي نجيب التوكين دلوقتي؟ (للاختبارات والفحص) */
export const currentAnswersTokenProvider = (): AnswersTokenProvider | null => tokenProvider;

export interface FetchAnswersOptions {
  /** بديل الـfetch (للاختبارات) */
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
}

/**
 * إجابات بنك واحد. بترمي استثناء لو مفيش جلسة أو السيرفر رافض.
 * الخطأ بيشيل رسالة واضحة عشان الواجهة تقدر تقول «لازم تسجيل دخول» بدل
 * «حصل خطأ».
 */
export const fetchBankAnswers = async (
  bookKey: string,
  options: FetchAnswersOptions = {}
): Promise<BankAnswers> => {
  const key = String(bookKey || '').trim();
  if (!key) throw new Error('bank-key-missing');

  const provider = tokenProvider;
  const token = provider ? await provider() : null;
  if (!token) throw new Error('sign-in-required');

  const fetchFn = options.fetchFn ?? fetch;
  const res = await fetchFn(`${ANSWERS_API_PATH}?bank=${encodeURIComponent(key)}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: options.signal
  });
  if (!res.ok) {
    if (res.status === 401) throw new Error('sign-in-required');
    if (res.status === 403) throw new Error('bank-not-allowed');
    throw new Error(`answers-http-${res.status}`);
  }
  const body = (await res.json()) as { ok?: boolean; answers?: BankAnswers } | null;
  if (!body || body.ok !== true || !body.answers || typeof body.answers !== 'object') {
    throw new Error('answers-bad-payload');
  }
  return body.answers;
};

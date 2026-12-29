/**
 * بنوك الأسئلة: فهرس صغير بيتحمّل مرة، والبنك نفسه عند الطلب.
 *
 * المانيفست والبنوك ملفات ساكنة تحت `/data/questions/`، مش جوّه حزمة
 * الجافاسكريبت: كده فتح لوحة الطالب ما بينزّلش أي بيانات أسئلة، وفتح درس
 * بينزّل بنك واحد بس. الملفات دي مولّدة بـ:
 *   npm run questions:index
 * شوف scripts/build-question-index.ts.
 *
 * **ملف البنك الساكن من غير الإجابة.** الإجابة في Firestore عند السيرفر،
 * والعميل بيطلبها من `/api/question-answers` بعد ما يتأكد من هوية الطالب
 * ومن إن البنك ده من بنوكه (شوف `src/lib/protectedQuestions.ts`). نسخة
 * الحزمة الأوفلاين فيها الإجابات متخزّنة من قبل، فبتيجي جاهزة من غير نت.
 */
import type { QuestionBank } from '../../lib/questions';
import { shuffledOptions } from '../../lib/questionShuffle';
import { metaFor, type BankMeta, type Manifest } from '../../lib/questionIndex';
import { bankHasAnswers, mergeBankAnswers } from '../../lib/protectedQuestions';
import { fetchBankAnswers } from '../../lib/questionAnswers';

const BASE = '/data/questions/';
/** كام بنك نخلّي في الذاكرة. أكبر بنك ٢.٨ ميجا نص، فستة رقم آمن على موبايل */
const CACHE_LIMIT = 6;

const getJson = async <T,>(file: string): Promise<T> => {
  const res = await fetch(`${BASE}${file}`);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return (await res.json()) as T;
};

let manifestPromise: Promise<Manifest> | null = null;

/** فهرس البنوك. طلب واحد مشترك، والفشل بيتشال عشان «حاول تاني» يبقى بيعمل حاجة */
export const loadManifest = (): Promise<Manifest> => {
  if (!manifestPromise) {
    manifestPromise = getJson<Manifest>('manifest.json').catch(err => {
      manifestPromise = null;
      throw err;
    });
  }
  return manifestPromise;
};

const banks = new Map<string, Promise<QuestionBank>>();
const recent: string[] = [];

/**
 * تحميل بنك واحد. الطلبات المتكررة بتتشارك نفس الوعد، والفشل بيتشال من الكاش
 * عشان زرار «حاول تاني» يبقى بيعمل حاجة فعلًا.
 */
export const loadBank = async (bookKey: string): Promise<QuestionBank> => {
  const cached = banks.get(bookKey);
  if (cached) return cached;
  const manifest = await loadManifest();
  const meta: BankMeta | null = metaFor(manifest, bookKey);
  if (!meta) throw new Error(`bank not in the index: ${bookKey}`);
  const pending = getJson<QuestionBank>(meta.file)
    .then(async raw => {
      // الإجابة مش في الملف الساكن: بتتجيبها من السيرفر (بعد تحقق الهوية
      // والاستحقاق). نسخة الحزمة الأوفلاين بتيجي كاملة من الكاش، فمفيش
      // طلب شبكة خالص في الحالة دي.
      const withAnswers = bankHasAnswers(raw) ? raw : mergeBankAnswers(raw, await fetchBankAnswers(bookKey));
      // خلط الخيارات بترتيب ثابت مشتق من `id` السؤال: الإجابة الصح كانت في
      // الخيار الأول في أكتر من نص بنوك main، فالطالب اللي بيدوس أول خيار
      // بياخد صح من غير ما يقرأ. الترتيب deterministic، ونص الإجابة نفسه
      // ما بيتغيرش، فالتصحيح (اللي بيقارن نص/موضع الإجابة جوه نفس المصفوفة)
      // بيفضل صح.
      const bank: QuestionBank = {
        ...withAnswers,
        // الأسئلة المعلّمة `hidden` مش بتتقدم للطالب (سؤال ناقص فقرة مثلاً)،
        // وفهرس المانيفست بيعدّها برضه، فالأعداد اللي الطالب شايفها مطابقة
        questions: withAnswers.questions
          .filter(question => !question.hidden)
          .map(question =>
            Array.isArray(question.options) && question.options.length > 2
              ? { ...question, options: shuffledOptions(question.id, question.options) }
              : question
          )
      };
      recent.push(bookKey);
      while (recent.length > CACHE_LIMIT) {
        const old = recent.shift();
        if (old && old !== bookKey) banks.delete(old);
      }
      return bank;
    })
    .catch(err => {
      banks.delete(bookKey);
      throw err;
    });
  banks.set(bookKey, pending);
  return pending;
};

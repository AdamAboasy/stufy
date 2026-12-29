/**
 * استحقاق الطالب للبنوك — القرار النهائي على السيرفر.
 * ======================================================
 * ليش ده على السيرفر مش في المتصفح؟ لأن الفلتر اللي في الواجهة (`banksForStudent`)
 * بيتحسب في متصفح الطالب، وأي حد يقدر يعدّل طلباته. الاختبار الحقيقي بيتم
 * هنا: بعد ما الـID token يتأكد، بنقرا مستند الطالب من Firestore بحساب
 * الخدمة، ونطبّق **نفس** فلتر banksForStudent على banks حقيقية.
 *
 * القواعد (نفس اللي في الواجهة بالظبط):
 *   - المرحلة: بنك مرحلة تانية بيترفض.
 *   - النظام: عام/أزهر/بكالوريا حسب `academicPath.system`.
 *   - البكالوريا: مواد `second-*` بتتشال إلا في مسار آداب.
 *   - اللغة التانية: مادة واحدة بس.
 *   - التربية الدينية: بنك واحد حسب الاختيار.
 *   - المواد: اختيار الطالب مقصوص على حد باقته.
 *   - لغة الكتاب: نسخة واحدة لكل مادة.
 *
 * الموظفون (أدمن/مدرس) ليهم حق كل البنوك — بياخدوا إجابات كل Banco عشان
 * المراجعة والتصحيح.
 */
import { getFirestoreDocument, decodeFirestoreDocument } from './firestore.js';
import { banksForStudent, effectiveSubjectIds } from '../../src/lib/studentBanks.js';
import { effectivePlan, planLimits } from '../../src/lib/plans.js';
import { BANK_KEYS } from '../../src/data/questions/bankKeys.js';
import type { BankMeta } from '../../src/lib/questionIndex.js';
import type { AcademicPath, StudyProfile } from '../../src/types/index.js';

/** الأدوار اللي ليها حق في كل البنوك */
const STAFF_ROLES = new Set(['SUPER_ADMIN', 'STUDENT_ADMIN', 'TEACHER']);

/** أقصى طول لمفتاح بنك في الطلب (حماية من طلبات غريبة) */
const MAX_KEY_LENGTH = 120;

/**
 * شكل بنك مختصر للفلتر: الفلتر بيقرا `bookKey` بس (مفيش دروس ولا نص).
 * بنبنيه من `BANK_KEYS` المولّد من المانيفست.
 */
const bankMetas: BankMeta[] = BANK_KEYS.map(bookKey => ({
  bookKey,
  file: '',
  questions: 0,
  problems: 0,
  lessons: []
}));

export interface AccessDecision {
  ok: boolean;
  status: number;
  error?: string;
  /**
   * أقصى عدد أسئلة تتقدّم للطالب من الدرس الواحد في باقة الطالب الحالية
   * (`PLAN_LIMITS.maxQuestionsPerLesson`). Infinity = الباقة بتفتح كل الأسئلة.
   * الرد بتاع `/api/question-answers` بيقص على الرقم ده، مش الواجهة بس.
   */
  maxQuestionsPerLesson?: number;
}

/** مفتاح بنك صالح؟ أربع أجزاء زي `a|prep-1|arabic|any` */
export const isValidBookKey = (bookKey: unknown): bookKey is string =>
  typeof bookKey === 'string' &&
  bookKey.length > 0 &&
  bookKey.length <= MAX_KEY_LENGTH &&
  bookKey.split('|').length === 4 &&
  !/[\\/#?]/.test(bookKey);

/**
 * الطالب يقدر ينزّل بنك الإجابات ده؟
 * بترجع `{ ok: true }` لو الأيوة، أو كود خطأ مع سبب واضح.
 */
export const resolveBankAccess = async (uid: string, bookKey: string): Promise<AccessDecision> => {
  if (!isValidBookKey(bookKey)) return { ok: false, status: 400, error: 'bad-bank' };
  if (!BANK_KEYS.includes(bookKey)) return { ok: false, status: 404, error: 'bank-not-found' };

  // ١) الموظف: أدمن/مدرس — حق كل البنوك (مراجعة وتصحيح).
  const staff = await getFirestoreDocument('staff', uid);
  const role = staff?.fields?.role?.stringValue ?? '';
  // الموظف بياخد إجابات كل البنوك للمراجعة والتصحيح، فمفيش قصّ
  if (STAFF_ROLES.has(role)) return { ok: true, status: 200, maxQuestionsPerLesson: Infinity };

  // ٢) الطالب: مستنده هو `students/{uid}`.
  const doc = await getFirestoreDocument('students', uid);
  if (!doc) return { ok: false, status: 403, error: 'no-profile' };
  const student = decodeFirestoreDocument(doc);

  // الحساب لسه مستني كود التفعيل: مفيش محتوى قبل ما يتفعّل.
  if (student.activationPending === true) return { ok: false, status: 403, error: 'activation-pending' };
  const status = String(student.status ?? '');
  if (status && status !== 'Active') return { ok: false, status: 403, error: 'account-not-active' };

  const holder = student as unknown as {
    subscriptionPlan?: string;
    subscriptionExpiryDate?: string;
    activationHistory?: { isTrial?: boolean; code?: string }[];
  };
  const now = Date.now();
  const limits = planLimits(holder, now);
  const stageId = typeof student.curriculumStageId === 'string' ? student.curriculumStageId : null;
  const academicPath = (student.academicPath ?? {}) as Partial<AcademicPath>;
  const studyProfile = (student.studyProfile ?? {}) as Partial<StudyProfile>;
  const subjectIds = Array.isArray(studyProfile.subjectIds)
    ? studyProfile.subjectIds.filter((id): id is string => typeof id === 'string')
    : [];
  const chosen = effectiveSubjectIds(subjectIds, limits.maxSubjects);

  const allowed = banksForStudent(bankMetas, {
    stageId,
    system: academicPath.system ?? null,
    languageTrack: academicPath.languageTrack ?? null,
    studyLanguage: academicPath.studyLanguage ?? null,
    secondLanguage: academicPath.secondLanguage ?? null,
    bacTrack: academicPath.bacTrack ?? null,
    religiousEducation: academicPath.religiousEducation ?? null,
    subjectIds: chosen,
    maxSubjects: limits.maxSubjects
  });

  const permitted = allowed.some(meta => meta.bookKey === bookKey);
  if (!permitted) return { ok: false, status: 403, error: 'bank-not-allowed' };
  return { ok: true, status: 200, maxQuestionsPerLesson: limits.maxQuestionsPerLesson };
};

/** الباقة الفعلية للطالب (للتسجيل/المراقبة) */
export const studentPlan = (student: Record<string, unknown>): string =>
  effectivePlan(student as unknown as { subscriptionPlan?: string }, Date.now());

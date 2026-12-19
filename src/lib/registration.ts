/** معالج التسجيل (٤ خطوات) — منطق نقي بيتختبر */
import { passwordIssue } from './passwordPolicy.ts';

/**
 * ترتيب الخطوات (آخر تعديل ٢٠/١٢/٢٠٢٦ بطلب آدم):
 * ١ المرحلة والمسار · ٢ ساعات المذاكرة · ٣ بياناتك · ٤ الباقة والكود.
 * خطوة الباقة بقت **الأخيرة** وفيها خانة كود التفعيل، لأنها آخر حاجة الطالب
 * بيقررها: معاه كود ⇒ يتفعّل على طول، مش معاه ⇒ تجربة ٣ أيام.
 */
export type RegStep = 1 | 2 | 3 | 4;

export interface RegistrationDraft {
  stage: string;
  hours: number;
  plan: string;
  months: number;
  nameAr: string;
  nameEn: string;
  gender: 'male' | 'female' | '';
  phone: string;
  email: string;
  password: string;
  password2: string;
  /** كود التفعيل — اختياري: فاضي معناه «تجربة ٣ أيام» */
  activationCode: string;
}

export const emptyDraft = (): RegistrationDraft => ({
  stage: '', hours: 0, plan: '', months: 3, nameAr: '', nameEn: '', gender: '', phone: '', email: '', password: '', password2: '', activationCode: ''
});

/** توحيد شكل الكود: مسافات برّا، وحروف كابيتال (معرّف مستند الكود كابيتال) */
export const cleanActivationCode = (v: string): string => (v || '').trim().toUpperCase();

export const cleanPhone = (v: string): string => v.replace(/[\s-]/g, '');
export const isValidPhone = (v: string): boolean => /^\+?\d{10,15}$/.test(cleanPhone(v));
export const isValidEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
const hasArabic = (v: string) => /[؀-ۿ]/.test(v);
const hasLatin = (v: string) => /[A-Za-z]/.test(v);

export type RegError = 'stage' | 'hours' | 'plan' | 'nameAr' | 'nameEn' | 'gender' | 'phone' | 'email' | 'password' | 'password2' | null;

/** أول خطأ في خطوة معيّنة (الخطوة ١ — المسار — بيتحقق منها المكوّن عن طريق PathQuestions) */
export const firstStepError = (step: RegStep, d: RegistrationDraft): RegError => {
  if (step === 1) return d.stage ? null : 'stage';
  if (step === 2) return d.hours >= 1 && d.hours <= 10 && Number.isInteger(d.hours) ? null : 'hours';
  // الباقة آخر خطوة، والكود اختياري: اختيار الباقة مطلوب، الكود مش شرط
  if (step === 4) return d.plan ? null : 'plan';
  if (!d.nameAr.trim() || !hasArabic(d.nameAr)) return 'nameAr';
  if (!d.nameEn.trim() || !hasLatin(d.nameEn)) return 'nameEn';
  if (!d.gender) return 'gender';
  if (!isValidPhone(d.phone)) return 'phone';
  if (!isValidEmail(d.email)) return 'email';
  if (passwordIssue(d.password)) return 'password';
  if (d.password !== d.password2) return 'password2';
  return null;
};

export const ERROR_TEXT: Record<Exclude<RegError, null>, { ar: string; en: string }> = {
  stage: { ar: 'اختار المرحلة الدراسية.', en: 'Choose your academic stage.' },
  hours: { ar: 'اختار عدد ساعات المذاكرة من ١ لـ ١٠.', en: 'Pick study hours from 1 to 10.' },
  plan: { ar: 'اختار باقة.', en: 'Choose a plan.' },
  nameAr: { ar: 'اكتب اسمك بالعربي.', en: 'Enter your name in Arabic.' },
  nameEn: { ar: 'اكتب اسمك بالإنجليزي.', en: 'Enter your name in English.' },
  gender: { ar: 'حدد الجنس.', en: 'Select your gender.' },
  phone: { ar: 'رقم تليفون غير صحيح (مثال: 01012345678).', en: 'Invalid phone number (e.g. 01012345678).' },
  email: { ar: 'بريد إلكتروني غير صحيح.', en: 'Invalid email address.' },
  password: { ar: 'كلمة المرور ضعيفة (راجع الشروط).', en: 'Password does not meet the policy.' },
  password2: { ar: 'تأكيد كلمة المرور غير مطابق.', en: 'Passwords do not match.' }
};

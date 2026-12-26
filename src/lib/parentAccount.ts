/**
 * دعوة ولي الأمر — منطق نقي بيتختبر (مفيش Firebase ولا DOM).
 * ===========================================================
 * الشكل بعد قرار ١٨/١٢:
 *   الطالب (باقة «بطل») بيدخل **بيانات ولي الأمر بس**: الاسم عربي وإنجليزي،
 *   التليفون، والإيميل. مفيش كلمة مرور هنا — الطالب ما يعرفهاش أصلًا.
 *   التطبيق بيعمل **كود دعوة**، والطالب يبعته لولي أمره على واتساب (نفس طريق
 *   كود التفعيل، ومش محتاج أي بريد يتبعت من عندنا).
 *   ولي الأمر يفتح التطبيق، يكتب الكود، ويختار كلمة مروره هو.
 *
 * ليه كده: لو الطالب كتب كلمة مرور ولي الأمر، يقدر يدخل مكانه، وشاشة ولي
 * الأمر تبقى تمثيل. الكود هو التصريح، وكلمة المرور ملك ولي الأمر وحده.
 */
import { effectivePlan } from './plans.ts';
import { cleanPhone, toLatinDigits } from './contact.ts';
import { isValidEmail, isValidPhone } from './contact.ts';
import type { Student, StudentParentInvite, SubscriptionPlan } from '../types/index.ts';

/** الباقة اللي فيها متابعة ولي الأمر */
export const PARENT_PLAN: SubscriptionPlan = 'Elite';

/** الدعوة صالحة ٣٠ يوم — بعدها الطالب يعمل واحدة جديدة */
export const INVITE_DAYS = 30;
export const INVITE_PREFIX = 'PAR-';

/** حروف من غير 0/O و1/I عشان الكود يتقرا من الشاشة أو من رسالة واتساب */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GROUPS = 4;
const GROUP_LEN = 4;

export const emptyParentDraft = (): ParentDraft => ({
  nameAr: '',
  nameEn: '',
  phone: '',
  email: ''
});

export interface ParentDraft {
  nameAr: string;
  nameEn: string;
  phone: string;
  email: string;
}

export type ParentField = keyof ParentDraft;
export type ParentError = ParentField | null;

const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

export { cleanPhone };
/* التحقق نفسه بقى في lib/contact (أقوى: شكل الإيميل + أخطاء النطاق
   الشائعة + أرقام مصر/دولية) — بنصدّره هنا عشان التوافق مع الشاشات */
export { isValidEmail, isValidPhone };

/** الاسم لازم يكون مكتوب بالحروف اللي طالبها: عربي في خانة العربي، لاتيني في الإنجليزية */
export const isArabicName = (v: string): boolean => ARABIC.test(v) && !LATIN.test(v);
export const isLatinName = (v: string): boolean => LATIN.test(v) && !ARABIC.test(v);

export const firstParentError = (d: ParentDraft): ParentError => {
  if (!d.nameAr.trim() || !isArabicName(d.nameAr)) return 'nameAr';
  if (!d.nameEn.trim() || !isLatinName(d.nameEn)) return 'nameEn';
  if (!isValidPhone(d.phone)) return 'phone';
  if (!isValidEmail(d.email)) return 'email';
  return null;
};

export const PARENT_ERROR_TEXT: Record<ParentField, { ar: string; en: string }> = {
  nameAr: { ar: 'اكتب اسم ولي الأمر بالعربي (حروف عربية بس).', en: 'Enter the parent name in Arabic (Arabic letters only).' },
  nameEn: { ar: 'اكتب اسم ولي الأمر بالإنجليزي (حروف إنجليزية بس).', en: 'Enter the parent name in English (Latin letters only).' },
  phone: { ar: 'رقم تليفون غير صحيح (مثال: 01012345678).', en: 'Invalid phone number (e.g. 01012345678).' },
  email: { ar: 'بريد إلكتروني غير صحيح. الكود هيتبعت للإيميل ده، فاتأكد منه.', en: 'Invalid email address. The invite is tied to this email, so check it.' }
};

export const parentErrorText = (field: ParentField, isArabic: boolean): string =>
  isArabic ? PARENT_ERROR_TEXT[field].ar : PARENT_ERROR_TEXT[field].en;

/* ------------------------------------------------------------------ */
/*  كود الدعوة                                                        */
/* ------------------------------------------------------------------ */

/** كود من غير بادئة: 4 مجموعات × 4 حروف */
export const randomInviteBody = (random: (size: number) => Uint8Array): string => {
  const bytes = random(GROUPS * GROUP_LEN);
  let out = '';
  for (let i = 0; i < GROUPS * GROUP_LEN; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
};

/** الشكل النهائي اللي الطالب بيبعته: PAR-XXXX-XXXX-XXXX-XXXX */
export const formatInviteCode = (body: string): string => {
  const clean = body.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const groups: string[] = [];
  for (let i = 0; i < clean.length && groups.length < GROUPS; i += GROUP_LEN) {
    groups.push(clean.slice(i, i + GROUP_LEN));
  }
  return INVITE_PREFIX + groups.join('-');
};

/** بيقبل الكود اللي اتكتب بإيد، أو اتنسخ من واتساب بمسافات وشرطات */
export const normalizeInviteCode = (input: string): string | null => {
  const raw = toLatinDigits(input).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const prefix = INVITE_PREFIX.slice(0, -1); // "PAR"
  const body = raw.length === prefix.length + GROUPS * GROUP_LEN && raw.startsWith(prefix)
    ? raw.slice(prefix.length)
    : raw;
  if (body.length !== GROUPS * GROUP_LEN) return null;
  return formatInviteCode(body);
};

/* ------------------------------------------------------------------ */
/*  البوابة                                                           */
/* ------------------------------------------------------------------ */

/**
 * الطالب محتاج صفحة ولي الأمر؟
 * «خلصت» = الطالب بعت بيانات ولي الأمر وعمل الدعوة — مش إن ولي الأمر قبلها.
 * الباقة نفسها مستقلة: لو الصفحة اتقفلت، «بطل» زي ما هي.
 */
export const needsParentSetup = (student: Student | null | undefined, now = Date.now()): boolean => {
  if (!student) return false;
  if (effectivePlan(student, now) !== PARENT_PLAN) return false;
  return !student.parentInvite?.code;
};

/** هل الدعوة لسه مستنية ولي الأمر؟ (مش ملغي ولا مستخدم) */
export const invitePending = (invite: { status?: string } | null | undefined): boolean =>
  !!invite && (invite.status || 'pending') === 'pending';

export const inviteExpired = (expiresAt: string | undefined, now = Date.now()): boolean => {
  if (!expiresAt) return false;
  const t = new Date(expiresAt).getTime();
  return Number.isFinite(t) && t <= now;
};

/** البيانات اللي بتتخزن على ملف الطالب — من غير أي كلمة مرور */
export const parentInviteFrom = (
  draft: ParentDraft,
  code: string,
  now: Date = new Date()
): StudentParentInvite => ({
  code,
  email: draft.email.trim().toLowerCase(),
  nameAr: draft.nameAr.trim(),
  nameEn: draft.nameEn.trim(),
  phone: cleanPhone(draft.phone),
  status: 'pending',
  createdAt: now.toISOString()
});

export const parentDisplayName = (nameAr: string, nameEn: string, isArabic: boolean): string =>
  (isArabic ? nameAr : nameEn) || nameAr || nameEn;

/** نص رسالة واتساب اللي الطالب بيبعتها لولي أمره */
/** اسم البارامتر اللي بيشيل كود الدعوة في اللينك — الاتنين بيقراه */
export const PARENT_INVITE_PARAM = 'parentInvite';

/**
 * لينك الدعوة اللي بيتبعت لولي الأمر. بيفتح صفحة المتابعة على طول، والكود
 * جواها، فمش محتاج يكتبه ولا يدوّر على شاشة تسجيل.
 */
export const parentInviteLink = (code: string, origin?: string): string => {
  const base =
    origin ||
    (typeof window !== 'undefined' && window.location ? window.location.origin : '');
  return `${base}/?${PARENT_INVITE_PARAM}=${encodeURIComponent(code)}`;
};

export const inviteMessage = (
  code: string,
  studentName: string,
  parentName: string,
  isArabic: boolean,
  link?: string
): string => {
  const url = link || parentInviteLink(code);
  return isArabic
    ? `أهلاً ${parentName}،\n${studentName} فعّل متابعة ولي الأمر في تطبيق SSP.\nافتح اللينك ده واختار كلمة مرورك بنفسك، وهتدخل على صفحة المتابعة على طول:\n${url}\n\nولو اللينك مش راضي يفتح، كود الدعوة: ${code}`
    : `Hello ${parentName},\n${studentName} set up parent follow-up in the SSP app.\nOpen this link and set your own password, and you land on the follow-up page:\n${url}\n\nIf the link does not open, the invite code is ${code}`;
};

/** رابط واتساب جاهز (بدون أي إرسال من عندنا — الطالب هو اللي بيبعت) */
export const whatsappShareUrl = (text: string): string =>
  `https://wa.me/?text=${encodeURIComponent(text)}`;

/* ------------------------------------------------------------------ */
/*  أخطاء الحساب                                                      */
/* ------------------------------------------------------------------ */

export const parentAuthErrorText = (code: string, isArabic: boolean): string => {
  const ar: Record<string, string> = {
    'invite-invalid': 'الكود غير صحيح. راجع الحروف مع ابنك أو بنتك.',
    'invite-redeemed': 'الكود ده اتستخدم قبل كده. لو إنت اللي استخدمته، ادخل بالإيميل وكلمة المرور.',
    'invite-revoked': 'الكود ده اتلغى. اطلب من ابنك أو بنتك كود جديد.',
    'invite-expired': 'الكود ده انتهت صلاحيته. اطلب كود جديد.',
    'invite-email-mismatch': 'الحساب ده مش على نفس الإيميل اللي الكود متسجل عليه.',
    'parent-email-taken': 'الإيميل ده عليه حساب بالفعل. سجّل الدخول بالإيميل وكلمة المرور بدل ما تعمل حساب جديد.',
    'parent-signin-failed': 'الحساب اتعمل بس حصل خطأ في فتح الجلسة. جرّب تاني، ولو اتكرر كلّم الدعم.',
    'parent-session-active': 'إنت داخل بحساب تاني دلوقتي. سجّل خروج الأول، وبعدها افتح كود الدعوة تاني.',
    'auth/invalid-email': 'صيغة البريد الإلكتروني غير صحيحة.',
    'auth/weak-password': 'كلمة المرور ضعيفة (٦ أحرف على الأقل).',
    'auth/email-already-in-use': 'هذا البريد مسجّل بالفعل بحساب تاني.',
    'auth/network-request-failed': 'مشكلة في الشبكة، جرّب تاني.',
    'auth/too-many-requests': 'محاولات كثيرة، جرّب بعد شوية.',
    'auth/operation-not-allowed': 'تسجيل الدخول بالإيميل/كلمة المرور مش مفعّل في Firebase.',
    'permission-denied': 'القواعد منعت العملية. اتأكد إن قواعد Firestore منشورة.',
    'parent-not-elite': 'متابعة ولي الأمر متاحة لباقة «بطل» بس.'
  };
  const en: Record<string, string> = {
    'invite-invalid': 'That code is not valid. Check the letters with your child.',
    'invite-redeemed': 'This code was already used. If that was you, sign in with your email and password.',
    'invite-revoked': 'This code was cancelled. Ask your child for a new one.',
    'invite-expired': 'This code has expired. Ask for a new one.',
    'invite-email-mismatch': 'This account is not on the email the code was issued for.',
    'parent-email-taken': 'This email already has an account. Sign in instead of creating a new one.',
    'parent-signin-failed': 'The account was created but the session could not open. Try again; contact support if it repeats.',
    'parent-session-active': 'You are signed in with another account. Sign out first, then open the invite code again.',
    'auth/invalid-email': 'Invalid email address.',
    'auth/weak-password': 'Password is too weak (6+ characters).',
    'auth/email-already-in-use': 'This email is already registered to another account.',
    'auth/network-request-failed': 'Network error, try again.',
    'auth/too-many-requests': 'Too many attempts, try again shortly.',
    'auth/operation-not-allowed': 'Email/password sign-in is not enabled in Firebase.',
    'permission-denied': 'Security rules blocked the action. Check that firestore.rules is deployed.',
    'parent-not-elite': 'Parent follow-up is only available on the Batal (بطل) plan.'
  };
  return (isArabic ? ar : en)[code] || code;
};

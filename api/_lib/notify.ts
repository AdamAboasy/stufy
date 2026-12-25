// نص إيميل «تسجيل جديد» — بيتبني على الخادم من حقول متنظّفة (نص عادي، مفيش HTML)
import { isValidEmail, isValidPhone } from '../../src/lib/contact.ts';

const clip = (v: unknown, n = 200): string =>
  String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

const PLANS = ['Free', 'Basic', 'Pro', 'Elite VIP', 'Elite'] as const;
export type PlanName = (typeof PLANS)[number];

export interface RegistrationFields {
  nameAr: string;
  nameEn: string;
  gender: string;
  phone: string;
  email: string;
  stageLabel: string;
  pathLabel: string;
  hours: number;
  plan: PlanName;
  months: number;
  price: number;
}

export interface RegistrationEmail { subject: string; text: string }

/** يتحقق من الحقول ويرجّع نسخة نضيفة أو null */
export const sanitizeRegistration = (raw: unknown): RegistrationFields | null => {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as Record<string, unknown>;
  const plan = PLANS.find(p => p === input.plan);
  const clean = {
    nameAr: clip(input.nameAr, 120),
    nameEn: clip(input.nameEn, 120),
    gender: input.gender === 'female' ? 'أنثى / Female' : input.gender === 'male' ? 'ذكر / Male' : '',
    phone: clip(input.phone, 20),
    email: clip(input.email, 200).toLowerCase(),
    stageLabel: clip(input.stageLabel, 200),
    pathLabel: clip(input.pathLabel, 400),
    hours: Number(input.hours),
    plan,
    months: Number(input.months) || 0,
    price: Number(input.price) || 0
  };
  // الإيميل والتليفون لازم يكونوا مظبوطين فعلاً (نفس قاعدة الشاشات)
  if (!clean.nameAr || !clean.nameEn) return null;
  if (!isValidEmail(clean.email) || !isValidPhone(clean.phone)) return null;
  if (!Number.isFinite(clean.hours) || clean.hours < 1 || clean.hours > 10) return null;
  if (!plan) return null;
  return { ...clean, plan };
};

export const buildRegistrationEmail = (r: RegistrationFields): RegistrationEmail => ({
  subject: `SSP — تسجيل جديد: ${r.nameAr} (${r.plan})`,
  text: [
    'تسجيل جديد في SSP (في انتظار كود التفعيل)',
    '',
    `الاسم بالعربي: ${r.nameAr}`,
    `Name (English): ${r.nameEn}`,
    `الجنس: ${r.gender || '-'}`,
    `التليفون: ${r.phone}`,
    `الإيميل: ${r.email}`,
    '',
    `المرحلة: ${r.stageLabel || '-'}`,
    `المسار/القسم: ${r.pathLabel || '-'}`,
    `ساعات المذاكرة اليومية: ${r.hours}`,
    '',
    `الباقة المطلوبة: ${r.plan}${r.months ? ` — ${r.months} شهر` : ''}${r.price ? ` — ${r.price} جنيه` : ''}`,
    '',
    'بعد التحويل ابعتله كود التفعيل — صفحة الانتظار مفتوحة عنده لحد ما يدخل الكود.'
  ].join('\n')
});

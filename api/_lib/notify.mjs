// نص إيميل «تسجيل جديد» — بيتبني على الخادم من حقول متنظّفة (نص عادي، مفيش HTML)
const clip = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

const PLANS = ['Free', 'Basic', 'Pro', 'Elite VIP', 'Elite'];

/** يتحقق من الحقول ويرجّع نسخة نضيفة أو null */
export const sanitizeRegistration = raw => {
  if (!raw || typeof raw !== 'object') return null;
  const r = {
    nameAr: clip(raw.nameAr, 120),
    nameEn: clip(raw.nameEn, 120),
    gender: raw.gender === 'female' ? 'أنثى / Female' : raw.gender === 'male' ? 'ذكر / Male' : '',
    phone: clip(raw.phone, 20),
    email: clip(raw.email, 200).toLowerCase(),
    stageLabel: clip(raw.stageLabel, 200),
    pathLabel: clip(raw.pathLabel, 400),
    hours: Number(raw.hours),
    plan: PLANS.includes(raw.plan) ? raw.plan : '',
    months: Number(raw.months) || 0,
    price: Number(raw.price) || 0
  };
  if (!r.nameAr || !r.nameEn || !r.email.includes('@') || !/^\+?\d{10,15}$/.test(r.phone)) return null;
  if (!Number.isFinite(r.hours) || r.hours < 1 || r.hours > 10) return null;
  if (!r.plan) return null;
  return r;
};

export const buildRegistrationEmail = r => ({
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

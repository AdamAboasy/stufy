/**
 * التحقق من الإيميل والتليفون — مركزي لكل الشاشات (والسيرفر كمان).
 * ============================================================
 * أي حد بيدخل إيميل أو رقم تليفون (طالب، ولي أمر، مدرس، أدمن) لازم
 * نتأكد إنه مكتوب صح **قبل** ما نقبله:
 *  - إيميل غلط = الحساب مش بيوصله ولا رسالة (أهم رسالة في المنصة كلها).
 *  - رقم غلط = زرار الواتساب بيفتح محادثة حد تاني خالص.
 *
 * القواعد:
 *  - **الإيميل**: شكل كامل (اسم@نطاق.امتداد) + النطاق لازم يكون حروف مش
 *    أرقام + كشف الغلط المشهور (gmial.com → gmail.com) مع **اقتراح
 *    تصحيح بضغطة**. الغلط المشهور بيتconsider خطأ (مش مجرد تنبيه) عشان
 *    الإيميل الغلط مينفعش يتفرّط فيه.
 *  - **التليفون**: مصر أولاً (010/011/012/015 + ٨ أرقام، أو 0020/‎+20)
 *    وكمان أي رقم دولي (‎+CC…) — وكله أرقام بس، والأرقام العربية
 *    (٠١٢…) بتتحول لاتينية قبل الفحص.
 *
 * الوحدة دي **منطق نقي** (مفيش React ولا Firebase) عشان تتختبر لوحدها،
 * والسيرفر بستورد نفس الملف فيفصل بينacceptable وقواعدنا واحد.
 */

/** أرقام عربية مشرقية (٠١٢٣) وفارسية (۰۱۲۳) — بتتكتب كتير على موبايلات مصر */
const DIGIT_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9'
};

/** تحويل الأرقام العربية/الفارسية لأرقام لاتينية (٠١٢ → 012) */
export const toLatinDigits = (v: string): string =>
  String(v ?? '').replace(/[٠-٩۰-۹]/g, ch => DIGIT_MAP[ch] ?? ch);

/* ------------------------------------------------------------------ */
/*  الإيميل                                                            */
/* ------------------------------------------------------------------ */

/** سبب رفض الإيميل — `null` يعني الإيميل مظبوط */
export type EmailIssue = 'empty' | 'format' | 'domain' | 'typo';

const EMAIL_LOCAL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$/;
const DOMAIN_LABEL_RE = /^[a-z0-9-]+$/;
const TLD_RE = /^[a-z]{2,24}$/;

/** نطاقات مشهورة الناس بتغلط فيها — والنطاق الصح المقترح */
const DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmaill.com': 'gmail.com',
  'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmil.com': 'gmail.com',
  'gmai.co': 'gmail.com', 'gmial.co': 'gmail.com', 'gmaill.co': 'gmail.com',
  'gmai.con': 'gmail.com', 'gmial.con': 'gmail.com',
  'gmail.cm': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.vom': 'gmail.com',
  'gmail.cmo': 'gmail.com', 'gmail.coom': 'gmail.com', 'gmail.ocm': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmaill.com': 'hotmail.com',
  'hotmil.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmail.cm': 'hotmail.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahho.com': 'yahoo.com',
  'yahoi.com': 'yahoo.com', 'yahoo.cm': 'yahoo.com', 'yahoo.con': 'yahoo.com',
  'outloook.com': 'outlook.com', 'outlok.com': 'outlook.com', 'outllok.com': 'outlook.com',
  'outook.com': 'outlook.com', 'outlook.co': 'outlook.com',
  'icloud.co': 'icloud.com', 'iclould.com': 'icloud.com', 'iclould.co': 'icloud.com',
  'yandex.ru.com': 'yandex.ru', 'proton.m': 'proton.me', 'protonmai.com': 'protonmail.com'
};

/** امتدادات مقلوبة/ناقصة — الامتداد الصح المقترح */
const TLD_TYPOS: Record<string, string> = {
  cmo: 'com', coom: 'com', ocm: 'com', vom: 'com', cim: 'com', xom: 'com', comm: 'com',
  nte: 'net', ney: 'net', ogr: 'org', rog: 'org', orgg: 'org'
};

/**
 * مزودين معروفين — لو اسم النطاق قريب منهم نعتبره غلط كتابة.
 * (الأسماء القصيرة زي «mail» اتشالت: «gmail» على بعد حرف واحد منها، وده
 * هيبقى إنذار غلط على إيميل صحيح.)
 */
const PROVIDERS = [
  'gmail', 'hotmail', 'yahoo', 'outlook', 'icloud', 'protonmail', 'proton',
  'yandex', 'zoho', 'fastmail', 'tutanota', 'gmx', 'livecom'
];

/** مسافة تعديل (Levenshtein) — بتقف عند الحدّ عشان السرعة */
const editDistance = (a: string, b: string, max = 1): number => {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(row[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      row.push(value);
      if (value < best) best = value;
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
};

/** الإيميل بعد التنضيف (trim + حروف صغيرة) — الشكل اللي بنخزنه */
export const normalizeEmail = (v: string): string =>
  String(v ?? '').trim().toLowerCase();

/**
 * اقتراح تصحيح للإيميل لو الغلط واضح (نطاق مشهور مقلوب/ناقص).
 * بيرجع الإيميل المصحّح كامل، أو `null` لو مفيش اقتراح.
 */
export const emailTypoSuggestion = (raw: string): string | null => {
  const value = normalizeEmail(raw);
  if (!value || !value.includes('@')) return null;
  // الاقتراح لازم يكون مختلف عن المكتوب — وإلا مفيش اقتراح
  const different = (candidate: string): string | null =>
    candidate === value ? null : candidate;
  const at = value.lastIndexOf('@');
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (!local || !domain) return null;

  // ١) نطاق مشهور مغلوط
  const known = DOMAIN_TYPOS[domain];
  if (known) return different(`${local}@${known}`);

  // ٢) امتداد مقلوب/ناقص
  const labels = domain.split('.');
  const tld = labels[labels.length - 1];
  const fixedTld = TLD_TYPOS[tld];
  if (fixedTld) {
    const rebuilt = [...labels.slice(0, -1), fixedTld].join('.');
    return different(`${local}@${rebuilt}`);
  }

  // ٣) اسم النطاق قريب من مزود معروف (.com / .net / .org بس — عشان ما
  //    ن flagّش نطاقات حقيقية زي gmail.co)
  if (labels.length === 2 && ['com', 'net', 'org'].includes(tld)) {
    const sld = labels[0];
    // ٦ حروف أو أكتر: الأسماء القصيرة قريبة من غيرها، ومن غير الشرط ده
    // هننبه على إيميل صحيح
    if (sld.length >= 6) {
      for (const provider of PROVIDERS) {
        if (sld === provider) continue;
        if (editDistance(sld, provider, 1) <= 1) return different(`${local}@${provider}.${tld}`);
      }
    }
  }
  return null;
};

/** سبب رفض الإيميل — `null` يعني الإيميل مظبوط ١٠٠٪ */
export const emailIssue = (raw: string): EmailIssue | null => {
  const value = String(raw ?? '').trim();
  if (!value) return 'empty';
  if (/\s/.test(value)) return 'format';

  const parts = value.split('@');
  if (parts.length !== 2) return 'format';
  const [local, domainRaw] = parts;
  const domain = domainRaw.toLowerCase();

  if (!local || local.length > 64) return 'format';
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return 'format';
  if (!EMAIL_LOCAL_RE.test(local)) return 'format';

  if (!domain) return 'format';
  if (domain.length > 253) return 'domain';
  const labels = domain.split('.');
  if (labels.length < 2) return 'domain';
  for (const label of labels) {
    if (!label || label.length > 63) return 'domain';
    if (!DOMAIN_LABEL_RE.test(label)) return 'domain';
    if (label.startsWith('-') || label.endsWith('-')) return 'domain';
  }
  const tld = labels[labels.length - 1];
  if (!TLD_RE.test(tld)) return 'domain';

  if (emailTypoSuggestion(value)) return 'typo';
  return null;
};

/** الإيميل صحيح؟ (true = مفيش أي مشكلة) */
export const isValidEmail = (v: string): boolean => emailIssue(v) === null;

/* ------------------------------------------------------------------ */
/*  التليفون                                                           */
/* ------------------------------------------------------------------ */

/** سبب رفض رقم التليفون — `null` يعني الرقم مظبوط */
export type PhoneIssue = 'empty' | 'format' | 'length' | 'prefix';

/**
 * تنظيف الرقم: أرقام عربية → لاتينية، مسافات وشرطات ونقاط تشال،
 * و‎00 في الأول بتتحول لـ‎+ (0020… = ‎+20…).
 */
export const cleanPhone = (v: string): string =>
  toLatinDigits(String(v ?? '')).replace(/[\s\-().]/g, '');
export const normalizePhone = (v: string): string => {
  const cleaned = toLatinDigits(String(v ?? '')).replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('00')) return `+${cleaned.slice(2)}`;
  return cleaned;
};

/**
 * فحص الرقم:
 *  - مصر: 010/011/012/015 + ٨ أرقام (١١ رقم) · أرضي 02/03 + ٧–٨ أرقام
 *  - دولي: ‎+CC… (٨–١٥ رقم) أو نفس الشكل من غير ‎+ (0020… بيتحول لـ‎+20)
 */
export const phoneIssue = (raw: string): PhoneIssue | null => {
  const value = normalizePhone(raw);
  if (!value) return 'empty';
  if (!/^\+?\d+$/.test(value)) return 'format';

  const digits = value.replace(/^\+/, '');

  if (value.startsWith('+')) {
    if (digits.length < 8 || digits.length > 15) return 'length';
    if (digits.startsWith('0')) return 'prefix';
    return null;
  }

  if (digits.startsWith('0')) {
    if (/^01[0-5]\d{8}$/.test(digits)) return null;          // موبايل مصر
    if (/^01\d{9}$/.test(digits)) return 'prefix';            // طول صح وبادئة غلط
    if (/^01/.test(digits)) return 'length';                  // ناقص/زيادة
    if (/^0[23]\d{7,8}$/.test(digits)) return null;           // أرضي (قاهرة/إسكندرية)
    if (/^0[23]/.test(digits)) return 'length';
    return 'prefix';                                           // 07… / 045…
  }

  // من غير + ومن غير 0: كود دولة (20 لمصر) أو رقم دولي ناقص علامة +
  if (digits.length < 8 || digits.length > 15) return 'length';
  return null;
};

/** الرقم صحيح؟ (true = مفيش أي مشكلة) */
export const isValidPhone = (v: string): boolean => phoneIssue(v) === null;

/* ------------------------------------------------------------------ */
/*  رسائل الخطأ                                                        */
/* ------------------------------------------------------------------ */

export type ContactField = 'email' | 'phone';
export type ContactIssue = EmailIssue | PhoneIssue;

/** نصوص الخطأ — العربي هو الأساس (الإنجليزي ترجمة) */
export const CONTACT_ERROR_TEXT: Record<ContactIssue, { ar: string; en: string }> = {
  empty: { ar: 'الحقل ده فاضي.', en: 'This field is empty.' },
  format: { ar: 'الشكل مش مظبوط.', en: 'The format looks wrong.' },
  domain: { ar: 'ناقص نطاق الإيميل — لازم يكون زي example.com.', en: 'Missing email domain — it must look like example.com.' },
  typo: { ar: 'الإيميل مكتوب بشكل غلط.', en: 'That email looks like a typo.' },
  length: { ar: 'الرقم ناقص أو زيادة.', en: 'The number is too short or too long.' },
  prefix: { ar: 'البادئة غلط.', en: 'The prefix is not valid.' }
};

/**
 * رسالة الخطأ جاهزة للعرض (عربي/إنجليزي) + **اقتراح التصحيح** لو
 * الإيميل فيه غلط مشهور.
 */
export const contactError = (
  issue: ContactIssue | null,
  field: ContactField,
  isArabic: boolean,
  value = ''
): { text: string; suggestion: string | null } => {
  const t = (code: ContactIssue): string =>
    isArabic ? CONTACT_ERROR_TEXT[code].ar : CONTACT_ERROR_TEXT[code].en;
  if (!issue) {
    return {
      text: isArabic
        ? (field === 'email' ? 'الإيميل مش مظبوط.' : 'رقم التليفون مش مظبوط.')
        : (field === 'email' ? 'That email is not valid.' : 'That phone number is not valid.'),
      suggestion: null
    };
  }
  if (issue === 'empty') {
    return {
      text: isArabic
        ? (field === 'email' ? 'اكتب البريد الإلكتروني.' : 'اكتب رقم التليفون.')
        : (field === 'email' ? 'Enter your email address.' : 'Enter your phone number.'),
      suggestion: null
    };
  }
  if (issue === 'format' && field === 'email') {
    return {
      text: isArabic
        ? 'صيغة الإيميل مش مظبوطة — اتأكد من @ ومن النطاق (مثال: name@example.com).'
        : 'The email format is off — check the @ and the domain (e.g. name@example.com).',
      suggestion: null
    };
  }
  if (issue === 'format' && field === 'phone') {
    return {
      text: isArabic
        ? 'رقم التليفون فيه حروف أو رموز غريبة — اكتبه أرقام بس (مثال: 01012345678).'
        : 'The phone number has letters or odd symbols — digits only (e.g. 01012345678).',
      suggestion: null
    };
  }
  if (issue === 'length' && field === 'phone') {
    return {
      text: isArabic
        ? 'رقم التليفون ناقص (المصري ١١ رقم: 01012345678، والدولي من ٨ لـ ١٥ رقم).'
        : 'The phone number is too short (Egyptian: 11 digits — 01012345678; international: 8–15).',
      suggestion: null
    };
  }
  if (issue === 'prefix' && field === 'phone') {
    return {
      text: isArabic
        ? 'رقم التليفون المصري لازم يبدأ بـ 010 أو 011 أو 012 أو 015 (أو اكتبه دولي من غير +20).'
        : 'An Egyptian mobile must start with 010, 011, 012 or 015 (or write it internationally without +20).',
      suggestion: null
    };
  }
  if (issue === 'typo' && field === 'email') {
    const suggestion = emailTypoSuggestion(value);
    return {
      text: isArabic
        ? (suggestion ? `الإيميل مكتوب «${value.trim()}» — تقصد ${suggestion}؟` : 'الإيميل مكتوب بشكل غلط.')
        : (suggestion ? `That email is written as “${value.trim()}” — did you mean ${suggestion}?` : 'That email looks like a typo.'),
      suggestion
    };
  }
  return { text: t(issue), suggestion: null };
};

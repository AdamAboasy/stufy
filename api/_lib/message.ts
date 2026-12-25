// تنظيف وبناء نصوص «رسالة من الأدمن» (طالب أو ولي أمر) — نص عادي وبنيان HTML
// كله بيتعمل هنا على السيرفر: العميل بيبعت نص خام بس، والتنسيق والحدود
// (1..2000 حرف + قصّ محارف التحكم) بتتسجّل مرة واحدة وتشتغل في الاختبارات.

import { isValidEmail } from '../../src/lib/contact.ts';

/**
 * بيقصف محارف التحكم من النص: tab (9) و newline (10) مسموحين (الرسالة
 * سطور)، وأي كود أصغر من 32 غيرهم (محارف مسيطرة) و127 (DEL) بينشالوا،
 * وزيهم محارف توجيه الاتجاه (U+202A–202E وU+2066–2069) اللي تقدر
 * تقلب شكل النص معروضًا (spoofing) — مبني على الأكواد مباشرةً عشان
 * الملف يفضل نص نظيف من غير escapes.
 */
const isStripped = (code: number): boolean => {
  if (code === 9 || code === 10) return false; // tab + newline مسموحين
  if (code < 32 || code === 127) return true; // محارف تحكم C0 + DEL
  if (code >= 0x202a && code <= 0x202e) return true; // توجيهات LRE/RLE/RLO…
  if (code >= 0x2066 && code <= 0x2069) return true; // معزولات اتجاهية
  return false;
};

const stripControls = (value: string): string =>
  Array.from(value, ch => (isStripped(ch.charCodeAt(0)) ? '' : ch)).join('');

/** نص الرسالة بعد التنظيف، أو null لو فاضي أو أطول من 2000 حرف */
export const sanitizeMessage = (raw: unknown): string | null => {
  const text = stripControls(String(raw ?? '')).trim();
  if (!text || text.length > 2000) return null;
  return text;
};

/** اتجاه الرسالة: «لمن» — قيم مغلقة، أي حاجة تانية → null */
export const sanitizeTo = (raw: unknown): 'student' | 'parent' | null =>
  raw === 'student' || raw === 'parent' ? raw : null;

/** إيميل مقبول (شكل بس — المصدر الحقيقي للمستلم هو قاعدة البيانات) */
export const isEmail = (raw: unknown): boolean => {
  const s = String(raw ?? '').trim();
  return s.length > 3 && s.length <= 254 && isValidEmail(s);
};

/** ترميز أي نص داخل HTML (نفس أسلوب send-activation-code) */
export const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);

export interface OutgoingMessage {
  subject: string;
  text: string;
  html: string;
}

/** نوع الرسالة (بيختاره الأدمن في الواجهة) — العنوان في صندوق الوارد منه */
export type MessageKind =
  | 'welcome'
  | 'follow_up'
  | 'not_started'
  | 'parent_welcome'
  | 'parent_follow_up'
  | 'parent_warning'
  | 'parent_plans'
  | 'parent_renewal';

const KIND_SUBJECTS: Record<MessageKind, string> = {
  welcome: 'رسالة ترحيب من SSP',
  follow_up: 'متابعة من SSP',
  not_started: 'ابدأ خطتك في SSP',
  parent_welcome: 'أهلاً بيك في SSP — لولي الأمر',
  parent_follow_up: 'متابعة الطالب من SSP',
  parent_warning: 'تنبيه لولي الأمر من SSP',
  parent_plans: 'عروض باقات SSP',
  parent_renewal: 'تجديد اشتراك SSP'
};

const KINDS: readonly MessageKind[] = [
  'welcome',
  'follow_up',
  'not_started',
  'parent_welcome',
  'parent_follow_up',
  'parent_warning',
  'parent_plans',
  'parent_renewal'
];

/** قيم مغلقة — أي حاجة تانية بتترجع لعنوان عام */
export const isMessageKind = (raw: unknown): raw is MessageKind =>
  typeof raw === 'string' && (KINDS as readonly string[]).includes(raw);

export const messageSubject = (kind: unknown): string =>
  isMessageKind(kind) ? KIND_SUBJECTS[kind] : 'رسالة من فريق SSP';

const FOOTER_AR = '— فريق SSP';
const FOOTER_EN = '— The SSP Team';

/** رسالة الأدمن للطالب نفسه */
export const buildStudentMessage = (
  studentName: string,
  message: string,
  kind?: unknown
): OutgoingMessage => {
  const name = studentName.trim().slice(0, 120);
  const greeting = name ? `أهلاً ${name}،` : 'أهلاً بك،';
  return {
    subject: messageSubject(kind),
    text: [greeting, '', message, '', `${FOOTER_AR} | ${FOOTER_EN}`].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8">',
      `<p>${escapeHtml(greeting)}</p>`,
      `<p>${escapeHtml(message).replace(/\n/g, '<br/>')}</p>`,
      `<p style="color:#64748b;font-size:13px">${FOOTER_AR} | ${FOOTER_EN}</p>`,
      '</div>'
    ].join('')
  };
};

/** رسالة الأدمن لولي الأمر (لمشتركي باقة «بطل» بس — الشرط بيتطبق قبل هنا) */
export const buildParentMessage = (message: string, kind?: unknown): OutgoingMessage => ({
  subject: messageSubject(kind),
  text: ['عزيزي ولي الأمر،', '', message, '', `${FOOTER_AR} | ${FOOTER_EN}`].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8">',
    '<p>عزيزي ولي الأمر،</p>',
    `<p>${escapeHtml(message).replace(/\n/g, '<br/>')}</p>`,
    `<p style="color:#64748b;font-size:13px">${FOOTER_AR} | ${FOOTER_EN}</p>`,
    '</div>'
  ].join('')
});

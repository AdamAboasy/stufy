/**
 * روابط واتساب مباشرة لرقم معيّن — الواتساب بيفتح المحادثة بنص جاهز
 * (من غير ما حد يكتبه). الرقم بيتطهر للصيغة الدولية بمصر افتراضيًا:
 * 010… → 2010…، و+20/0020 زي ما هي.
 *
 * `cleanPhone` من registration بيعمل نفس تنظيف حفظ التسجيل: أرقام عربية
 * (٠١٢…) بتصبح لاتينية والمسافات/الشرطات بتشال — عشان رقم اتكتب بإيد
 * (أو اتعمله edit من الأدمن) مايقفلش زرار الواتساب بصمت.
 */
import { cleanPhone } from './registration';

/** أرقام مصرية بادئة بصفر (01012345678) أو بصيغة دولية → صيغة wa.me */
export const whatsappIntlPhone = (phone: string): string => {
  const digits = cleanPhone(String(phone ?? '')).replace(/[^\d]/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  // موبايل مصري من غير الصفر (10 أرقام بادئة بـ1) — الشكل القياسى بعد قص الصفر
  if (digits.startsWith('1') && digits.length === 10) return `20${digits}`;
  return digits;
};

/** wa.me بنبني رابط المحادثة + النص الجاهز (يُفتح في تبويب جديد) */
export const whatsappChatUrl = (phone: string, text: string): string =>
  `https://wa.me/${whatsappIntlPhone(phone)}?text=${encodeURIComponent(text)}`;

/** الرقم صالح لفتح محادثة؟ (بعد التطبيع لسه فيه أرقام كافية) */
export const whatsappCanChat = (phone: string): boolean =>
  whatsappIntlPhone(phone).length >= 10;

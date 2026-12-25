import React, { useState } from 'react';
import { useModalEscape } from '../../lib/useModalEscape';
import { Student } from '../../types';
import { Button, buttonClass } from '../ui/button';
import { X, Mail, MessageCircle, Send, Users, Dices } from 'lucide-react';
import { getCurrentIdToken } from '../../lib/authService';
import { sendStudentMessage } from '../../lib/adminMessageApi';
import { whatsappChatUrl, whatsappCanChat, whatsappIntlPhone } from '../../lib/whatsapp';
import {
  MESSAGE_TYPE_OPTIONS,
  PARENT_MESSAGE_TYPE_OPTIONS,
  typeLabel,
  suggestMessageType,
  suggestParentMessageType,
  messageContextFrom,
  buildMessage,
  pickVariantId,
  isGeneratedMessage,
  type MessageTemplateType,
  type MessageGender
} from '../../lib/messageTemplates';

interface SendMessageModalProps {
  student: Student;
  isOpen: boolean;
  isArabic: boolean;
  onClose: () => void;
}

type SendState = 'idle' | 'sending' | 'sent';

/** مسودة رسالة لطرف واحد (طالب أو ولي الأمر) — لكل طرف نوع ونص لوحده */
interface Draft {
  kind: MessageTemplateType;
  variantId: number;
  message: string;
}

const errorText = (code: string, isArabic: boolean): string => {
  const ar: Record<string, string> = {
    empty: 'اكتب نص الرسالة الأول.',
    'no-phone': 'مافيش رقم صالح لفتح واتساب لهذا المستلم.',
    session: 'الجلسة خلصت — ادخل من جديد وحاول.',
    'not-elite': 'الرسالة لولي الأمر متاحة لمشتركي باقة «بطل» بس.',
    'no-parent': 'مافيش دعوة ولي أمر سارية لهذا الطالب.',
    'student-not-found': 'ملف الطالب مش موجود.',
    'no-email': 'مافيش إيميل مسجّل لهذا المستلم.',
    'email-not-configured': 'الإرسال بالإيميل غير مهيأ على الخادم.',
    'email-failed': 'فشل إرسال الإيميل — جرّب مرة تانية.',
    network: 'تعذر الوصول للخادم — تحقق من النت.'
  };
  const en: Record<string, string> = {
    empty: 'Write the message first.',
    'no-phone': 'No valid phone number for this recipient.',
    session: 'Session expired — sign in again.',
    'not-elite': 'Messaging the guardian is for Batal plan subscribers only.',
    'no-parent': 'No active guardian invite for this student.',
    'student-not-found': 'Student file not found.',
    'no-email': 'No email on file for this recipient.',
    'email-not-configured': 'Email sending is not configured on the server.',
    'email-failed': 'Failed to send the email — try again.',
    network: 'Cannot reach the server — check your connection.'
  };
  const table = isArabic ? ar : en;
  return table[code] || (isArabic ? `فشل الإرسال (${code})` : `Send failed (${code})`);
};

/** زرار قناة — مكوّن مستوى ملف عشان مايتعاود بناؤه مع كل حرف في النص */
const ChannelButton: React.FC<{
  channel: 'email' | 'whatsapp';
  label: string;
  disabled?: boolean;
  busy?: boolean;
  disabledTitle?: string;
  /** للواتساب: لينك <a> حقيقي — المتصفح مايمنعهوش أبدًا (window.open كان ممكن يتسد بصمت) */
  href?: string;
  onClick: () => void;
}> = ({ channel, label, disabled, busy, disabledTitle, href, onClick }) => {
  const icon = channel === 'email'
    ? <Mail aria-hidden="true" className="w-4 h-4" />
    : <MessageCircle aria-hidden="true" className="w-4 h-4" />;
  if (channel === 'whatsapp' && href && !disabled && !busy) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass('secondary', 'md', 'flex-1')}
      >
        {icon}
        <span>{label}</span>
      </a>
    );
  }
  return (
    <Button
      variant={channel === 'email' ? 'primary' : 'secondary'}
      disabled={disabled || busy}
      onClick={onClick}
      className="flex-1"
      title={disabled ? disabledTitle : undefined}
    >
      {icon}
      <span>{label}</span>
    </Button>
  );
};

/** بطاقة مستلم (اسم + بيانات تواصل + أزرار القنوات) — مستوى ملف */
const RecipientCard: React.FC<{
  title: string;
  lines: Array<{ value: string; ltr?: boolean }>;
  children: React.ReactNode;
  missing?: string;
  /** تنبيه تحت البيانات (رقم ناقص مثلًا) */
  note?: string;
  /** سطر صغير wa.me/… لإظهار الرقم النهائي اللي هيفتح بيه */
  waLine?: string;
}> = ({ title, lines, children, missing, note, waLine }) => (
  <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4">
    <div className="flex items-center gap-2 mb-2">
      <Users aria-hidden="true" className="w-4 h-4 text-slate-500" />
      <span className="text-sm font-black text-slate-700">{title}</span>
    </div>
    {missing ? (
      <p className="text-xs text-slate-500 mb-1">{missing}</p>
    ) : (
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 mb-1">
        {lines.map((line, i) => (
          <span key={`${i}-${line.value}`} dir={line.ltr ? 'ltr' : undefined} className="font-mono">
            {line.value || '—'}
          </span>
        ))}
      </div>
    )}
    {waLine && (
      <div className="text-[11px] text-slate-400 font-mono mb-2" dir="ltr">{waLine}</div>
    )}
    {note && (
      <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 mb-2">
        {note}
      </p>
    )}
    <div className="flex gap-2">{children}</div>
  </div>
);

/**
 * زرار «إرسال رسالة» من شاشة ملف الطالب: نص واحد بيتكتب مرة، وأربعة قنوات —
 * الطالب (إيميل/واتساب) دائمًا، ولي الأمر (إيميل/واتساب) لمشتركي «بطل» بس.
 * الإيميل بيمرّ على السيرفر (يتحقق من الدور ويقرا المستلم من القاعدة)،
 * والواتساب بيفتح wa.me بنص جاهز — مش بيتبعت من عندنا أي رسالة تلقائية.
 */
export const SendMessageModal: React.FC<SendMessageModalProps> = ({
  student,
  isOpen,
  isArabic,
  onClose
}) => {
  useModalEscape(isOpen, onClose);
  // اقتراحان من حالة الطالب: واحد لرسالته هو (تسجيل حديث/لم يبدأ/نشاط وقف)
  // وواحد لرسالة ولي الأمر (تحذير/تجديد/عرض باقات) — كل طرف ليه مسودته
  const suggestion = suggestMessageType(student);
  const parentSuggestion = suggestParentMessageType(student);
  const [gender, setGender] = useState<MessageGender>(
    student.gender === 'female' ? 'female' : 'male'
  );
  // شريط المرسل: «الطالب» و«ولي الأمر» — كل واحد بنصه وقوالبه الخاصة
  const [active, setActive] = useState<'student' | 'parent'>('student');
  // سياق الرسالة: الاسم + جنس الطالب + مستواه (مرحلة/نسبة خطة/أقوى مادة)
  const ctx = messageContextFrom(student, gender);
  const [drafts, setDrafts] = useState<Record<'student' | 'parent', Draft>>(() => {
    const sVar = pickVariantId(suggestion.type);
    const pVar = pickVariantId(parentSuggestion.type);
    return {
      student: {
        kind: suggestion.type,
        variantId: sVar,
        message: buildMessage(suggestion.type, sVar, ctx)
      },
      parent: {
        kind: parentSuggestion.type,
        variantId: pVar,
        message: buildMessage(parentSuggestion.type, pVar, ctx)
      }
    };
  });
  const [state, setState] = useState<SendState>('idle');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const draft = drafts[active];
  const activeSuggestion = active === 'student' ? suggestion : parentSuggestion;
  const options = active === 'student' ? MESSAGE_TYPE_OPTIONS : PARENT_MESSAGE_TYPE_OPTIONS;
  const patchDraft = (patch: Partial<Draft>): void =>
    setDrafts(d => ({ ...d, [active]: { ...d[active], ...patch } }));
  const invite = student.parentInvite ?? null;
  const isElite = student.subscriptionPlan === 'Elite';
  const parentAvailable = isElite && !!invite && invite.status !== 'revoked';
  const studentPhone = student.phoneNumber || '';
  const parentPhone = invite?.phone || '';

  const resetStatus = () => {
    setState('idle');
    setError(null);
  };

  // النص لسه منقول من القوالب (أو فاضي)؟ ⇒ نبدّله. الأدمن عدّله بإيده ⇒
  // نسيبه ويختار النوع (العنوان) بس — مانمسحش كلامه أبدًا.
  const pickType = (type: MessageTemplateType): void => {
    const id = pickVariantId(type);
    patchDraft({
      kind: type,
      variantId: id,
      message: isGeneratedMessage(draft.message, ctx) ? buildMessage(type, id, ctx) : draft.message
    });
    resetStatus();
  };

  // «رسالة تانية 🔄»: نص مختلف لنوعه الحالي — إرادة صريحة فبيبدّل حتى لو
  // الأدمن عدّل النص (الزرار بعيد عن الصندوق وفيه توضيح في الـtitle)
  const regenerate = (): void => {
    const id = pickVariantId(draft.kind, draft.variantId);
    patchDraft({ variantId: id, message: buildMessage(draft.kind, id, ctx) });
    resetStatus();
  };

  // مذكر/مؤنث (جنس الطالب — بيوصل لولي الأمر كـ«ابنك/بنتك»): النصوص
  // اللي لسه من القوالب بتتعاد بالجنس الجديد في المسودتين مع بعض
  const pickGender = (next: MessageGender): void => {
    if (next === gender) return;
    const nextCtx = messageContextFrom(student, next);
    setDrafts(d => {
      const out = { ...d };
      for (const key of ['student', 'parent'] as const) {
        const cur = out[key];
        if (isGeneratedMessage(cur.message, ctx)) {
          out[key] = { ...cur, message: buildMessage(cur.kind, cur.variantId, nextCtx) };
        }
      }
      return out;
    });
    setGender(next);
    resetStatus();
  };

  const sendEmail = async (to: 'student' | 'parent') => {
    // كل زرار بيبعت مسودته هو (نص الطالب للي الأمر والعكس مش ممكن يتسافت)
    const target = drafts[to];
    const body = target.message.trim();
    if (!body) {
      setError('empty');
      return;
    }
    setState('sending');
    setError(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) {
        setError('session');
        setState('idle');
        return;
      }
      const result = await sendStudentMessage(token, {
        studentId: student.id,
        to,
        message: body,
        kind: target.kind
      });
      if (result.ok) {
        setState('sent');
      } else {
        setError(result.error || 'email-failed');
        setState('idle');
      }
    } catch {
      setError('network');
      setState('idle');
    }
  };

  const openWhatsApp = (phone: string, which: 'student' | 'parent') => {
    const body = drafts[which].message.trim();
    if (!body) {
      setError('empty');
      return;
    }
    if (!whatsappCanChat(phone)) {
      setError('no-phone');
      return;
    }
    setError(null);
    setState('idle');
    window.open(whatsappChatUrl(phone, body), '_blank', 'noopener,noreferrer');
  };

  const disabledTitle = isArabic ? 'مافيش بيانات تواصل كافية' : 'Missing contact info';
  // لينك الواتساب بيتحدّث مع كل حرف في النص — ولما النص فاضي الزرار بيرجّع
  // رسالة «اكتب النص الأول» بدل ما يفتح محادثة فاضية
  const waHref = (phone: string, which: 'student' | 'parent'): string | undefined => {
    const body = drafts[which].message.trim();
    return body && whatsappCanChat(phone) ? whatsappChatUrl(phone, body) : undefined;
  };
  const waLineOf = (phone: string): string | undefined =>
    whatsappCanChat(phone) ? `wa.me/${whatsappIntlPhone(phone)}` : undefined;

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-slate-900/30 backdrop-blur-sm flex items-start justify-center p-2 sm:p-4 md:p-6 animate-in fade-in duration-150">
      <div className="panel relative w-full max-w-lg rounded-3xl border border-slate-200 shadow-xl bg-surface mt-8">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 p-4 border-b border-slate-200 bg-slate-50/60 rounded-t-3xl">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900">
              {isArabic ? 'إرسال رسالة' : 'Send Message'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {active === 'parent'
                ? isArabic
                  ? `إلى: ولي الأمر — ${student.fullNameAr || student.fullName}`
                  : `To: guardian of ${student.fullName}`
                : isArabic
                  ? `إلى: ${student.fullNameAr || student.fullName}`
                  : `To: ${student.fullName}`}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={isArabic ? 'إغلاق' : 'Close'}>
            <X aria-hidden="true" className="w-4 h-4" />
          </Button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          {/* المرسل: الطالب دايمًا، ولي الأمر لما تكون الدعوة سارية */}
          {parentAvailable && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500">
                {isArabic ? 'لمن:' : 'To:'}
              </span>
              <div className="flex rounded-xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setActive('student');
                    resetStatus();
                  }}
                  aria-pressed={active === 'student'}
                  className={`min-h-[44px] px-3 text-xs font-bold transition-colors ${
                    active === 'student'
                      ? 'bg-brand-blue text-white'
                      : 'bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {isArabic ? 'الطالب' : 'Student'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActive('parent');
                    resetStatus();
                  }}
                  aria-pressed={active === 'parent'}
                  className={`min-h-[44px] px-3 text-xs font-bold transition-colors ${
                    active === 'parent'
                      ? 'bg-brand-blue text-white'
                      : 'bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {isArabic ? 'ولي الأمر' : 'Guardian'}
                </button>
              </div>
            </div>
          )}

          {/* نوع الرسالة + المذكر/المؤنث + إعادة التوليد + الاقتراح الذكي */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <span className="text-sm font-bold text-slate-700">
                {isArabic ? 'نوع الرسالة' : 'Message type'}
              </span>
              <div className="flex items-center gap-1.5">
                {/* مذكر/مؤنث — مأخوذ من ملف الطالب وقابل للتبديل */}
                <div className="flex rounded-xl border border-slate-200 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => pickGender('male')}
                    aria-pressed={gender === 'male'}
                    className={`min-h-[44px] px-3 text-xs font-bold transition-colors ${
                      gender === 'male'
                        ? 'bg-brand-blue text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {isArabic ? 'ذكر' : 'Male'}
                  </button>
                  <button
                    type="button"
                    onClick={() => pickGender('female')}
                    aria-pressed={gender === 'female'}
                    className={`min-h-[44px] px-3 text-xs font-bold transition-colors ${
                      gender === 'female'
                        ? 'bg-brand-blue text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {isArabic ? 'أنثى' : 'Female'}
                  </button>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={regenerate}
                  title={isArabic
                    ? 'يكتب نص تاني لنوع ده (لو عدّلته بإيدك هيتبدّل)'
                    : 'Write another draft for this type'}
                >
                  <Dices aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>{isArabic ? 'رسالة تانية' : 'Another draft'}</span>
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {options.map(t => (
                <Button
                  key={t.type}
                  size="sm"
                  variant={draft.kind === t.type ? 'primary' : 'secondary'}
                  onClick={() => pickType(t.type)}
                  className={draft.kind === t.type ? 'ring-2 ring-brand-blue/40' : ''}
                >
                  {isArabic ? t.labelAr : t.labelEn}
                </Button>
              ))}
            </div>
            <p className="text-[11px] text-slate-600 bg-blue-50 border border-blue-100 rounded-xl px-2.5 py-1.5 mt-2 leading-relaxed">
              💡 {isArabic
                ? active === 'parent'
                  ? `مقترح لولي الأمر: «${typeLabel(activeSuggestion.type, true)}» — ${activeSuggestion.reasonAr}`
                  : `مقترح لهذا الطالب: «${typeLabel(activeSuggestion.type, true)}» — ${activeSuggestion.reasonAr}`
                : active === 'parent'
                  ? `Suggested for the guardian: “${typeLabel(activeSuggestion.type, false)}” — ${activeSuggestion.reasonEn}`
                  : `Suggested for this student: “${typeLabel(activeSuggestion.type, false)}” — ${activeSuggestion.reasonEn}`}
            </p>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1.5" htmlFor="admin-message-body">
              {isArabic ? 'نص الرسالة' : 'Message'}
            </label>
            <textarea
              id="admin-message-body"
              value={draft.message}
              onChange={e => {
                patchDraft({ message: e.target.value });
                if (state === 'sent') resetStatus();
              }}
              rows={5}
              maxLength={2000}
              placeholder={isArabic
                ? active === 'parent'
                  ? 'نص رسالة ولي الأمر هنا… (بتتبعت زي ما هي)'
                  : 'اكتب رسالتك هنا… (بتتبعت زي ما هي)'
                : active === 'parent'
                  ? 'Guardian message here… (sent as-is)'
                  : 'Write your message here… (sent as-is)'}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-blue/40 resize-y"
            />
            <div className="text-[11px] text-slate-400 mt-1 text-left" dir="ltr">{draft.message.length}/2000</div>
          </div>

          {/* الطالب — دائمًا */}
          <RecipientCard
            title={isArabic ? 'الطالب' : 'Student'}
            lines={[
              { value: student.email },
              { value: studentPhone, ltr: true }
            ]}
            waLine={waLineOf(studentPhone)}
            note={!studentPhone
              ? (isArabic
                ? 'مافيش رقم موبايل مسجّل للطالب — افتح «تعديل البيانات» وأضفه عشان الواتساب يشتغل.'
                : 'No mobile number on file — add it via “Edit Student” to enable WhatsApp.')
              : undefined}
          >
            <ChannelButton
              channel="email"
              disabled={!student.email}
              busy={state === 'sending'}
              disabledTitle={disabledTitle}
              onClick={() => void sendEmail('student')}
              label={isArabic ? 'إيميل للطالب' : 'Email student'}
            />
            <ChannelButton
              channel="whatsapp"
              disabled={!whatsappCanChat(studentPhone)}
              busy={state === 'sending'}
              disabledTitle={disabledTitle}
              href={waHref(studentPhone, 'student')}
              onClick={() => openWhatsApp(studentPhone, 'student')}
              label={isArabic ? 'واتساب للطالب' : 'WhatsApp student'}
            />
          </RecipientCard>

          {/* ولي الأمر — باقة «بطل» بس */}
          {isElite ? (
            parentAvailable && invite ? (
              <RecipientCard
                title={isArabic ? 'ولي الأمر' : 'Guardian'}
                lines={[
                  { value: invite.email },
                  { value: parentPhone, ltr: true }
                ]}
                waLine={waLineOf(parentPhone)}
                note={!parentPhone
                  ? (isArabic
                    ? 'مافيش رقم واتساب في دعوة ولي الأمر — الطالب يقدر يضيفه من دعوة ولي الأمر.'
                    : 'No WhatsApp number in the guardian invite — the student can add it there.')
                  : undefined}
              >
                <ChannelButton
                  channel="email"
                  disabled={!invite.email}
                  busy={state === 'sending'}
                  disabledTitle={disabledTitle}
                  onClick={() => void sendEmail('parent')}
                  label={isArabic ? 'إيميل لولي الأمر' : 'Email guardian'}
                />
                <ChannelButton
                  channel="whatsapp"
                  disabled={!whatsappCanChat(parentPhone)}
                  busy={state === 'sending'}
                  disabledTitle={disabledTitle}
                  href={waHref(parentPhone, 'parent')}
                  onClick={() => openWhatsApp(parentPhone, 'parent')}
                  label={isArabic ? 'واتساب لولي الأمر' : 'WhatsApp guardian'}
                />
              </RecipientCard>
            ) : (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-2xl p-3">
                {isArabic
                  ? invite?.status === 'revoked'
                    ? 'دعوة ولي الأمر ملغية — الرسائل لولي الأمر مقفولة.'
                    : 'الطالب في باقة «بطل» بس لسه مافيش دعوة ولي أمر مسجلة.'
                  : invite?.status === 'revoked'
                    ? 'The guardian invite was revoked — guardian messaging is off.'
                    : 'Batal subscriber with no guardian invite on file yet.'}
              </p>
            )
          ) : null}

          {/* Status */}
          {state === 'sent' && (
            <p className="text-sm font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              {isArabic ? 'اتبعت الإيميل ✓' : 'Email sent ✓'}
            </p>
          )}
          {error && (
            <p className="text-sm font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {errorText(error, isArabic)}
            </p>
          )}
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {isArabic
              ? 'الإيميل بيتبعت من الخادم باسم فريق SSP. الواتساب بيفتح محادثة جاهزة عندك — إنت اللي تضغط إرسال.'
              : 'Emails go from the server as the SSP team. WhatsApp opens a ready chat for you — you hit send.'}
          </p>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/40 flex justify-end rounded-b-3xl">
          <Button variant="secondary" onClick={onClose}>
            {isArabic ? 'إغلاق' : 'Close'}
          </Button>
        </div>
      </div>
    </div>
  );
};

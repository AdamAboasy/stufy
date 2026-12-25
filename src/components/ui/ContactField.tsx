import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  contactError,
  emailIssue,
  phoneIssue,
  type ContactField as FieldKind
} from '../../lib/contact';
import { cn } from '../../lib/cn';

/**
 * خانة إيميل/تليفون بتتحقق **أثناء الكتابة** (مش بس عند الإرسال):
 *  - أول ما يسيب الخانة (blur) بيظهر الخطأ تحت الخانة على طول.
 *  - لو الإيميل فيه غلط مشهور (gmial.com) بيقترح التصحيح بضغطة واحدة.
 *  - `aria-invalid` + `role="alert"` عشان قارئ الشاشة يقرأ الخطأ.
 *
 * الأب (الفورم) هو اللي يمنع الإرسال لو الحقل ناقص/غلط — الخانة دي
 * بتعرف النتيجة بس (`emailIssue`/`phoneIssue` من lib/contact).
 */
export interface ContactFieldProps {
  /** نوع الحقل — إيميل ولا تليفون */
  kind: FieldKind;
  id: string;
  label?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  isArabic: boolean;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  /** أيقونة جوّه الخانة (على جنب) */
  icon?: React.ReactNode;
  /** كلاسات إضافية على الـinput نفسه */
  inputClassName?: string;
  /** كلاسات إضافية على الغلاف */
  wrapperClassName?: string;
  dir?: 'ltr' | 'rtl';
  /** تلميح تحت الخانة (بيظهر مع الخطأ) */
  hint?: React.ReactNode;
  /** خطأ من برّه (السيرفر مثلاً) — بيتعرض زي خطأ الحقل */
  externalError?: string | null;
  /** محاولة الإرسال فشلت ⇒ نبيّن الخطأ على طول (مش بعد الـblur) */
  forceError?: boolean;
}

export const ContactField: React.FC<ContactFieldProps> = ({
  kind,
  id,
  label,
  value,
  onChange,
  isArabic,
  placeholder,
  autoComplete,
  required,
  readOnly,
  disabled,
  icon,
  inputClassName = '',
  wrapperClassName = '',
  dir = 'ltr',
  hint,
  externalError,
  forceError = false
}) => {
  const [touched, setTouched] = useState(false);
  const issue = kind === 'email' ? emailIssue(value) : phoneIssue(value);
  // قبل ما يسيب الخانة مفيش خطأ ظاهر (مش زهق)، وبعدها الخطأ بيلاحق الكتابة
  const localError = (touched || forceError) && issue ? contactError(issue, kind, isArabic, value) : null;
  const errorText = externalError ?? localError?.text ?? null;
  const suggestion = localError?.suggestion ?? null;

  return (
    <div className={wrapperClassName}>
      {label ? (
        <label htmlFor={id} className="block text-xs font-semibold text-slate-600 mb-1">
          {label}
        </label>
      ) : null}
      <div className="relative">
        <input
          id={id}
          type={kind === 'email' ? 'email' : 'tel'}
          inputMode={kind === 'email' ? 'email' : 'tel'}
          autoComplete={autoComplete}
          required={required}
          readOnly={readOnly}
          disabled={disabled}
          dir={dir}
          value={value}
          onChange={e => onChange(e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder={placeholder}
          aria-invalid={errorText ? true : undefined}
          aria-describedby={errorText ? `${id}-error` : undefined}
          className={cn(
            'w-full px-4 py-2.5 rounded-xl bg-surface border text-slate-900 text-base sm:text-sm pl-10 rtl:pl-4 rtl:pr-10 focus:outline-none focus:ring-2 focus:ring-brand-blue/30',
            errorText ? 'border-rose-400' : 'border-slate-300 focus:border-brand-blue-dark',
            inputClassName
          )}
        />
        {icon}
      </div>
      {errorText ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-1 text-[11px] leading-relaxed text-rose-700 flex items-start gap-1.5"
        >
          <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span className="flex-1">{errorText}</span>
          {suggestion && (
            <button
              type="button"
              onClick={() => onChange(suggestion)}
              className="shrink-0 min-h-[44px] px-1 underline font-bold whitespace-nowrap"
            >
              {isArabic ? 'صحّحه' : 'Use this'}
            </button>
          )}
        </p>
      ) : (
        hint && <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">{hint}</p>
      )}
    </div>
  );
};

export default ContactField;

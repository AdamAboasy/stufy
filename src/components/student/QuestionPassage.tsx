import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { dirProps } from '../../lib/bidi';

/**
 * نص الفقرة اللي السؤال بيعتمد عليها (فهم المقروء، قواعد من نص، نصوص أدبية).
 * بيتعرض في بلوك منفصل فوق السؤال عشان الطالب يقراه مرة واحدة ويجاوب بعده،
 * مش مدموج في نص السؤال.
 *
 * النص بيبدأ مخفي: الطالب بيدوس «أظهر الفقرة» فيظهر، وبيغلقها تاني لو حب.
 * السبب إن الفقرة الطويلة كانت بتدفع السؤال لتحت الشاشة، والطالب بيدخل عشان
 * يجيب سؤال مش عشان يقرا صفحة.
 */
export function QuestionPassage({
  passage,
  isArabic
}: {
  passage?: string | null;
  isArabic: boolean;
}) {
  const [open, setOpen] = useState(false);
  const text = (passage || '').trim();
  if (!text) return null;
  // مقفولة: شريط رفيع بس، من غير كارت فاضي حواليه
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className="flex min-h-[36px] w-full items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1 text-start text-[11px] font-bold text-brand-blue-dark"
      >
        <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {isArabic ? 'أظهر الفقرة' : 'Show passage'}
      </button>
    );
  }
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-expanded
        className="flex min-h-[28px] w-full items-center gap-1.5 text-start text-[11px] font-bold text-brand-blue-dark"
      >
        <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {isArabic ? 'إخفاء الفقرة' : 'Hide passage'}
      </button>
      <p
        className="mt-1 whitespace-pre-line text-xs leading-loose text-slate-700"
        {...dirProps(text)}
      >
        {text}
      </p>
    </div>
  );
}

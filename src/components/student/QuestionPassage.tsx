import { BookOpen } from 'lucide-react';
import { dirProps } from '../../lib/bidi';

/**
 * نص الفقرة اللي السؤال بيعتمد عليها (فهم المقروء، قواعد من نص، نصوص أدبية).
 * بيتعرض في بلوك منفصل فوق السؤال عشان الطالب يقراه مرة واحدة ويجاوب بعده،
 * مش مدموج في نص السؤال.
 */
export function QuestionPassage({
  passage,
  isArabic
}: {
  passage?: string | null;
  isArabic: boolean;
}) {
  const text = (passage || '').trim();
  if (!text) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
      <p className="mb-1 flex items-center gap-1 text-[10px] font-bold text-slate-500">
        <BookOpen className="h-3 w-3" aria-hidden="true" />
        {isArabic ? 'الفقرة' : 'Passage'}
      </p>
      <p
        className="whitespace-pre-line text-xs leading-loose text-slate-700"
        {...dirProps(text)}
      >
        {text}
      </p>
    </div>
  );
}

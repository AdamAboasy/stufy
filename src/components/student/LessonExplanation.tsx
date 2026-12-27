import React, { useEffect, useState } from 'react';
import { BookOpenText } from 'lucide-react';
import { fetchApprovedExplanation } from '../../lib/lessonExplanationsStore';
import type { LessonExplanation as Explanation } from '../../lib/lessonExplanations';

interface Props {
  isArabic: boolean;
  bookKey: string;
  lessonId: string;
}

/**
 * شرح الدرس المكتوب فوق الأسئلة. بيتحمّل لما الدرس يتفتح (مستند واحد)،
 * وبيظهر بس لو مدرس وافق عليه. من غير شرح موافَق عليه: مفيش حاجة تتعرض،
 * ومفيش مكان فاضي ولا رسالة «قريباً».
 */
export const LessonExplanation: React.FC<Props> = ({ isArabic, bookKey, lessonId }) => {
  const [explanation, setExplanation] = useState<Explanation | null>(null);

  useEffect(() => {
    let alive = true;
    setExplanation(null);
    void fetchApprovedExplanation(bookKey, lessonId).then(found => {
      if (alive) setExplanation(found);
    });
    return () => {
      alive = false;
    };
  }, [bookKey, lessonId]);

  if (!explanation) return null;

  return (
    <section
      aria-label={isArabic ? 'شرح الدرس' : 'Lesson explanation'}
      dir={explanation.lang === 'ar' ? 'rtl' : 'ltr'}
      className="mx-4 mt-3 rounded-2xl border border-line bg-surface p-4 space-y-3"
    >
      <div className="flex items-center gap-2 text-[11px] font-bold text-brand-blue-dark">
        <BookOpenText aria-hidden="true" className="w-4 h-4" />
        {isArabic ? 'شرح الدرس' : 'Lesson explanation'}
      </div>
      {explanation.sections.map((section, index) => (
        <div key={`${index}-${section.heading}`} className="space-y-1">
          <h3 className="text-xs font-black text-slate-900">{section.heading}</h3>
          <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-line">{section.body}</p>
        </div>
      ))}
    </section>
  );
};

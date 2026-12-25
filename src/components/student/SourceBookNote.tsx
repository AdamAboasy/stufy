import React from 'react';
import { dirProps } from '../../lib/bidi';
import { isPrintedQuestion, type GeneratedQuestion } from '../../lib/questions';
import { questionBook, questionSourceLabel } from '../../lib/questionSource';

/**
 * سطر صغير تحت نص السؤال: السؤال ده جه منين بالظبط.
 *
 * آدم ٢٤/١٢: الشاشة كانت بتكتب على القسم كله «منقولة من كتاب الوزارة كما هي»،
 * وأسئلة الكتب الخارجية `source` بتاعها `printed` برضه، فكانت بتقول وزارة على
 * حاجة مش وزارية. السطر ده بقى بيقول الحقيقة لكل سؤال لوحده: اسم الكتاب لو
 * السؤال منسوخ من كتاب، و«مولّد من نص الدرس» لو اتولّد.
 *
 * الاتجاه بيتحدد من اسم الكتاب نفسه، فالاسم اللاتيني ما بيتقلبش جوه واجهة عربية.
 */
export const SourceBookNote: React.FC<{
  question: GeneratedQuestion;
  isArabic: boolean;
  /** اسم البنك اللي السؤال منه: بيغطي الأسئلة المطبوعة اللي مفيهاش `sourceBook` */
  bankName?: string;
  className?: string;
}> = ({ question, isArabic, bankName = '', className = '' }) => {
  const printed = isPrintedQuestion(question);
  const book = questionBook(question, isArabic);
  const label = questionSourceLabel(question, isArabic, bankName);
  return (
    <p className={`text-[10px] leading-relaxed text-slate-500 ${className}`.trim()}>
      {book ? (
        <>
          {isArabic ? 'الكتاب: ' : 'Book: '}
          <span className="font-bold text-slate-600" {...dirProps(book)}>
            {book}
          </span>
        </>
      ) : printed ? (
        <>
          {isArabic ? 'من ' : 'From '}
          <span className="font-bold text-slate-600" {...dirProps(label)}>
            {label}
          </span>
        </>
      ) : (
        <span className="font-bold text-slate-600">
          {isArabic ? 'مولّد من نص الدرس' : 'Generated from the lesson text'}
        </span>
      )}
    </p>
  );
};

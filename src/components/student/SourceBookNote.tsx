import React from 'react';
import { dirProps } from '../../lib/bidi';
import { questionSourceBook, type GeneratedQuestion } from '../../lib/questions';

/**
 * سطر صغير تحت نص السؤال: السؤال ده متاخد من أنهي كتاب.
 *
 * البنوك القديمة اللي مفيهاش `sourceBook` مابتشوفش السطر خالص (بيرجع null)،
 * فمفيش مساحة فاضية ولا سطر بيقول «غير معروف». الاتجاه بيتحدد من اسم الكتاب
 * نفسه، فالاسم اللاتيني ما بيتقلبش جوه واجهة عربية.
 */
export const SourceBookNote: React.FC<{
  question: GeneratedQuestion;
  isArabic: boolean;
  className?: string;
}> = ({ question, isArabic, className = '' }) => {
  const book = questionSourceBook(question, isArabic);
  if (!book) return null;
  return (
    <p className={`text-[10px] leading-relaxed text-slate-500 ${className}`.trim()}>
      {isArabic ? 'الكتاب: ' : 'Book: '}
      <span className="font-bold text-slate-600" {...dirProps(book)}>
        {book}
      </span>
    </p>
  );
};

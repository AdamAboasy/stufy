import React, { useMemo, useState } from 'react';
import { ChevronDown, Trash2, Sparkles, Undo2 } from 'lucide-react';
import { allBanks } from '../../data/questions';
import { isAutoMarkable, isPrintedQuestion, validateBank } from '../../lib/questions';
import { hideQuestions, unhideQuestion } from '../../lib/questionOverrides';
import { dirProps } from '../../lib/bidi';

interface Props {
  isArabic: boolean;
  hidden: Set<string>;
}

/**
 * مراجعة الأسئلة المولّدة: كتاب ← درس ← أسئلة.
 * الحذف على مستويين: سؤال واحد، أو الدرس كله. الاتنين مسافتين اتنين بالظبط:
 * زرار الحذف، وبعده تأكيد.
 */
export const QuestionsReview: React.FC<Props> = ({ isArabic, hidden }) => {
  const banks = useMemo(() => allBanks(), []);
  const [openLesson, setOpenLesson] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const deleteLesson = async (bookKey: string, lessonId: string, ids: string[]) => {
    setBusy(true);
    try {
      await hideQuestions(ids, { lessonId, bookKey });
      setConfirming(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {banks.map(bank => {
        const problems = validateBank(bank);
        // الدرس اللي فيه أسئلة مقالية بس مش درس فاضي: لازم يظهر للمراجعة برضه،
        // وperLesson.count بيعدّ الأسئلة اللي بتتصحح آليًا بس.
        const lessons = bank.perLesson.filter(
          l => bank.questions.some(q => q.lessonId === l.lessonId)
        );
        return (
          <div key={bank.bookKey} className="rounded-2xl border border-line bg-surface-raised p-4">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-black text-slate-900">{bank.bookKey}</h3>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                {isArabic ? 'أسئلة مولّدة' : 'generated'}
              </span>
              <span className="text-[11px] text-slate-500">
                {bank.questions.length} {isArabic ? 'سؤال' : 'questions'} · {lessons.length} {isArabic ? 'درس' : 'lessons'}
              </span>
              {problems.length > 0 && (
                <span className="text-[11px] text-rose-700">{problems.length} {isArabic ? 'مشكلة في البنك' : 'bank problems'}</span>
              )}
            </div>

            <ul className="mt-3 divide-y divide-line">
              {lessons.map(lesson => {
                const qs = bank.questions.filter(q => q.lessonId === lesson.lessonId);
                const visible = qs.filter(q => !hidden.has(q.id));
                // التدريب الإضافي (المؤلَّف) بيتحذف لوحده من غير ما يمس أسئلة الكتاب
                const authoredIds = visible.filter(q => !isPrintedQuestion(q)).map(q => q.id);
                const isOpen = openLesson === lesson.lessonId;
                return (
                  <li key={lesson.lessonId} className="py-2">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setOpenLesson(isOpen ? null : lesson.lessonId)}
                        className="flex-1 min-h-[44px] flex items-center gap-2 text-start"
                      >
                        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                        <span className="text-xs font-semibold text-slate-800">{lesson.title}</span>
                        <span className="text-[11px] text-slate-500">
                          {visible.length}/{qs.length}
                        </span>
                      </button>
                      {confirming === lesson.lessonId ? (
                        <div className="flex items-center gap-1">
                          <button
                            disabled={busy}
                            onClick={() => void deleteLesson(bank.bookKey, lesson.lessonId, visible.map(q => q.id))}
                            className="min-h-[44px] px-3 rounded-xl bg-rose-600 text-white text-[11px] font-bold disabled:opacity-50"
                          >
                            {isArabic ? 'تأكيد الحذف' : 'Confirm'}
                          </button>
                          <button onClick={() => setConfirming(null)} className="min-h-[44px] px-2 text-[11px] text-slate-600">
                            {isArabic ? 'إلغاء' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirming(lesson.lessonId)}
                          disabled={visible.length === 0}
                          className="min-h-[44px] px-3 rounded-xl border border-line text-[11px] font-bold text-rose-700 inline-flex items-center gap-1 disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {isArabic ? 'حذف أسئلة الدرس' : 'Delete lesson questions'}
                        </button>
                      )}
                      {authoredIds.length > 0 && confirming !== lesson.lessonId && (
                        <button
                          onClick={() => void deleteLesson(bank.bookKey, lesson.lessonId, authoredIds)}
                          className="min-h-[44px] px-3 rounded-xl border border-amber-300 bg-amber-50 text-[11px] font-bold text-amber-900 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {isArabic ? `حذف التدريب الإضافي (${authoredIds.length})` : `Delete extra practice (${authoredIds.length})`}
                        </button>
                      )}
                    </div>

                    {isOpen && (
                      <ul className="mt-2 space-y-2 ps-6">
                        {qs.map(q => (
                          <li key={q.id} className={`text-[11px] rounded-lg border p-2 ${hidden.has(q.id) ? 'border-line bg-surface text-slate-400 line-through' : 'border-line bg-surface text-slate-700'}`}>
                            {q.image && (
                              <img src={q.image} alt="" loading="lazy" className="mb-1 max-h-40 w-auto rounded border border-line bg-white" />
                            )}
                            <p className="leading-relaxed" {...dirProps(q.prompt)}>
                              <span className={`me-1 inline-block rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${isPrintedQuestion(q) ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                                {isPrintedQuestion(q) ? (isArabic ? 'أسئلة الكتاب' : 'book') : (isArabic ? 'تدريب إضافي' : 'extra')}
                              </span>
                              {q.prompt}
                            </p>
                            <p className="mt-1 text-slate-500">
                              {isArabic ? 'الإجابة: ' : 'Answer: '}
                              <span className="font-bold text-slate-700" {...dirProps(q.answer)}>{q.answer}</span>
                              {q.answerNote && (
                                <span className="block text-[10px] text-amber-700 mt-0.5" {...dirProps(q.answerNote)}>{q.answerNote}</span>
                              )}
                              {' · '}
                              {isAutoMarkable(q) ? (isArabic ? 'تصحيح آلي' : 'auto-marked') : (isArabic ? 'محتاج مراجعة' : 'needs review')}
                              {' · '}
                              {isArabic ? `صفحة ${q.sourcePage}` : `page ${q.sourcePage}`}
                            </p>
                            <div className="mt-1">
                              {hidden.has(q.id) ? (
                                <button onClick={() => void unhideQuestion(q.id)} className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-blue-dark">
                                  <Undo2 className="w-3 h-3" aria-hidden="true" />
                                  {isArabic ? 'رجّعه' : 'Restore'}
                                </button>
                              ) : (
                                <button
                                  onClick={() => void hideQuestions([q.id], { lessonId: q.lessonId, bookKey: bank.bookKey })}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700"
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                  {isArabic ? 'احذف السؤال' : 'Delete question'}
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
};

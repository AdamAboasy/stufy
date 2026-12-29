import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpenCheck, Check, Printer } from 'lucide-react';
import type { MistakeEntry } from '../../types';
import { notebookViewForAudience } from '../../lib/mistakeNotebook';
import { buildQuestionSheet, optionLetters } from '../../lib/printableQuestions';
import { filterGroupsBySubject, mistakeSections } from '../../lib/mistakePrint';
import { subjectLabel } from '../../lib/subjects';
import { textDir, dirProps } from '../../lib/bidi';
import { PrintQuestionsSheet } from './PrintQuestionsSheet';

interface Props {
  mistakes: MistakeEntry[] | null | undefined;
  isArabic: boolean;
  /** النهارده YYYY-MM-DD بتوقيت القاهرة */
  today: string;
  /** تقارير ولي الأمر في الباقة؟ لو أيوه من غير عدّادات ولا محاولات عند الطالب */
  guardianReportingInPlan: boolean;
  hasPastQuizzes?: boolean;
  onBack: () => void;
}

/**
 * صفحة «الأسئلة اللي غلطت فيها»: كل أسئلة دفتر الأخطاء في قايمة واحدة
 * بالمادة والدرس، والإجابة مستخبية لحد ما الطالب يطلبها عشان يفكر الأول.
 * ينفع تتطبع (ومعاها ورقة إجابات). المحاولة المتباعدة لسه في كارت الدفتر.
 */
export const MistakesPage: React.FC<Props> = ({
  mistakes,
  isArabic,
  today,
  guardianReportingInPlan,
  hasPastQuizzes = false,
  onBack
}) => {
  const view = useMemo(
    () => notebookViewForAudience(mistakes, today, 'student', guardianReportingInPlan),
    [mistakes, today, guardianReportingInPlan]
  );
  const [subject, setSubject] = useState('all');
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [printWithAnswers, setPrintWithAnswers] = useState<boolean | null>(null);

  const subjects = useMemo(() => {
    const seen = new Map<string, number>();
    for (const group of view.groups) {
      const key = group.subject || 'unknown';
      seen.set(key, (seen.get(key) ?? 0) + group.entries.length);
    }
    return [...seen.entries()].map(([key, count]) => ({ key, count }));
  }, [view.groups]);

  // لو الفلتر المختار خلص أسئلته (اتقنها من الكارت) نرجع للكل
  const activeSubject = subject === 'all' || subjects.some(s => s.key === subject) ? subject : 'all';
  const groups = useMemo(() => filterGroupsBySubject(view.groups, activeSubject), [view.groups, activeSubject]);
  const visibleCount = groups.reduce((n, g) => n + g.entries.length, 0);
  const allShown = visibleCount > 0 && groups.every(g => g.entries.every(e => shown[e.questionId]));

  const sheet = useMemo(
    () => (printWithAnswers === null ? null : buildQuestionSheet(mistakeSections(groups), visibleCount)),
    [printWithAnswers, groups, visibleCount]
  );

  const toggleAll = () => {
    const next: Record<string, boolean> = { ...shown };
    for (const g of groups) for (const e of g.entries) next[e.questionId] = !allShown;
    setShown(next);
  };

  const BackIcon = isArabic ? ArrowRight : ArrowLeft;
  const subjectName = (key: string) =>
    key === 'unknown' ? (isArabic ? 'من غير مادة' : 'No subject') : subjectLabel(key, isArabic);

  return (
    <section className="space-y-4" aria-labelledby="mistakes-page-title">
      <div className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] -ms-1 px-2 inline-flex items-center gap-1.5 rounded-xl text-xs font-bold text-brand-blue"
        >
          <BackIcon className="w-4 h-4" aria-hidden="true" />
          {isArabic ? 'رجوع للأسئلة' : 'Back to questions'}
        </button>
        <div>
          <h2 id="mistakes-page-title" className="text-base font-black text-slate-900 flex items-center gap-1.5">
            <BookOpenCheck aria-hidden="true" className="w-4 h-4 text-brand-blue" />
            {isArabic ? 'الأسئلة اللي غلطت فيها' : 'Questions you got wrong'}
          </h2>
          <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
            {isArabic
              ? 'كل سؤال غلطت فيه في اختبار درس لسه مخرجتوش من دفترك. الإجابة مستخبية، فكّر الأول وبعدين اعرضها. لإعادة المحاولة وتخريج السؤال من الدفتر استخدم كارت «أسئلة غلطت فيها» في صفحة الأسئلة.'
              : 'Every question you missed in a lesson quiz that is still in your notebook. Answers are hidden: think first, then reveal. To retry a question and clear it from the notebook, use the “Questions you missed” card on the questions page.'}
          </p>
        </div>

        {subjects.length > 1 && (
          <div role="group" aria-label={isArabic ? 'فلتر المادة' : 'Subject filter'} className="flex flex-wrap gap-1.5">
            {[{ key: 'all', count: view.activeCount }, ...subjects].map(s => {
              const on = activeSubject === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSubject(s.key)}
                  className={`min-h-[44px] px-3 rounded-full border text-[11px] font-bold ${on ? 'border-brand-blue bg-blue-50 text-brand-blue' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
                >
                  {s.key === 'all' ? (isArabic ? 'الكل' : 'All') : subjectName(s.key)}
                  {view.detail && ` · ${s.count}`}
                </button>
              );
            })}
          </div>
        )}

        {visibleCount > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={toggleAll}
              className="min-h-[44px] px-3 rounded-xl border border-line text-[11px] font-bold text-brand-blue"
            >
              {allShown
                ? isArabic
                  ? 'اخفي كل الإجابات'
                  : 'Hide all answers'
                : isArabic
                  ? 'اعرض كل الإجابات'
                  : 'Show all answers'}
            </button>
            <button
              type="button"
              onClick={() => setPrintWithAnswers(false)}
              className="min-h-[44px] px-3 rounded-xl border border-line text-[11px] font-bold text-slate-800 inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              {isArabic ? 'اطبع الأسئلة PDF' : 'Print questions PDF'}
            </button>
            <button
              type="button"
              onClick={() => setPrintWithAnswers(true)}
              className="min-h-[44px] px-3 rounded-xl border border-line text-[11px] font-bold text-slate-800 inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              {isArabic ? 'ومعاها ورقة الإجابات' : 'With answer key'}
            </button>
          </div>
        )}
      </div>

      {view.activeCount === 0 ? (
        <p className="panel rounded-3xl border border-slate-200 p-4 text-xs text-slate-600 leading-relaxed">
          {hasPastQuizzes
            ? isArabic
              ? 'مفيش أسئلة هنا لسه. الاختبارات اللي عملتها قبل ما الدفتر يتفعّل اتسجلت نتيجتها بس من غير الأسئلة، فمقدرناش نرجّعها. من أول اختبار تصححه من دلوقتي أي سؤال تغلط فيه هييجي هنا.'
              : 'Nothing here yet. Quizzes taken before the notebook existed recorded only the score, so those questions cannot be recovered. From your next marked quiz, any question you miss will appear here.'
            : isArabic
              ? 'مفيش أسئلة هنا لسه. أول ما تصحح اختبار درس وتغلط في سؤال هييجي هنا.'
              : 'Nothing here yet. When you mark a lesson quiz and miss a question, it will show up here.'}
        </p>
      ) : (
        groups.map(group => (
          <div key={group.lessonId} className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-2">
            <h3 className="text-xs font-black text-slate-800 break-words" {...dirProps(group.lessonTitle)}>
              {group.lessonTitle}
              {group.subject && (
                <span className="font-bold text-slate-500"> · {subjectLabel(group.subject, isArabic)}</span>
              )}
            </h3>
            <ol className="divide-y divide-slate-200 rounded-2xl border border-slate-200 overflow-hidden">
              {group.entries.map(entry => {
                const open = Boolean(shown[entry.questionId]);
                const letters = optionLetters(textDir(entry.prompt));
                return (
                  <li key={entry.questionId} className="bg-surface-raised px-3 py-3 space-y-2">
                    <p className="text-xs font-semibold text-slate-800 leading-relaxed" {...dirProps(entry.prompt)}>
                      {entry.prompt}
                    </p>
                    {entry.format === 'mcq' && entry.options && (
                      <ul className="space-y-1">
                        {entry.options.map((option, i) => {
                          const correct = open && option.trim() === entry.answer.trim();
                          return (
                            <li
                              key={option + i}
                              className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-1.5 ${correct ? 'border-emerald-600 bg-emerald-50 text-emerald-900 font-bold' : 'border-line bg-surface text-slate-700'}`}
                              {...dirProps(option)}
                            >
                              <b className="shrink-0">{letters[i] ?? i + 1}</b>
                              <span className="min-w-0 break-words">{option}</span>
                              {correct && (
                                <>
                                  <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                                  <span className="sr-only">{isArabic ? 'الإجابة الصح' : 'Correct answer'}</span>
                                </>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {open && entry.format === 'blank' && (
                      <p className="text-[11px] text-emerald-800 font-bold leading-relaxed" {...dirProps(entry.answer)}>
                        {isArabic ? `الإجابة الصح: ${entry.answer}` : `Correct answer: ${entry.answer}`}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setShown(s => ({ ...s, [entry.questionId]: !open }))}
                        className="min-h-[44px] px-3 rounded-xl border border-line text-[11px] font-bold text-brand-blue"
                      >
                        {open ? (isArabic ? 'اخفي الإجابة' : 'Hide the answer') : isArabic ? 'اعرض الإجابة' : 'Show the answer'}
                      </button>
                      {entry.attempts !== undefined && (
                        <span className="text-[11px] text-slate-500">
                          {isArabic
                            ? entry.attempts === 1
                              ? 'غلطت فيها مرة'
                              : entry.attempts === 2
                                ? 'غلطت فيها مرتين'
                                : `غلطت فيها ${entry.attempts} مرات`
                            : entry.attempts === 1
                              ? 'missed once'
                              : `missed ${entry.attempts} times`}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ))
      )}

      {sheet && printWithAnswers !== null && sheet.total > 0 && (
        <PrintQuestionsSheet
          sheet={sheet}
          title={isArabic ? 'الأسئلة اللي غلطت فيها' : 'Questions I got wrong'}
          isArabic={isArabic}
          withAnswers={printWithAnswers}
          onDone={() => setPrintWithAnswers(null)}
        />
      )}
    </section>
  );
};

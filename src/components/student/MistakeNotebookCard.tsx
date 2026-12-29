import React, { useMemo, useState } from 'react';
import { BookOpenCheck, Check, AlertCircle } from 'lucide-react';
import type { MistakeEntry } from '../../types';
import { notebookViewForAudience, type MistakeViewEntry } from '../../lib/mistakeNotebook';
import { gradeAnswer } from '../../lib/questions';
import { subjectLabel } from '../../lib/subjects';
import { dirProps } from '../../lib/bidi';

interface Props {
  mistakes: MistakeEntry[] | null | undefined;
  isArabic: boolean;
  /** النهارده YYYY-MM-DD بتوقيت القاهرة */
  today: string;
  /**
   * تقارير ولي الأمر مشمولة في باقة الطالب؟ لو أيوه، الدفتر عند الطالب
   * أسئلة للمراجعة بس: من غير عدّادات مواد ولا عدد مرات غلط ولا درجات.
   */
  guardianReportingInPlan: boolean;
  /** الطالب عنده نتائج اختبارات قديمة؟ بيفرق في كلام الحالة الفاضية */
  hasPastQuizzes?: boolean;
  /** نتيجة إعادة محاولة من الدفتر: صح بيخرج السؤال، وغلط بيأجل معاده */
  onOutcome?: (questionId: string, correct: boolean) => void;
  /** يفتح صفحة كل الأسئلة اللي غلط فيها (بالطباعة) */
  onOpenAll?: () => void;
}

const dateLabel = (iso: string, isArabic: boolean): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  if (!iso || Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(isArabic ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  });
};

const attemptsLabel = (n: number, isArabic: boolean): string =>
  isArabic
    ? n === 1
      ? 'غلطت فيها مرة'
      : n === 2
        ? 'غلطت فيها مرتين'
        : `غلطت فيها ${n} مرات`
    : n === 1
      ? 'missed once'
      : `missed ${n} times`;

type Feedback = 'correct' | 'wrong' | 'revealed';

/**
 * دفتر الأخطاء في صفحة الأسئلة: أسئلة غلط فيها الطالب متجمعة بالدرس،
 * والمستحق منها يعيد محاولته هنا على طول. اللي لسه معاده ما جاش
 * بيبان بمعاده بس، عشان المراجعة تبقى متباعدة فعلًا مش بعد التصحيح
 * على طول وهو لسه شايف الإجابة.
 */
export const MistakeNotebookCard: React.FC<Props> = ({
  mistakes,
  isArabic,
  today,
  guardianReportingInPlan,
  hasPastQuizzes = false,
  onOutcome,
  onOpenAll
}) => {
  const view = useMemo(
    () => notebookViewForAudience(mistakes, today, 'student', guardianReportingInPlan),
    [mistakes, today, guardianReportingInPlan]
  );
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  // سؤال اتقن وخرج من القائمة: بنسيب سطر تأكيد مكانه لحد ما الصفحة تتقفل
  const [masteredNotes, setMasteredNotes] = useState<Array<{ id: string; prompt: string }>>([]);

  const check = (entry: MistakeViewEntry) => {
    const given = (picks[entry.questionId] || '').trim();
    if (!given || feedback[entry.questionId]) return;
    const graded = gradeAnswer(
      {
        id: entry.questionId,
        lessonId: entry.lessonId,
        format: entry.format,
        prompt: entry.prompt,
        ...(entry.options ? { options: entry.options } : {}),
        answer: entry.answer,
        generated: true,
        sourcePage: 0
      },
      given
    );
    if (revealed[entry.questionId]) {
      // شاف الإجابة قبل ما يجاوب: دي مراجعة مش إتقان، والمعاد ما بيتغيرش
      setFeedback(f => ({ ...f, [entry.questionId]: 'revealed' }));
      return;
    }
    if (graded.correct) {
      setFeedback(f => ({ ...f, [entry.questionId]: 'correct' }));
      setMasteredNotes(notes => [...notes, { id: entry.questionId, prompt: entry.prompt }]);
      onOutcome?.(entry.questionId, true);
    } else {
      setFeedback(f => ({ ...f, [entry.questionId]: 'wrong' }));
      onOutcome?.(entry.questionId, false);
    }
  };

  const renderEntry = (entry: MistakeViewEntry) => {
    const state = feedback[entry.questionId];
    const answered = Boolean(state);
    return (
      <li key={entry.questionId} className="bg-surface-raised px-3 py-3 space-y-2">
        <p className="text-xs font-semibold text-slate-800 leading-relaxed" {...dirProps(entry.prompt)}>
          {entry.prompt}
        </p>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          {entry.due
            ? isArabic
              ? 'مستحقة النهاردة. جرّبها من غير ما تبص على الإجابة.'
              : 'Due today. Try it without looking at the answer.'
            : isArabic
              ? `معادها ${dateLabel(entry.dueOn, true)}. هتفتح للمحاولة في معادها.`
              : `Due ${dateLabel(entry.dueOn, false)}. It opens for a retry then.`}
          {entry.attempts !== undefined && (
            <span> · {attemptsLabel(entry.attempts, isArabic)}</span>
          )}
        </p>

        {entry.due && (
          <>
            {entry.format === 'mcq' && entry.options ? (
              <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label={entry.prompt}>
                {entry.options.map(option => {
                  const picked = picks[entry.questionId] === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={picked}
                      disabled={answered}
                      onClick={() => setPicks(p => ({ ...p, [entry.questionId]: option }))}
                      className={`text-start min-h-[44px] px-3 py-2 rounded-xl border text-xs disabled:opacity-70 ${picked ? 'border-brand-blue bg-blue-50 text-slate-900 font-bold' : 'border-line bg-surface text-slate-700'}`}
                      {...dirProps(option)}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            ) : (
              <input
                aria-label={entry.prompt}
                value={picks[entry.questionId] || ''}
                onChange={e => setPicks(p => ({ ...p, [entry.questionId]: e.target.value }))}
                disabled={answered}
                placeholder={isArabic ? 'اكتب الكلمة الناقصة' : 'Type the missing word'}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line bg-surface text-xs text-slate-900"
              />
            )}

            {revealed[entry.questionId] || state === 'wrong' ? (
              <p className="text-[11px] text-slate-700 leading-relaxed" {...dirProps(entry.answer)}>
                {isArabic ? `الإجابة الصح: ${entry.answer}` : `Correct answer: ${entry.answer}`}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => setRevealed(r => ({ ...r, [entry.questionId]: true }))}
                className="min-h-[44px] px-3 rounded-xl border border-line text-[11px] font-bold text-brand-blue"
              >
                {isArabic ? 'اعرض الإجابة' : 'Show the answer'}
              </button>
            )}

            {state === 'wrong' && (
              <p role="status" className="text-[11px] flex items-center gap-1.5 text-rose-700">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {isArabic
                  ? 'لسه مش ثابتة. هترجع لك بعد أسبوع، راجع الدرس قبلها.'
                  : 'Not solid yet. It comes back in a week; review the lesson before then.'}
              </p>
            )}
            {state === 'revealed' && (
              <p role="status" className="text-[11px] text-slate-600 leading-relaxed">
                {isArabic
                  ? 'دي كانت مراجعة عشان شفت الإجابة. السؤال هيفضل في دفترك لمعاده الجاي.'
                  : 'That was a review since you saw the answer. The question stays in your notebook for its next date.'}
              </p>
            )}
            {!answered && (
              <button
                type="button"
                onClick={() => check(entry)}
                disabled={!(picks[entry.questionId] || '').trim()}
                className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold disabled:opacity-50"
              >
                {isArabic ? 'صحّح محاولتي' : 'Check my retry'}
              </button>
            )}
          </>
        )}
      </li>
    );
  };

  return (
    <section className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3" aria-labelledby="mistake-notebook-title">
      <div>
        <h2 id="mistake-notebook-title" className="text-sm font-black text-slate-900 flex items-center gap-1.5">
          <BookOpenCheck aria-hidden="true" className="w-4 h-4 text-brand-blue" />
          {isArabic ? 'أسئلة غلطت فيها' : 'Questions you missed'}
        </h2>
        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
          {isArabic
            ? 'دفتر أخطائك: كل سؤال تغلط فيه في اختبار بييجي هنا، وبيعاد عليك بعد ٣ أيام. لو غلطت فيه تاني بيرجع بعد أسبوع، ولو جاوبته صح بيخرج من الدفتر.'
            : 'Your mistake notebook: every question you miss in a quiz lands here and comes back after 3 days. Miss it again and it returns in a week; answer it right and it leaves the notebook.'}
        </p>
        {onOpenAll && view.activeCount > 0 && (
          <button
            type="button"
            onClick={onOpenAll}
            className="mt-2 min-h-[44px] px-3 rounded-xl border border-line text-[11px] font-bold text-brand-blue"
          >
            {isArabic ? 'شوف كل الأسئلة اللي غلطت فيها واطبعها' : 'See and print all the questions you missed'}
          </button>
        )}
      </div>

      {view.countsBySubject && view.countsBySubject.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={isArabic ? 'أخطاء كل مادة' : 'Mistakes by subject'}>
          {view.countsBySubject.map(row => (
            <li
              key={row.subject}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700"
            >
              {row.subject === 'unknown'
                ? isArabic
                  ? 'من غير مادة'
                  : 'No subject'
                : subjectLabel(row.subject, isArabic)}
              {' · '}
              {row.active}
              {row.due > 0 && (isArabic ? ` · ${row.due} مستحق` : ` · ${row.due} due`)}
            </li>
          ))}
        </ul>
      )}

      {masteredNotes.length > 0 && (
        <ul className="space-y-1.5">
          {masteredNotes.map(note => (
            <li key={note.id} role="status" className="flex items-start gap-1.5 text-[11px] text-emerald-800 leading-relaxed">
              <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {isArabic ? 'تمام، خرجت من دفترك: ' : 'Done, out of your notebook: '}
                <span {...dirProps(note.prompt)}>{note.prompt}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {view.activeCount === 0 ? (
        <p className="text-xs text-slate-600 leading-relaxed">
          {masteredNotes.length > 0
            ? isArabic
              ? 'مفيش أسئلة تانية في دفترك دلوقتي.'
              : 'Nothing else in your notebook right now.'
            : hasPastQuizzes
              ? isArabic
                ? 'دفترك فاضي لسه. الاختبارات اللي عملتها قبل كده اتسجلت نتيجتها بس من غير الأسئلة، فالدفتر بيبدأ يجمع من أول اختبار تصححه من دلوقتي.'
                : 'Your notebook is still empty. Past quizzes recorded only the score, not the questions, so the notebook starts collecting from your next marked quiz.'
              : isArabic
                ? 'دفترك فاضي لسه. أول ما تصحح اختبار درس وتغلط في سؤال، هييجي هنا عشان تعيد محاولته بعد ٣ أيام.'
                : 'Your notebook is still empty. When you mark a lesson quiz and miss a question, it will land here for a retry after 3 days.'}
        </p>
      ) : (
        view.groups.map(group => (
          <div key={group.lessonId} className="space-y-1.5">
            <h3 className="text-xs font-black text-slate-800 break-words" {...dirProps(group.lessonTitle)}>
              {group.lessonTitle}
              {group.subject && (
                <span className="font-bold text-slate-500"> · {subjectLabel(group.subject, isArabic)}</span>
              )}
            </h3>
            <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 overflow-hidden">
              {group.entries.map(renderEntry)}
            </ul>
          </div>
        ))
      )}
    </section>
  );
};

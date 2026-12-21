import React, { useMemo } from 'react';
import { Target } from 'lucide-react';
import type { QuizResult } from '../types';
import {
  WEAK_THRESHOLD_PERCENT,
  aggregateLessonWeakness,
  type WeaknessAudience
} from '../lib/lessonWeakness';
import { dirProps } from '../lib/bidi';

interface Props {
  quizResults: QuizResult[] | null | undefined;
  isArabic: boolean;
  /**
   * مين اللي بيقرا: ولي الأمر (باقته مشمولة في الباقة) أو الطالب نفسه.
   * الكارت ده مش بيظهر للمدرس ولا في عرض الأدمن.
   */
  audience: WeaknessAudience;
  /**
   * ولي الأمر بيشوف الكارت حتى لو مفيش نتائج، عشان يعرف إن لسه مفيش حاجة
   * تتقاس. عند الطالب الكارت بيظهر بس لما يبقى فيه نتيجة فعلًا، عشان شاشة
   * النهاردة ما تتزحمش بكارت فاضي.
   */
  showWhenEmpty?: boolean;
}

/** «محاولة واحدة» / «محاولتين» / «٣ محاولات» */
const attemptsLabel = (n: number, isArabic: boolean): string =>
  isArabic
    ? n === 1
      ? 'محاولة واحدة'
      : n === 2
        ? 'محاولتين'
        : n <= 10
          ? `${n} محاولات`
          : `${n} محاولة`
    : n === 1
      ? '1 attempt'
      : `${n} attempts`;

const dateLabel = (at: string, isArabic: boolean): string => {
  const d = new Date(at);
  if (!at || Number.isNaN(d.getTime())) return isArabic ? 'تاريخ مش متسجل' : 'date not recorded';
  return d.toLocaleDateString(isArabic ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};

/**
 * دروس محتاجة شغل، من آخر اختبار لكل درس (أقل من ٧٠٪).
 * الأرقام كلها من نتائج متسجلة فعلًا، والدرس اللي ما اتعملوش اختبار مش بيظهر.
 */
export const LessonWeaknessCard: React.FC<Props> = ({
  quizResults,
  isArabic,
  audience,
  showWhenEmpty = false
}) => {
  const lessons = useMemo(() => aggregateLessonWeakness(quizResults), [quizResults]);
  const weak = lessons.filter(lesson => lesson.isWeak);

  if (lessons.length === 0 && !showWhenEmpty) return null;

  const heading =
    audience === 'guardian'
      ? isArabic
        ? 'دروس محتاجة متابعة'
        : 'Lessons that need follow-up'
      : isArabic
        ? 'دروس محتاجة شغل منك'
        : 'Lessons that need work';

  return (
    <section className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3">
      <div>
        <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
          <Target aria-hidden="true" className="w-4 h-4 text-brand-blue" />
          {heading}
        </h2>
        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
          {isArabic
            ? `من آخر اختبار لكل درس. أقل من ${WEAK_THRESHOLD_PERCENT}٪ يعني الدرس لسه محتاج شغل، والدرس اللي ما اتعملوش اختبار مش بيظهر هنا.`
            : `From the latest quiz for each lesson. Below ${WEAK_THRESHOLD_PERCENT}% means the lesson still needs work. Lessons with no quiz do not appear here.`}
        </p>
      </div>

      {lessons.length === 0 ? (
        <p className="text-xs text-slate-600 leading-relaxed">
          {isArabic
            ? 'لسه مفيش نتائج اختبارات متسجلة، فمش هنقدر نحدد دروس ضعيفة. أول ما يخلص اختبار درس، نتيجته هتظهر هنا.'
            : 'No quiz results recorded yet, so we cannot point to weak lessons. Once a lesson quiz is finished, its result will show here.'}
        </p>
      ) : weak.length === 0 ? (
        <p className="text-xs text-emerald-800 leading-relaxed">
          {isArabic
            ? `آخر اختبار في كل درس ${WEAK_THRESHOLD_PERCENT}٪ أو أكتر. مفيش دروس ضعيفة دلوقتي.`
            : `The latest quiz in every lesson is ${WEAK_THRESHOLD_PERCENT}% or more. No weak lessons right now.`}
        </p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 overflow-hidden">
          {weak.map(lesson => (
            <li key={lesson.lessonId} className="bg-surface-raised px-3 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 min-w-0 break-words" {...dirProps(lesson.lessonTitle)}>
                  {lesson.lessonTitle}
                </span>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-black ${
                    lesson.latestPercent < 50
                      ? 'border-rose-300/60 bg-rose-50 text-rose-700'
                      : 'border-amber-300/60 bg-amber-50 text-amber-800'
                  }`}
                >
                  {lesson.latestPercent}{isArabic ? '٪' : '%'}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                <div
                  className={`h-full rounded-full ${lesson.latestPercent < 50 ? 'bg-rose-500' : 'bg-amber-500'}`}
                  style={{ width: `${lesson.latestPercent}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {isArabic
                  ? `آخر مرة ${lesson.latestCorrect} من ${lesson.latestTotal} · ${attemptsLabel(lesson.attempts, true)} · أحسن نتيجة ${lesson.bestPercent}٪ · ${dateLabel(lesson.lastAttemptAt, true)}`
                  : `Last time ${lesson.latestCorrect} of ${lesson.latestTotal} · ${attemptsLabel(lesson.attempts, false)} · best ${lesson.bestPercent}% · ${dateLabel(lesson.lastAttemptAt, false)}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

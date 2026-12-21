import React from 'react';
import { CalendarDays, Printer, SlidersHorizontal } from 'lucide-react';
import type { ExamCountdown, ExamPhase } from '../../lib/examCountdown';
import { formatDateAr } from '../../lib/planEngine';

interface ExamCountdownCardProps {
  countdown: ExamCountdown;
  isArabic: boolean;
  /** تعديل تاريخ الامتحان والجدول (حالة مفيش تاريخ، أو التاريخ عدّى) */
  onSetExamDate?: () => void;
  /** خطتي: فيها ورقة الأسبوع القابلة للطباعة */
  onViewPlan?: () => void;
}

const phaseLabel = (phase: ExamPhase, ar: boolean): string => {
  if (phase === 'final-revision') return ar ? 'شهر المراجعة الأخيرة' : 'Final revision month';
  if (phase === 'exam-week') return ar ? 'أسبوع الامتحان' : 'Exam week';
  if (phase === 'done') return ar ? 'التاريخ عدّى' : 'Date passed';
  if (phase === 'no-date') return ar ? 'لسه ما اتحددش' : 'Not set yet';
  return ar ? 'مذاكرة عادية' : 'Regular study';
};

/** «باقي يومين» و«باقي ٥ أيام» و«باقي ٤٠ يوم»: صيغة العدد بالعربي */
const daysPhraseAr = (days: number): string => {
  if (days === 0) return 'الامتحان النهارده';
  if (days === 1) return 'باقي يوم واحد على الامتحان';
  if (days === 2) return 'باقي يومين على الامتحان';
  if (days <= 10) return `باقي ${days} أيام على الامتحان`;
  return `باقي ${days} يوم على الامتحان`;
};

const phaseLine = (c: ExamCountdown, ar: boolean): string => {
  if (c.phase === 'no-date') {
    return ar
      ? 'لسه ما حددتش يوم الامتحان، فمش هنحسب عد تنازلي ولا إيقاع. حدده وهنقولك فاضل قد إيه بالظبط.'
      : 'No exam date is set, so there is no countdown or pace to calculate. Set it and we will count the days for you.';
  }
  if (c.phase === 'done') {
    return ar
      ? `تاريخ الامتحان اللي في خطتك (${formatDateAr(c.examDate!)}) عدّى. لو عندك امتحان جاي، عدّل التاريخ عشان الخطة والعد يبقوا على الجديد.`
      : `The exam date in your plan (${c.examDate}) has passed. If another exam is coming, update the date so the plan counts to the new one.`;
  }
  if (c.phase === 'exam-week') {
    return c.daysLeft === 0
      ? ar
        ? 'النهارده يوم الامتحان. خليك هادي، وراجع العناوين الأساسية بس لو لسه عندك وقت.'
        : 'Today is exam day. Stay calm, and skim the main headings only if you still have time.'
      : ar
        ? 'إحنا في أسبوع الامتحان. الأولوية للي ذاكرته فعلاً وحل الأسئلة، مش لبدء دروس جديدة تقيلة.'
        : 'This is exam week. Prioritise what you have studied and solving questions over starting heavy new lessons.';
  }
  if (c.phase === 'final-revision') {
    return ar
      ? 'دخلنا آخر شهر قبل الامتحان. خلّص اللي فاضل من الخطة وسيب مساحة حقيقية للمراجعة وحل الأسئلة.'
      : 'You are in the last month before the exam. Finish what is left in the plan and keep real room for revision and questions.';
  }
  const until = c.daysUntilFinalRevision ?? 0;
  const untilPhrase =
    until === 1 ? 'بعد يوم واحد' : until === 2 ? 'بعد يومين' : until <= 10 ? `بعد ${until} أيام` : `بعد ${until} يوم`;
  return ar
    ? `لسه في وقت للمذاكرة العادية. شهر المراجعة الأخيرة بيبدأ ${formatDateAr(c.finalRevisionStartsOn!)}، يعني ${untilPhrase}.`
    : `There is still time for regular study. The final revision month starts on ${c.finalRevisionStartsOn}, in ${c.daysUntilFinalRevision} day(s).`;
};

const paceLine = (c: ExamCountdown, ar: boolean): string | null => {
  if (c.phase === 'no-date' || c.phase === 'done') return null;
  if (c.remainingSessions === 0) {
    return ar
      ? 'مفيش جلسات مفتوحة قبل الامتحان في خطتك. راجع من أسئلة الدروس لو حابب تزود.'
      : 'No open sessions before the exam in your plan. Use lesson questions if you want more.';
  }
  if (c.pace === 'no-days') {
    return ar
      ? `فاضل ${c.remainingSessions} جلسة (${c.remainingMinutes} دقيقة) ومفيش يوم مذاكرة قبل الامتحان على أيام راحتك الحالية. اختار أهم جلسة واعملها النهارده، أو عدّل أيام الراحة.`
      : `${c.remainingSessions} session(s) (${c.remainingMinutes} min) remain with no study day before the exam on your current rest days. Pick the most important one for today, or change your rest days.`;
  }
  const needed = c.neededMinutesPerStudyDay ?? 0;
  const base = ar
    ? `فاضل ${c.remainingSessions} جلسة (${c.remainingMinutes} دقيقة) على ${c.studyDaysLeft} يوم مذاكرة، يعني حوالي ${needed} دقيقة في يوم المذاكرة.`
    : `${c.remainingSessions} session(s) (${c.remainingMinutes} min) remain over ${c.studyDaysLeft} study day(s), about ${needed} min per study day.`;
  if (c.pace === 'over' && c.dailyMinutes) {
    return `${base} ${ar
      ? `ده أكتر من وقتك اليومي اللي في الخطة (${c.dailyMinutes} دقيقة)، فزوّد وقت اليوم أو قلّل المواد من تعديل الجدول.`
      : `That is more than your planned daily time (${c.dailyMinutes} min), so add daily time or drop subjects.`}`;
  }
  if (c.pace === 'tight' && c.dailyMinutes) {
    return `${base} ${ar
      ? `ده أعلى شوية من وقتك اليومي (${c.dailyMinutes} دقيقة)، فخليك ملتزم على قد ما تقدر.`
      : `That is a little above your daily time (${c.dailyMinutes} min), so stick to the plan as closely as you can.`}`;
  }
  if (c.dailyMinutes) {
    return `${base} ${ar
      ? `ده جوه وقتك اليومي اللي في الخطة (${c.dailyMinutes} دقيقة).`
      : `That fits inside your planned daily time (${c.dailyMinutes} min).`}`;
  }
  return base;
};

/**
 * بطاقة العد التنازلي ومرحلة المراجعة على شاشة النهاردة.
 * أرقامها من جلسات خطة الطالب نفسه بس، من غير نسب ضعف ولا نتائج
 * اختبارات، فهي معلومة خطة للطالب ومش بتخضع لقاعدة ولي الأمر
 * اللي على نقاط الضعف والإنذار المبكر.
 */
export const ExamCountdownCard: React.FC<ExamCountdownCardProps> = ({
  countdown: c,
  isArabic,
  onSetExamDate,
  onViewPlan
}) => {
  const pace = paceLine(c, isArabic);
  const topSubjects = c.subjectPriorities.slice(0, 3);
  const showStats = c.phase !== 'no-date' && c.phase !== 'done';

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="exam-countdown-title"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
          <CalendarDays aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="exam-countdown-title" className="text-sm font-bold text-slate-900">
              {isArabic ? 'الامتحان والمراجعة الأخيرة' : 'Exam and final revision'}
            </h2>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                c.phase === 'exam-week'
                  ? 'bg-amber-100 text-amber-900'
                  : c.phase === 'final-revision'
                    ? 'bg-brand-blue/10 text-brand-blue-dark'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              {phaseLabel(c.phase, isArabic)}
            </span>
          </div>
          {c.examDate && c.phase !== 'done' && (
            <p className="mt-1 text-xs font-semibold text-slate-800">
              {isArabic
                ? `${daysPhraseAr(c.daysLeft ?? 0)} · ${formatDateAr(c.examDate)}`
                : c.daysLeft === 0
                  ? `Exam today · ${c.examDate}`
                  : `${c.daysLeft} day(s) to the exam · ${c.examDate}`}
              {c.examLabel ? ` · ${c.examLabel}` : ''}
            </p>
          )}
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{phaseLine(c, isArabic)}</p>
        </div>
        {c.daysLeft !== null && c.daysLeft >= 0 && (
          <div className="text-center shrink-0" aria-hidden="true">
            <div className="text-2xl font-black text-blue-700">{c.daysLeft}</div>
            <div className="text-[10px] text-slate-500">{isArabic ? 'يوم متبقي' : 'days left'}</div>
          </div>
        )}
      </div>

      {pace && <p className="text-xs leading-relaxed text-slate-700">{pace}</p>}

      {showStats && c.remainingSessions > 0 && (
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <dt className="order-2 text-[10px] text-slate-500">
              {isArabic ? 'جلسة فاضلة' : 'sessions left'}
            </dt>
            <dd className="order-1 text-sm font-black text-slate-900">{c.remainingSessions}</dd>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <dt className="order-2 text-[10px] text-slate-500">
              {isArabic ? 'يوم مذاكرة' : 'study days'}
            </dt>
            <dd className="order-1 text-sm font-black text-slate-900">{c.studyDaysLeft}</dd>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <dt className="order-2 text-[10px] text-slate-500">
              {isArabic ? 'دقيقة في يوم المذاكرة' : 'min per study day'}
            </dt>
            <dd className="order-1 text-sm font-black text-slate-900">
              {c.neededMinutesPerStudyDay ?? (isArabic ? 'مفيش' : 'none')}
            </dd>
          </div>
        </dl>
      )}

      {(c.phase === 'final-revision' || c.phase === 'exam-week') && topSubjects.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-slate-700">
            {isArabic ? 'أولوية المواد حسب اللي فاضل فيها' : 'Subject priority by what remains'}
          </h3>
          <ul className="space-y-1.5">
            {topSubjects.map(subject => (
              <li key={subject.subjectId} className="text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <span className="font-semibold text-slate-800 min-w-0 break-words">
                    {isArabic ? subject.subjectNameAr || subject.subjectId : subject.subjectId}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {isArabic
                      ? `${subject.remainingSessions} جلسة · ${subject.remainingMinutes} دقيقة${subject.overdueSessions > 0 ? ` · منها ${subject.overdueSessions} متأجلة` : ''}`
                      : `${subject.remainingSessions} session(s) · ${subject.remainingMinutes} min${subject.overdueSessions > 0 ? ` · ${subject.overdueSessions} postponed` : ''}`}
                  </span>
                </div>
                <div
                  className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden"
                  role="img"
                  aria-label={
                    isArabic
                      ? `${subject.subjectNameAr} ${subject.sharePercent}٪ من الدقايق اللي فاضلة`
                      : `${subject.subjectId} ${subject.sharePercent}% of remaining minutes`
                  }
                >
                  <div
                    className="h-full rounded-full bg-brand-blue"
                    style={{ width: `${Math.min(100, Math.max(4, subject.sharePercent))}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-[11px] leading-relaxed text-slate-500">
            {isArabic
              ? 'الترتيب بالدقايق اللي فاضلة في خطتك، والمتأجل بياخد وزن زيادة. مش بدرجات المواد، لأن درجات كل مادة مش موجودة في بيانات المنهج عندنا.'
              : 'Ranked by minutes left in your plan, with extra weight for postponed sessions. Not by subject marks, which are not in our curriculum data.'}
          </p>
        </div>
      )}

      {c.nextMockDate && showStats && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          {isArabic
            ? `الامتحان التجريبي الشامل اللي في خطتك يوم ${formatDateAr(c.nextMockDate)}.`
            : `Your full mock exam in the plan is on ${c.nextMockDate}.`}
        </p>
      )}
      {c.onOrAfterExamSessions > 0 && c.phase !== 'no-date' && (
        <p className="text-[11px] leading-relaxed text-amber-900">
          {isArabic
            ? `فيه ${c.onOrAfterExamSessions} جلسة مفتوحة على يوم الامتحان أو بعده، ودول مش محسوبين في الإيقاع اللي فوق. عدّل الجدول لو دول مش مقصودين.`
            : `${c.onOrAfterExamSessions} open session(s) sit on or after exam day and are not counted in the pace above. Adjust the schedule if that was not intended.`}
        </p>
      )}
      {c.unscheduledLessons > 0 && showStats && (
        <p className="text-[11px] leading-relaxed text-amber-900">
          {isArabic
            ? `وفيه ${c.unscheduledLessons} درس ما دخلش الجدول أصلاً من وقت بناء الخطة، فالإيقاع اللي فوق على اللي في الجدول بس.`
            : `${c.unscheduledLessons} lesson(s) never fit into the schedule, so the pace above covers scheduled sessions only.`}
        </p>
      )}
      {c.studyDaysAssumed && showStats && c.remainingSessions > 0 && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          {isArabic
            ? 'أيام راحتك مش متسجلة، فحسبنا كل الأيام قبل الامتحان أيام مذاكرة.'
            : 'Your rest days are not recorded, so every day before the exam counts as a study day.'}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {(c.phase === 'no-date' || c.phase === 'done') && onSetExamDate && (
          <button
            onClick={onSetExamDate}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand-blue px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-blue-dark"
          >
            <SlidersHorizontal aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'حدد يوم الامتحان' : 'Set the exam date'}
          </button>
        )}
        {showStats && onViewPlan && (
          <button
            onClick={onViewPlan}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            <Printer aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
            {isArabic ? 'اطبع أسبوعك من خطتي' : 'Print your week from My plan'}
          </button>
        )}
      </div>
    </section>
  );
};

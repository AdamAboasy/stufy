import React, { useMemo, useState } from 'react';
import { CalendarRange, CheckCircle2, ChevronDown, Copy, Share2 } from 'lucide-react';
import type { QuizResult, StudySession } from '../../types';
import {
  buildWeeklyReview,
  weeklyReviewShareText,
  WEEKLY_REVIEW_DAY_NAMES_AR,
  WEEKLY_REVIEW_DAY_NAMES_EN,
  type WeeklyReviewActionTarget
} from '../../lib/weeklyReview';
import { weeklyLevelLabel } from '../../lib/weeklyChallenge';
import { whatsappShareUrl } from '../../lib/parentAccount';

/**
 * كارت «مراجعة الأسبوع» على شاشة النهارده.
 * قرار الظهور: الكارت موجود دايمًا وقابل للطي، وبيتفتح لوحده الجمعة
 * (قفل الأسبوع) والسبت (بداية الأسبوع اللي بعده) بس، عشان الطقس
 * يبقى في وقته من غير ما يزحم كل يوم. في نص الأسبوع العنوان وملخص
 * سطر واحد، والطالب يقدر يفتحه أي وقت.
 * دقة الاختبارات بتظهر بس لما تقارير ولي الأمر مش في باقة الطالب،
 * ولو فيها الاختبارات بتتعدّ بس وملخص التفاصيل بيروح لولي الأمر.
 * المشاركة والنسخ والواتساب بضغطة الطالب وحده، والنص معروض قبله.
 */

interface WeeklyReviewCardProps {
  sessions: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  today: string;
  isArabic: boolean;
  daysOff?: number[];
  guardianReportingInPlan?: boolean;
  examDate?: string | null;
  rescueNeeded?: boolean;
  rescueTriggers?: string[];
  digestAvailable?: boolean;
  onAction: (target: WeeklyReviewActionTarget) => void;
}

const daysPhraseAr = (n: number): string =>
  n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;
const sessionsPhraseAr = (n: number): string =>
  n === 1 ? 'جلسة واحدة' : n === 2 ? 'جلستين' : n <= 10 ? `${n} جلسات` : `${n} جلسة`;
const minutesPhraseAr = (n: number): string =>
  n === 1 ? 'دقيقة واحدة' : n === 2 ? 'دقيقتين' : n <= 10 ? `${n} دقايق` : `${n} دقيقة`;

const dayLabel = (iso: string, ar: boolean): string => {
  if (!iso) return '';
  const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
  if (!ar) return `${WEEKLY_REVIEW_DAY_NAMES_EN[weekday]} ${iso}`;
  const date = new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG', {
    day: 'numeric',
    month: 'long'
  });
  return `${WEEKLY_REVIEW_DAY_NAMES_AR[weekday]} ${date}`;
};

export const WeeklyReviewCard: React.FC<WeeklyReviewCardProps> = ({
  sessions,
  quizResults,
  today,
  isArabic,
  daysOff = [],
  guardianReportingInPlan = false,
  examDate,
  rescueNeeded = false,
  rescueTriggers,
  digestAvailable = false,
  onAction
}) => {
  const review = useMemo(
    () =>
      buildWeeklyReview({
        sessions,
        quizResults,
        today,
        daysOff,
        guardianReportingInPlan,
        examDate,
        rescueNeeded,
        rescueTriggers,
        digestAvailable
      }),
    [
      sessions,
      quizResults,
      today,
      daysOff,
      guardianReportingInPlan,
      examDate,
      rescueNeeded,
      rescueTriggers,
      digestAvailable
    ]
  );
  const shareText = useMemo(
    () => weeklyReviewShareText(review, isArabic),
    [review, isArabic]
  );
  // بيتفتح لوحده في يوم الطقس (جمعة أو سبت)، ومقفول في نص الأسبوع
  const [open, setOpen] = useState(review.isRitualDay);
  const [notice, setNotice] = useState('');
  const [canShare] = useState(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  );

  const ready = review.status === 'ready';
  const summary = !ready
    ? review.status === 'no-plan'
      ? isArabic
        ? 'لسه مفيش خطة، فمفيش أسبوع يتراجع دلوقتي.'
        : 'No plan yet, so there is no week to review right now.'
      : isArabic
        ? 'مفيش جلسات في أسبوع المراجعة ولا أسبوع التخطيط.'
        : 'No sessions in the review week or the planning week.'
    : isArabic
      ? `خلّصت ${sessionsPhraseAr(review.recap.doneSessions)} من ${review.recap.scheduledSessions} في أسبوع المراجعة، وأسبوع التخطيط فيه ${sessionsPhraseAr(review.nextWeek.openSessions)} مفتوحة.`
      : `Finished ${review.recap.doneSessions} of ${review.recap.scheduledSessions} in the review week, and the planning week has ${review.nextWeek.openSessions} open sessions.`;

  const phaseLine =
    review.phase === 'closing'
      ? isArabic
        ? 'النهارده الجمعة، آخر يوم في الأسبوع. دي مراجعة قفل الأسبوع وتجهيز للسبت.'
        : 'Today is Friday, the last day of the week. This closes the week and prepares for Saturday.'
      : review.phase === 'opening'
        ? isArabic
          ? 'النهارده السبت، أول يوم في أسبوع جديد. دي مراجعة الأسبوع اللي خلص وتخطيط للي بيبدأ.'
          : 'Today is Saturday, the first day of a new week. This reviews the week that ended and plans the one starting.'
        : isArabic
          ? 'المراجعة بتتفتح لوحدها الجمعة والسبت، وتقدر تفتحها هنا أي يوم. أرقام أسبوع المراجعة لحد النهارده.'
          : 'The review opens on its own on Friday and Saturday, and you can open it here any day. Review week numbers are up to today.';

  const onShare = async () => {
    try {
      await navigator.share({
        title: isArabic ? 'مراجعة الأسبوع' : 'Weekly review',
        text: shareText
      });
    } catch {
      // الطالب لغى المشاركة من نافذة النظام، مفيش حاجة تتعمل
    }
  };

  const onCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(shareText);
      setNotice(
        isArabic
          ? 'نص المراجعة اتنسخ. الصقه في المكان اللي تختاره.'
          : 'Review text copied. Paste it wherever you choose.'
      );
    } catch {
      setNotice(
        isArabic
          ? 'النسخ ما اشتغلش على جهازك. جرّب زرار المشاركة أو الواتساب لو ظاهرين.'
          : 'Copy did not work on your device. Try the share or WhatsApp button if shown.'
      );
    }
  };

  const stat = (label: string, value: string) => (
    <div className="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-2.5">
      <p className="text-[11px] font-semibold text-slate-500">{label}</p>
      <p className="mt-0.5 text-sm font-bold text-slate-900">{value}</p>
    </div>
  );

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="weekly-review-title"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
          <CalendarRange aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="weekly-review-title" className="text-sm font-bold text-slate-900">
            {isArabic ? 'مراجعة الأسبوع' : 'Weekly review'}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{summary}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{phaseLine}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
          aria-controls="weekly-review-body"
          aria-label={
            open
              ? isArabic
                ? 'اقفل مراجعة الأسبوع'
                : 'Close the weekly review'
              : isArabic
                ? 'افتح مراجعة الأسبوع'
                : 'Open the weekly review'
          }
          className="min-h-[44px] shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 flex items-center gap-1.5"
        >
          {open ? (isArabic ? 'اقفل' : 'Close') : isArabic ? 'افتح المراجعة' : 'Open review'}
          <ChevronDown
            aria-hidden="true"
            className={`w-4 h-4 text-brand-blue-dark transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div id="weekly-review-body" className="space-y-4">
          {!ready ? (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-slate-600">
                {review.actions[0]
                  ? isArabic
                    ? review.actions[0].bodyAr
                    : review.actions[0].bodyEn
                  : summary}
              </p>
              {review.actions[0] && (
                <button
                  type="button"
                  onClick={() => onAction(review.actions[0].target)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-xs font-bold"
                >
                  {isArabic ? review.actions[0].titleAr : review.actions[0].titleEn}
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-900">
                  {isArabic
                    ? `أسبوع المراجعة: ${dayLabel(review.recapStart, true)} لـ${dayLabel(review.recapEnd, true)}`
                    : `Review week: ${dayLabel(review.recapStart, false)} to ${dayLabel(review.recapEnd, false)}`}
                </h3>
                {review.recapInProgress && (
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    {isArabic
                      ? 'الأسبوع لسه ما خلصش، والأرقام دي لحد النهارده بس.'
                      : 'The week is not over yet, and these numbers are up to today only.'}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {stat(
                    isArabic ? 'جلسات خلصت' : 'Sessions finished',
                    isArabic
                      ? `${review.recap.doneSessions} من ${review.recap.scheduledSessions} مجدولة`
                      : `${review.recap.doneSessions} of ${review.recap.scheduledSessions} scheduled`
                  )}
                  {stat(
                    isArabic ? 'وقت المذاكرة' : 'Study time',
                    isArabic
                      ? minutesPhraseAr(review.recap.minutesStudied)
                      : `${review.recap.minutesStudied} minutes`
                  )}
                  {stat(
                    isArabic ? 'سلسلة المذاكرة' : 'Study streak',
                    review.recap.streakDays > 0
                      ? isArabic
                        ? daysPhraseAr(review.recap.streakDays)
                        : `${review.recap.streakDays} day${review.recap.streakDays === 1 ? '' : 's'}`
                      : isArabic
                        ? 'لسه ما بدأتش'
                        : 'Not started yet'
                  )}
                  {stat(
                    isArabic ? 'اختبارات اتعملت' : 'Quizzes taken',
                    review.recap.quizAttempts === 0
                      ? isArabic
                        ? 'مفيش اختبارات متسجلة'
                        : 'None recorded'
                      : review.accuracyAllowed &&
                          review.recap.quizAccuracyPercent !== null
                        ? isArabic
                          ? `${review.recap.quizAttempts} · الدقة ${review.recap.quizAccuracyPercent}٪`
                          : `${review.recap.quizAttempts} · ${review.recap.quizAccuracyPercent}% accuracy`
                        : `${review.recap.quizAttempts}`
                  )}
                </div>
                {guardianReportingInPlan && (
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    {isArabic
                      ? 'درجات الاختبارات وملخص التفاصيل بيروحوا لولي الأمر حسب باقتك، فهنا بتشوف عدد الاختبارات والإتمام بس.'
                      : 'Quiz scores and the detailed digest go to your guardian under your plan, so here you see quiz counts and completion only.'}
                  </p>
                )}
                {review.recap.challengeLevel !== null &&
                  review.recap.challengePercent !== null && (
                    <p className="text-[11px] leading-relaxed text-slate-600">
                      {isArabic
                        ? `تحدي أسبوع المراجعة: المستوى ${weeklyLevelLabel(review.recap.challengeLevel, true)} · ${review.recap.challengePercent}٪ من أهدافه.`
                        : `Review week challenge: ${weeklyLevelLabel(review.recap.challengeLevel, false)} level · ${review.recap.challengePercent}% of its goals.`}
                    </p>
                  )}
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-emerald-600" />
                  {isArabic ? 'اللي مشي كويس' : 'What went well'}
                </h3>
                {review.wins.bestDay || review.wins.bestSubject ? (
                  <ul className="space-y-1 text-xs leading-relaxed text-slate-600">
                    {review.wins.bestDay && (
                      <li>
                        {isArabic
                          ? `أحسن يوم: ${dayLabel(review.wins.bestDay.date, true)}، خلّصت فيه ${sessionsPhraseAr(review.wins.bestDay.completions)} (${minutesPhraseAr(review.wins.bestDay.minutes)}).`
                          : `Best day: ${dayLabel(review.wins.bestDay.date, false)}, with ${review.wins.bestDay.completions} finished session${review.wins.bestDay.completions === 1 ? '' : 's'} (${review.wins.bestDay.minutes} minutes).`}
                      </li>
                    )}
                    {review.wins.bestSubject && (
                      <li>
                        {isArabic
                          ? `أكتر مادة خلّصت فيها: ${review.wins.bestSubject.nameAr}، ${sessionsPhraseAr(review.wins.bestSubject.sessions)} (${minutesPhraseAr(review.wins.bestSubject.minutes)}).`
                          : `Most finished subject: ${review.wins.bestSubject.nameEn}, ${review.wins.bestSubject.sessions} session${review.wins.bestSubject.sessions === 1 ? '' : 's'} (${review.wins.bestSubject.minutes} minutes).`}
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-600">
                    {isArabic
                      ? 'لسه مفيش جلسات خلصت في أسبوع المراجعة، فمفيش أحسن يوم أو مادة يتقالوا بصراحة. أول جلسة تخلص هتظهر هنا.'
                      : 'No sessions finished in the review week yet, so there is no best day or subject to name honestly. The first finished session will appear here.'}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-bold text-slate-900">
                  {isArabic ? 'اللي اتعطّل' : 'What slipped'}
                </h3>
                {review.slips.overdueSessions === 0 &&
                review.slips.stoppedDays.length === 0 ? (
                  <p className="text-xs leading-relaxed text-slate-600">
                    {isArabic
                      ? 'مفيش جلسات متأجلة ولا أيام وقوف في أسبوع المراجعة. الإيقاع ماشي زي ما هو مخطط.'
                      : 'No postponed sessions and no stopped days in the review week. The pace is going as planned.'}
                  </p>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-600">
                    {isArabic
                      ? [
                          review.slips.overdueSessions > 0
                            ? `${sessionsPhraseAr(review.slips.overdueSessions)} متأجلة لحد النهارده`
                            : '',
                          review.slips.stoppedDays.length > 0
                            ? `${daysPhraseAr(review.slips.stoppedDays.length)} وقوف في أسبوع المراجعة (${review.slips.stoppedDays.map(day => dayLabel(day, true)).join('، ')})`
                            : ''
                        ]
                          .filter(Boolean)
                          .join(' · ') +
                        '. بيحصل لأي طالب، والمهم الرجوع بخطوة صغيرة مش تعويض كله مرة واحدة.'
                      : [
                          review.slips.overdueSessions > 0
                            ? `${review.slips.overdueSessions} postponed session${review.slips.overdueSessions === 1 ? '' : 's'} so far`
                            : '',
                          review.slips.stoppedDays.length > 0
                            ? `${review.slips.stoppedDays.length} stopped day${review.slips.stoppedDays.length === 1 ? '' : 's'} in the review week (${review.slips.stoppedDays.map(day => dayLabel(day, false)).join(', ')})`
                            : ''
                        ]
                          .filter(Boolean)
                          .join(' · ') +
                        '. It happens to every student, and a small step back matters more than catching up all at once.'}
                  </p>
                )}
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <h3 className="text-xs font-bold text-slate-900">
                  {isArabic
                    ? `أسبوع التخطيط: ${dayLabel(review.planningStart, true)} لـ${dayLabel(review.planningEnd, true)}`
                    : `Planning week: ${dayLabel(review.planningStart, false)} to ${dayLabel(review.planningEnd, false)}`}
                </h3>
                {review.nextWeek.openSessions > 0 ? (
                  <>
                    <p className="text-xs leading-relaxed text-slate-600">
                      {isArabic
                        ? `${sessionsPhraseAr(review.nextWeek.openSessions)} مفتوحة · ${minutesPhraseAr(review.nextWeek.openMinutes)}${review.nextWeek.firstOpenDate ? ` · أول جلسة ${dayLabel(review.nextWeek.firstOpenDate, true)}` : ''}${review.nextWeek.restDays > 0 ? ` · ${daysPhraseAr(review.nextWeek.restDays)} راحة` : ''}.`
                        : `${review.nextWeek.openSessions} open sessions · ${review.nextWeek.openMinutes} minutes${review.nextWeek.firstOpenDate ? ` · first session ${dayLabel(review.nextWeek.firstOpenDate, false)}` : ''}${review.nextWeek.restDays > 0 ? ` · ${review.nextWeek.restDays} rest day${review.nextWeek.restDays === 1 ? '' : 's'}` : ''}.`}
                    </p>
                    {review.nextWeek.subjects.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">
                        {review.nextWeek.subjects.map(subject => (
                          <li
                            key={`${subject.nameAr}-${subject.sessions}`}
                            className="rounded-full bg-slate-50 border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                          >
                            {isArabic
                              ? `${subject.nameAr}: ${sessionsPhraseAr(subject.sessions)} · ${minutesPhraseAr(subject.minutes)}`
                              : `${subject.nameEn}: ${subject.sessions} session${subject.sessions === 1 ? '' : 's'} · ${subject.minutes} minutes`}
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-600">
                    {isArabic
                      ? 'مفيش جلسات مفتوحة مجدولة في أسبوع التخطيط. لو ده مش مقصود، راجع إعداد خطتك.'
                      : 'No open sessions scheduled in the planning week. If that is not intended, review your plan setup.'}
                  </p>
                )}
                <p className="text-[11px] leading-relaxed text-slate-500">
                  {review.exam.daysLeft === null
                    ? isArabic
                      ? 'تاريخ الامتحان مش متسجل، فمفيش عد تنازلي يتحسب هنا.'
                      : 'No exam date is recorded, so there is no countdown to compute here.'
                    : review.exam.daysLeft >= 0
                      ? isArabic
                        ? `الامتحان فاضل عليه ${daysPhraseAr(review.exam.daysLeft)} (${dayLabel(review.exam.date, true)}).`
                        : `The exam is in ${review.exam.daysLeft} day${review.exam.daysLeft === 1 ? '' : 's'} (${dayLabel(review.exam.date, false)}).`
                      : isArabic
                        ? 'تاريخ الامتحان المسجل عدّى، فراجع تاريخه في إعداد خطتك لو الامتحان لسه جاي.'
                        : 'The recorded exam date has passed, so check it in your plan setup if the exam is still ahead.'}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-900">
                  {isArabic ? 'خطوات مقترحة' : 'Suggested steps'}
                </h3>
                <ul className="space-y-2">
                  {review.actions.map(action => (
                    <li
                      key={action.target}
                      className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50 border border-slate-200 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800">
                          {isArabic ? action.titleAr : action.titleEn}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                          {isArabic ? action.bodyAr : action.bodyEn}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAction(action.target)}
                        aria-label={isArabic ? action.titleAr : action.titleEn}
                        className="min-h-[44px] shrink-0 rounded-xl border border-brand-blue/40 bg-brand-blue/10 px-3.5 py-2 text-xs font-bold text-brand-blue-dark hover:bg-brand-blue/15"
                      >
                        {isArabic ? 'افتح' : 'Open'}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <details className="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-2.5">
                <summary className="min-h-[44px] cursor-pointer text-xs font-bold text-slate-700 flex items-center">
                  {isArabic ? 'شوف نص المشاركة قبل ما تبعته' : 'See the share text before sending it'}
                </summary>
                <p className="whitespace-pre-wrap break-words pb-2 text-xs leading-relaxed text-slate-800">
                  {shareText}
                </p>
              </details>
              <div className="flex flex-wrap gap-2">
                {canShare && (
                  <button
                    type="button"
                    onClick={onShare}
                    aria-label={isArabic ? 'شارك مراجعة الأسبوع' : 'Share the weekly review'}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-xs font-bold flex items-center gap-2"
                  >
                    <Share2 aria-hidden="true" className="w-4 h-4" />
                    {isArabic ? 'شارك المراجعة' : 'Share review'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCopy}
                  aria-label={isArabic ? 'انسخ نص مراجعة الأسبوع' : 'Copy the weekly review text'}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2"
                >
                  <Copy aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                  {isArabic ? 'انسخ النص' : 'Copy text'}
                </button>
                <a
                  href={whatsappShareUrl(shareText)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={isArabic ? 'ابعت مراجعة الأسبوع واتساب كنص' : 'Send the weekly review on WhatsApp as text'}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2"
                >
                  {isArabic ? 'ابعتها واتساب' : 'Send on WhatsApp'}
                </a>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                {isArabic
                  ? 'الواتساب بيفتح النص جاهز من غير رقم، وإنت اللي تختار تبعته لمين. مفيش حاجة بتتبعت من التطبيق لوحدها.'
                  : 'WhatsApp opens the text ready-made with no number; you choose who receives it. Nothing is sent by the app on its own.'}
              </p>
              {notice && (
                <p role="status" className="text-[11px] font-semibold text-slate-600">
                  {notice}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};

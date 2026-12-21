import React, { useRef, useState } from 'react';
import { ClipboardList, Undo2, X } from 'lucide-react';
import {
  diagnosticViewForAudience,
  type DiagnosticPlan,
  type SubjectDiagnostic
} from '../../lib/diagnosticPlan';
import { END_OF_SESSION_QUIZ_QUESTIONS, WEAK_THRESHOLD_PERCENT } from '../../lib/lessonWeakness';
import { dirProps } from '../../lib/bidi';
import { arabicMinutesLabel } from '../../lib/printableWeek';

interface DiagnosticPlanCardProps {
  diagnostic: DiagnosticPlan;
  isArabic: boolean;
  /**
   * تفاصيل الضعف (نسب المواد وعدد الدروس الضعيفة والتوزيع) بتظهر
   * للطالب بس لما متابعة ولي الأمر مش مشمولة في باقته. لو مشمولة،
   * الكارت بيشتغل عادي بس بكلام عام من غير نسب ولا ترتيب ضعف،
   * والتشخيص نفسه بيتحجب من شكل البيانات قبل العرض.
   */
  showDetail: boolean;
  onApply: () => void;
  canUndo: boolean;
  onUndo: () => void;
}

const WEEKDAYS_AR = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const dayLabel = (iso: string, ar: boolean): string => {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const weekday = ar ? WEEKDAYS_AR[d.getDay()] : WEEKDAYS_EN[d.getDay()];
  const date = d.toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long' });
  return `${weekday} ${date}`;
};

const minutesLabel = (minutes: number, ar: boolean): string =>
  ar ? arabicMinutesLabel(minutes) : `${minutes} min`;

/**
 * شريط دقة المادة: العلامة اللي على الشريط هي حد الضعف، فالطالب
 * يشوف المادة فوقه ولا تحته من غير ما يحسب. مادة مفيش بيانات
 * اختبار ليها شريط فاضي وكلام صريح، مش صفر.
 */
const SubjectRow: React.FC<{ subject: SubjectDiagnostic; isArabic: boolean }> = ({
  subject,
  isArabic
}) => {
  const name =
    subject.subjectNameAr ||
    (isArabic ? 'مادة مش محددة في الخطة' : 'Subject not set in the plan');
  const accuracy = subject.accuracyPercent;
  const barColor =
    accuracy === null
      ? 'bg-slate-200'
      : accuracy < WEAK_THRESHOLD_PERCENT
        ? 'bg-rose-500'
        : 'bg-emerald-500';
  const meta: string[] = [];
  if (subject.hasData) {
    meta.push(
      isArabic
        ? `${subject.lessonsTested} درس اتعمل اختبار`
        : `${subject.lessonsTested} lesson(s) quizzed`
    );
    if (subject.weakLessonCount > 0) {
      meta.push(
        isArabic
          ? `${subject.weakLessonCount} محتاج شغل`
          : `${subject.weakLessonCount} need work`
      );
    }
  }
  if (subject.remainingMinutes > 0) {
    meta.push(
      isArabic
        ? `فاضل ${arabicMinutesLabel(subject.remainingMinutes)} في الخطة`
        : `${subject.remainingMinutes} min left in the plan`
    );
  }
  if (subject.overdueSharePercent > 0) {
    meta.push(
      isArabic
        ? `${subject.overdueSharePercent}٪ من اللي فاضل متأجل`
        : `${subject.overdueSharePercent}% of what is left is postponed`
    );
  }
  if (subject.recommendedMinutes > 0) {
    meta.push(
      isArabic
        ? `مراجعة مقترحة الأسبوع ده: ${arabicMinutesLabel(subject.recommendedMinutes)}`
        : `Suggested review this week: ${subject.recommendedMinutes} min`
    );
  }
  return (
    <li className="rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 break-words text-xs font-bold text-slate-900" {...dirProps(name)}>
          {name}
        </h3>
        <span className="shrink-0 text-[11px] font-bold text-slate-600">
          {accuracy === null
            ? isArabic
              ? 'لسه مفيش بيانات اختبار'
              : 'No quiz data yet'
            : isArabic
              ? `دقة آخر اختبارات: ${accuracy}٪`
              : `Latest quiz accuracy: ${accuracy}%`}
        </span>
      </div>
      <div
        className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-label={
          accuracy === null
            ? isArabic
              ? `${name}: لسه مفيش بيانات اختبار`
              : `${name}: no quiz data yet`
            : isArabic
              ? `${name}: دقة آخر اختبارات ${accuracy}٪`
              : `${name}: latest quiz accuracy ${accuracy}%`
        }
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={accuracy ?? 0}
      >
        <div
          className={`h-full rounded-full ${barColor}`}
          style={{ width: `${accuracy ?? 0}%` }}
        />
        <span
          aria-hidden="true"
          className="absolute inset-y-0 w-0.5 bg-slate-700"
          style={{ insetInlineStart: `${WEAK_THRESHOLD_PERCENT}%` }}
        />
      </div>
      {meta.length > 0 && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{meta.join(' · ')}</p>
      )}
    </li>
  );
};

/**
 * تشخيص المواد واقتراح مراجعة الأسبوع: معاينة الأول، والتطبيق بس
 * لما الطالب يأكّد، وبعده تراجع بيرجع الخطة زي ما كانت.
 */
export const DiagnosticPlanCard: React.FC<DiagnosticPlanCardProps> = ({
  diagnostic,
  isArabic,
  showDetail,
  onApply,
  canUndo,
  onUndo
}) => {
  const [open, setOpen] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);
  const view = diagnosticViewForAudience(diagnostic, showDetail);
  const closePreview = () => {
    setOpen(false);
    requestAnimationFrame(() => openButtonRef.current?.focus());
  };

  const hasProposal = view.proposal.length > 0;
  // من غير تفاصيل ومن غير اقتراح مفيش حاجة تتقال للطالب هنا
  if (!showDetail && !hasProposal && !canUndo) return null;
  if (view.subjects.length === 0 && !canUndo) return null;

  const intro = (): string => {
    if (canUndo) {
      return isArabic
        ? 'طبّقنا مراجعة الأسبوع المقترحة على خطتك. لو مش عاجباك ارجع لخطتك اللي قبلها.'
        : 'The suggested weekly review is applied to your plan. Undo it if it does not suit you.';
    }
    if (!view.hasQuizData) {
      return isArabic
        ? `لسه مفيش تشخيص، لأن لسه ما اتسجلش اختبار درس. خلّص جلسة واعمل اختبارها السريع (${END_OF_SESSION_QUIZ_QUESTIONS} أسئلة) وهنبني التشخيص من نتيجته الحقيقية، مش من تقدير.`
        : `No diagnostic yet, because no lesson quiz is recorded. Finish a session and take its quick quiz (${END_OF_SESSION_QUIZ_QUESTIONS} questions) and we will build the diagnostic from its real result, not an estimate.`;
    }
    if (!showDetail) {
      return isArabic
        ? 'رتّبنا لك مراجعة إضافية للأسبوع الجاي ضمن وقتك اليومي وأيام راحتك. بص عليها قبل ما نطبّقها.'
        : 'We arranged extra review for the coming week within your daily time and rest days. Look it over before we apply it.';
    }
    if (!hasProposal && view.notFitted.length === 0 && view.unmatchedWeak.length === 0) {
      return isArabic
        ? 'ده تشخيص موادك من آخر اختباراتك واللي فاضل في خطتك. مفيش مراجعة إضافية مقترحة الأسبوع ده.'
        : 'This is your subject diagnostic from your latest quizzes and what is left in your plan. No extra review is suggested this week.';
    }
    return isArabic
      ? 'ده تشخيص موادك من آخر اختباراتك واللي فاضل في خطتك، وتحت اقتراح مراجعة للأسبوع الجاي موزون بالضعف والحمل. العلامة على الشريط هي حد السبعين في المية.'
      : 'This is your subject diagnostic from your latest quizzes and what is left in your plan, with a weekly review suggestion weighted by weakness and load. The mark on each bar is the seventy percent line.';
  };

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="diagnostic-plan-title"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
          <ClipboardList aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="diagnostic-plan-title" className="text-sm font-bold text-slate-900">
            {isArabic ? 'تشخيص المواد ومراجعة الأسبوع' : 'Subject diagnostic and weekly review'}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{intro()}</p>
        </div>
      </div>

      {canUndo && (
        <button
          onClick={onUndo}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
        >
          <Undo2 aria-hidden="true" className="w-4 h-4" />
          {isArabic ? 'ارجع لخطتي قبل الاقتراح' : 'Back to my plan before the suggestion'}
        </button>
      )}

      {showDetail && view.subjects.length > 0 && (
        <ul className="space-y-2">
          {view.subjects.map(subject => (
            <SubjectRow key={subject.subjectId} subject={subject} isArabic={isArabic} />
          ))}
        </ul>
      )}

      {hasProposal && !canUndo && !open && (
        <button
          ref={openButtonRef}
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls="diagnostic-plan-preview"
          className="w-full min-h-[44px] rounded-xl bg-brand-blue px-4 py-3 text-sm font-bold text-white hover:bg-brand-blue-dark"
        >
          {isArabic ? 'شوف مراجعة الأسبوع المقترحة' : 'See the suggested weekly review'}
        </button>
      )}

      {hasProposal && !canUndo && open && (
        <div className="space-y-3" id="diagnostic-plan-preview">
          <ul className="space-y-2">
            {view.proposal.map(item => (
              <li
                key={item.sessionId}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-3 text-xs"
              >
                <span
                  className="min-w-0 break-words font-semibold text-slate-800"
                  {...dirProps(isArabic ? item.titleAr : item.title)}
                >
                  {isArabic ? item.titleAr : item.title}
                </span>
                <span className="text-slate-500">{dayLabel(item.toDate, isArabic)}</span>
                <span className="text-slate-500">{minutesLabel(item.minutes, isArabic)}</span>
                <span className="rounded-full bg-brand-blue/10 px-2 py-0.5 text-[10px] font-bold text-brand-blue-dark">
                  {item.kind === 'add-review'
                    ? isArabic
                      ? 'مراجعة سريعة جديدة'
                      : 'New quick review'
                    : isArabic
                      ? `جلسة هتتقرّب من ${item.fromDate ? dayLabel(item.fromDate, true) : ''}`
                      : `Session pulled forward from ${item.fromDate ? dayLabel(item.fromDate, false) : ''}`}
                </span>
                {showDetail && item.weakPercent !== undefined && (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                    {isArabic
                      ? `آخر اختبار ${item.weakPercent}٪`
                      : `Last quiz ${item.weakPercent}%`}
                  </span>
                )}
              </li>
            ))}
          </ul>

          {view.notFitted.length > 0 && (
            <p className="text-[11px] leading-relaxed text-amber-900">
              {showDetail
                ? isArabic
                  ? `${view.notFitted.length} مراجعة ما لقتش مكان في الأسبوع ده ضمن وقتك اليومي وأيام راحتك (${arabicMinutesLabel(view.overflowMinutes)} زيادة على سعة الأسبوع)، فهتفضل لمعادها أو لأسبوع جاي.`
                  : `${view.notFitted.length} review(s) did not fit this week within your daily time and rest days (${view.overflowMinutes} min over the week capacity), so they stay for their date or a later week.`
                : isArabic
                  ? 'فيه مراجعة ما لقتش مكان في الأسبوع ده ضمن وقتك اليومي وأيام راحتك، فهتفضل لمعادها أو لأسبوع جاي.'
                  : 'Some review did not fit this week within your daily time and rest days, so it stays for its date or a later week.'}
            </p>
          )}
          {showDetail && view.unmatchedWeak.length > 0 && (
            <p className="text-[11px] leading-relaxed text-slate-500">
              {isArabic
                ? `دروس محتاجة شغل ومالها جلسة في خطتك: ${view.unmatchedWeak.map(l => l.lessonTitle).join('، ')}. مش هنخترع لها جلسة، راجعها من أسئلتها.`
                : `Lessons that need work with no session in your plan: ${view.unmatchedWeak.map(l => l.lessonTitle).join(', ')}. We will not invent a session for them; review them from their questions.`}
            </p>
          )}
          {showDetail && view.alreadyCoveredCount > 0 && (
            <p className="text-[11px] leading-relaxed text-slate-500">
              {isArabic
                ? `${view.alreadyCoveredCount} درس محتاج شغل متغطي أصلًا في أسبوعك، فما ضفناش له مراجعة تانية.`
                : `${view.alreadyCoveredCount} lesson(s) that need work are already covered in your week, so we did not add another review.`}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                onApply();
                closePreview();
              }}
              className="min-h-[44px] flex-1 rounded-xl bg-brand-blue px-4 py-3 text-sm font-bold text-white hover:bg-brand-blue-dark"
            >
              {isArabic ? 'طبّق مراجعة الأسبوع' : 'Apply the weekly review'}
            </button>
            <button
              onClick={closePreview}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100"
            >
              <X aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'خلي خطتي زي ما هي' : 'Keep my plan as it is'}
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            {isArabic
              ? 'التطبيق بيقرّب جلسات موجودة وبيضيف مراجعات سريعة في السعة الفاضية بس، ومفيش جلسة بتضيع. تقدر ترجع لخطتك قبل الاقتراح طول ما الصفحة مفتوحة.'
              : 'Applying only pulls existing sessions forward and adds quick reviews in free capacity. No session is lost, and you can undo it while this page stays open.'}
          </p>
        </div>
      )}

      {!hasProposal && !canUndo && view.hasQuizData && view.notFitted.length > 0 && (
        <p className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
          {showDetail
            ? isArabic
              ? `فيه مراجعة محتاجاها موادك (${arabicMinutesLabel(view.overflowMinutes)}) بس الأسبوع ده مفيهوش سعة فاضية ضمن وقتك اليومي وأيام راحتك. زوّد وقت المذاكرة اليومي لو تقدر وجرّب تاني.`
              : `Your subjects need review (${view.overflowMinutes} min) but this week has no free capacity within your daily time and rest days. Increase your daily study time if you can and try again.`
            : isArabic
              ? 'الأسبوع ده مفيهوش سعة فاضية لمراجعة إضافية ضمن وقتك اليومي وأيام راحتك.'
              : 'This week has no free capacity for extra review within your daily time and rest days.'}
        </p>
      )}
    </section>
  );
};

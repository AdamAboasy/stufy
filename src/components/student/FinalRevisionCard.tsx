import React, { useRef, useState } from 'react';
import { CalendarRange, Undo2, X } from 'lucide-react';
import {
  finalRevisionViewForAudience,
  type FinalRevisionBlock,
  type FinalRevisionDay,
  type FinalRevisionPlan
} from '../../lib/finalRevision';
import { dirProps } from '../../lib/bidi';
import { arabicMinutesLabel } from '../../lib/printableWeek';

interface FinalRevisionCardProps {
  proposal: FinalRevisionPlan;
  isArabic: boolean;
  /**
   * تفاصيل الضعف (دروس ضعيفة وعدّادات دفتر الأخطاء وأوزان المواد)
   * بتظهر للطالب بس لما متابعة ولي الأمر مش مشمولة في باقته. لو
   * مشمولة، الكارت بيشتغل عادي بس بكلام عام، والتفاصيل بتتحجب من
   * شكل البيانات قبل العرض.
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

const blockKindLabel = (block: FinalRevisionBlock, ar: boolean): string => {
  switch (block.kind) {
    case 'mock':
      return ar ? 'امتحان تجريبي شامل' : 'Full mock exam';
    case 'mistake-retry':
      return ar ? 'إعادة من دفتر الأخطاء' : 'Mistake notebook retry';
    case 'add-review':
    case 'buffer-review':
      return ar ? 'مراجعة أخيرة جديدة' : 'New final review';
    case 'spaced-review':
      return ar ? 'مراجعة متباعدة' : 'Spaced review';
    default:
      return ar ? 'مراجعة من خطتك' : 'Revision from your plan';
  }
};

const DayRow: React.FC<{
  day: FinalRevisionDay;
  isArabic: boolean;
  showDetail: boolean;
}> = ({ day, isArabic, showDetail }) => {
  const heading = day.isRestDay
    ? isArabic
      ? 'يوم راحة'
      : 'Rest day'
    : day.isBufferDay
      ? isArabic
        ? 'يوم تخفيف قبل الامتحان'
        : 'Light day before the exam'
      : day.focusSubjectNameAr
        ? isArabic
          ? `تركيز اليوم: ${day.focusSubjectNameAr}`
          : `Focus: ${day.focusSubjectNameAr}`
        : isArabic
          ? 'يوم مراجعة'
          : 'Revision day';
  return (
    <li className="rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h3 className="text-xs font-bold text-slate-900">
          {dayLabel(day.date, isArabic)} · <span {...dirProps(heading)}>{heading}</span>
        </h3>
        {!day.isRestDay && (
          <span className="text-[11px] font-bold text-slate-600">
            {minutesLabel(day.totalMinutes, isArabic)}
            {day.overCap
              ? isArabic
                ? '، فوق وقتك اليومي أصلًا'
                : ', already over your daily time'
              : ''}
          </span>
        )}
      </div>
      {day.isBufferDay && !day.isRestDay && (
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          {isArabic
            ? 'مفيش دروس جديدة اليوم ده، مراجعة خفيفة بس وسيب وقتك للراحة.'
            : 'No new lessons today, light review only, and keep time to rest.'}
        </p>
      )}
      {day.blocks.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {day.blocks.map(block => (
            <li
              key={`${block.sessionId}-${block.toDate}`}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
            >
              <span
                className="min-w-0 break-words font-semibold text-slate-800"
                {...dirProps(isArabic ? block.titleAr : block.title)}
              >
                {isArabic ? block.titleAr : block.title}
              </span>
              <span className="text-slate-500">{minutesLabel(block.minutes, isArabic)}</span>
              <span className="rounded-full bg-brand-blue/10 px-2 py-0.5 text-[10px] font-bold text-brand-blue-dark">
                {blockKindLabel(block, isArabic)}
              </span>
              {block.fromDate && block.fromDate !== block.toDate && (
                <span className="text-[10px] text-slate-500">
                  {isArabic
                    ? `كانت ${dayLabel(block.fromDate, true)}`
                    : `was ${dayLabel(block.fromDate, false)}`}
                </span>
              )}
              {showDetail && block.weakPercent !== undefined && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                  {isArabic
                    ? `آخر اختبار ${block.weakPercent}٪`
                    : `Last quiz ${block.weakPercent}%`}
                </span>
              )}
              {showDetail && block.mistakeCount !== undefined && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  {isArabic
                    ? `${block.mistakeCount} سؤال مستحق`
                    : `${block.mistakeCount} due question(s)`}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {!day.isRestDay && day.blocks.length === 0 && day.existingMinutes > 0 && (
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          {isArabic
            ? `جلسات خطتك في اليوم ده زي ما هي (${arabicMinutesLabel(day.existingMinutes)}).`
            : `Your plan sessions stay as they are today (${day.existingMinutes} min).`}
        </p>
      )}
    </li>
  );
};

/**
 * المراجعة الأخيرة لباقي الأيام قبل الامتحان: معاينة يوم بيوم الأول،
 * والتطبيق بس لما الطالب يأكّد، وبعده تراجع بيرجع الخطة زي ما كانت.
 * بيظهر في شهر المراجعة وأسبوع الامتحان، ومعاينة مبكرة موسومة
 * بصراحة قبلها لحد ٤٥ يوم.
 */
export const FinalRevisionCard: React.FC<FinalRevisionCardProps> = ({
  proposal,
  isArabic,
  showDetail,
  onApply,
  canUndo,
  onUndo
}) => {
  const [open, setOpen] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);
  const view = finalRevisionViewForAudience(proposal, showDetail);
  const closePreview = () => {
    setOpen(false);
    requestAnimationFrame(() => openButtonRef.current?.focus());
  };

  if (view.mode === 'too-early' || view.mode === 'done') return null;

  const hasProposal = view.changed;
  const daysLeft = view.daysLeft ?? 0;

  const intro = (): string => {
    if (view.mode === 'no-date') {
      return isArabic
        ? 'لسه ما حددتش يوم الامتحان، فمش هنوزّع مراجعة أخيرة على أيام مش عارفين آخرها. حدد التاريخ في خطتك وهنرتّب باقي الأيام لحد الامتحان.'
        : 'No exam date is set, so we will not spread a final revision over days with no known end. Set the date in your plan and we will arrange the remaining days up to the exam.';
    }
    if (canUndo) {
      return isArabic
        ? 'طبّقنا ترتيب المراجعة الأخيرة على باقي أيامك قبل الامتحان. لو مش عاجبك ارجع لخطتك اللي قبلها.'
        : 'The final revision arrangement is applied to your remaining days before the exam. Undo it if it does not suit you.';
    }
    if (view.mode === 'preview') {
      return isArabic
        ? `دي معاينة مبكرة: الامتحان بعد ${daysLeft} يوم، ولسه ما دخلناش شهر المراجعة الأخيرة. ده شكل توزيع باقي الأيام لو بدأنا من دلوقتي، وتقدر تطبّقه أو تستنى لما يقرب الامتحان.`
        : `This is an early preview: the exam is in ${daysLeft} days and the final revision month has not started yet. This is how the remaining days would spread if we started now; apply it or wait until the exam is closer.`;
    }
    if (!hasProposal && view.blocks.length === 0) {
      return isArabic
        ? 'باقي أيامك قبل الامتحان مرتّبة في خطتك أصلًا، ومفيش مراجعة إضافية لقينا لها مكان ضمن وقتك اليومي وأيام راحتك.'
        : 'Your remaining days before the exam are already arranged in your plan, and no extra review fits within your daily time and rest days.';
    }
    return showDetail
      ? isArabic
        ? `وزّعنا باقي أيامك قبل الامتحان على المواد حسب اللي فاضل في كل مادة والمتأجل والدروس اللي محتاجة شغل وأسئلة دفتر الأخطاء المستحقة، ضمن وقتك اليومي وأيام راحتك. بص على التوزيع يوم بيوم قبل ما نطبّقه.`
        : 'We spread your remaining days before the exam across subjects by what is left in each, what is postponed, lessons that need work, and due mistake-notebook questions, within your daily time and rest days. Look at the day-by-day spread before we apply it.'
      : isArabic
        ? 'وزّعنا باقي أيامك قبل الامتحان على المواد حسب اللي فاضل في خطتك، ضمن وقتك اليومي وأيام راحتك، وسيبنا اليوم اللي قبل الامتحان خفيف. بص على التوزيع يوم بيوم قبل ما نطبّقه.'
        : 'We spread your remaining days before the exam across subjects by what is left in your plan, within your daily time and rest days, and kept the day before the exam light. Look at the day-by-day spread before we apply it.';
  };

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="final-revision-title"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
          <CalendarRange aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="final-revision-title" className="text-sm font-bold text-slate-900">
            {isArabic ? 'المراجعة الأخيرة لباقي الأيام' : 'Final revision for the remaining days'}
          </h2>
          {view.mode === 'preview' && (
            <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
              {isArabic ? 'معاينة مبكرة' : 'Early preview'}
            </span>
          )}
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{intro()}</p>
        </div>
      </div>

      {canUndo && (
        <button
          onClick={onUndo}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
        >
          <Undo2 aria-hidden="true" className="w-4 h-4" />
          {isArabic ? 'ارجع لخطتي قبل الترتيب' : 'Back to my plan before the arrangement'}
        </button>
      )}

      {showDetail && view.subjects.length > 0 && view.mode !== 'no-date' && (
        <ul className="space-y-1.5">
          {view.subjects.map(subject => (
            <li
              key={subject.subjectId}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-2.5 text-xs"
            >
              <span
                className="font-bold text-slate-900"
                {...dirProps(subject.subjectNameAr || subject.subjectId)}
              >
                {subject.subjectNameAr ||
                  (isArabic ? 'مادة مش محددة في الخطة' : 'Subject not set in the plan')}
              </span>
              <span className="text-slate-500">
                {isArabic
                  ? `نصيبها المقترح ${arabicMinutesLabel(subject.allocatedMinutes)} في ${subject.focusDays.length} يوم تركيز`
                  : `Suggested share ${subject.allocatedMinutes} min over ${subject.focusDays.length} focus day(s)`}
              </span>
              {subject.weakLessonCount > 0 && (
                <span className="text-slate-500">
                  {isArabic
                    ? `${subject.weakLessonCount} درس محتاج شغل`
                    : `${subject.weakLessonCount} lesson(s) need work`}
                </span>
              )}
              {subject.dueMistakeCount > 0 && (
                <span className="text-slate-500">
                  {isArabic
                    ? `${subject.dueMistakeCount} سؤال غلط مستحق`
                    : `${subject.dueMistakeCount} due mistake question(s)`}
                </span>
              )}
              {subject.overdueMinutes > 0 && (
                <span className="text-slate-500">
                  {isArabic
                    ? `متأجل ${arabicMinutesLabel(subject.overdueMinutes)}`
                    : `${subject.overdueMinutes} min postponed`}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {view.days.length > 0 && !canUndo && !open && (
        <button
          ref={openButtonRef}
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls="final-revision-preview"
          className="w-full min-h-[44px] rounded-xl bg-brand-blue px-4 py-3 text-sm font-bold text-white hover:bg-brand-blue-dark"
        >
          {isArabic ? 'شوف توزيع باقي الأيام' : 'See the remaining-days spread'}
        </button>
      )}

      {view.days.length > 0 && !canUndo && open && (
        <div className="space-y-3" id="final-revision-preview">
          <ul className="space-y-2">
            {view.days.map(day => (
              <DayRow key={day.date} day={day} isArabic={isArabic} showDetail={showDetail} />
            ))}
          </ul>

          {view.mockSkipped.length > 0 && (
            <p className="text-[11px] leading-relaxed text-amber-900">
              {isArabic
                ? `امتحان تجريبي ما اتحطش في ${view.mockSkipped
                    .map(m => dayLabel(m.targetDate, true))
                    .join(' و')} لأن اليوم ده ${
                    view.mockSkipped.some(m => m.reason === 'rest-day')
                      ? 'يوم راحة أو مفيهوش سعة كفاية ضمن وقتك اليومي'
                      : 'مفيهوش سعة كفاية ضمن وقتك اليومي'
                  }.`
                : `A mock exam was not placed on ${view.mockSkipped
                    .map(m => dayLabel(m.targetDate, false))
                    .join(' and ')} because that day is a rest day or has no room within your daily time.`}
            </p>
          )}
          {view.notFitted.length > 0 && (
            <p className="text-[11px] leading-relaxed text-amber-900">
              {showDetail
                ? isArabic
                  ? `${view.notFitted.length} مراجعة ما لقتش مكان قبل الامتحان ضمن وقتك اليومي وأيام راحتك (${arabicMinutesLabel(view.overflowMinutes)} زيادة على السعة)، فهتفضل في معادها أو من غير جلسة جديدة. زوّد وقت المذاكرة اليومي لو تقدر.`
                  : `${view.notFitted.length} review(s) did not fit before the exam within your daily time and rest days (${view.overflowMinutes} min over capacity), so they stay on their date or without a new session. Increase your daily study time if you can.`
                : isArabic
                  ? 'فيه مراجعة ما لقتش مكان قبل الامتحان ضمن وقتك اليومي وأيام راحتك، فهتفضل في معادها أو من غير جلسة جديدة.'
                  : 'Some review did not fit before the exam within your daily time and rest days, so it stays on its date or without a new session.'}
            </p>
          )}
          {showDetail && view.unmatchedWeak.length > 0 && (
            <p className="text-[11px] leading-relaxed text-slate-500">
              {isArabic
                ? `دروس محتاجة شغل ومالها جلسة في خطتك: ${view.unmatchedWeak.map(l => l.lessonTitle).join('، ')}. مش هنخترع لها جلسة، راجعها من أسئلتها.`
                : `Lessons that need work with no session in your plan: ${view.unmatchedWeak.map(l => l.lessonTitle).join(', ')}. We will not invent a session for them; review them from their questions.`}
            </p>
          )}

          {hasProposal && (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  onApply();
                  closePreview();
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-brand-blue px-4 py-3 text-sm font-bold text-white hover:bg-brand-blue-dark"
              >
                {isArabic ? 'طبّق ترتيب المراجعة الأخيرة' : 'Apply the final revision arrangement'}
              </button>
              <button
                onClick={closePreview}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                <X aria-hidden="true" className="w-4 h-4" />
                {isArabic ? 'خلي خطتي زي ما هي' : 'Keep my plan as it is'}
              </button>
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-slate-500">
            {isArabic
              ? 'التطبيق بيقرّب جلسات مراجعة موجودة وبيضيف مراجعات أخيرة وامتحانات تجريبية في السعة الفاضية بس، ومفيش جلسة بتضيع. تقدر ترجع لخطتك قبل الترتيب طول ما الصفحة مفتوحة.'
              : 'Applying only pulls existing revision sessions forward and adds final reviews and mock exams in free capacity. No session is lost, and you can undo it while this page stays open.'}
          </p>
        </div>
      )}
    </section>
  );
};

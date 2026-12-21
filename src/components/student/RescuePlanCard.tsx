import React, { useRef, useState } from 'react';
import { LifeBuoy, Undo2, X } from 'lucide-react';
import type { RescuePreview, RescueReason } from '../../lib/rescuePlan';
import { dirProps } from '../../lib/bidi';
import { arabicMinutesLabel } from '../../lib/printableWeek';

interface RescuePlanCardProps {
  preview: RescuePreview;
  isArabic: boolean;
  /**
   * تفاصيل الضعف والتوقف بتظهر للطالب بس لما متابعة ولي الأمر مش مشمولة
   * في باقته (نفس قاعدة الإنذار المبكر ونقاط الضعف). لو مشمولة، الكارت
   * بيشتغل عادي بس بكلام عام من غير نسب ولا أسباب ضعف.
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

const reasonLabel = (reason: RescueReason, ar: boolean, showDetail: boolean, weakPercent?: number): string => {
  if (reason === 'overdue') return ar ? 'متأجلة' : 'Postponed';
  if (reason === 'review-due') return ar ? 'مراجعة مستحقة' : 'Review due';
  if (!showDetail) return ar ? 'أولوية مراجعة' : 'Review priority';
  return ar
    ? `ضعيفة${weakPercent !== undefined ? ` · آخر اختبار ${weakPercent}٪` : ''}`
    : `Weak${weakPercent !== undefined ? ` · last quiz ${weakPercent}%` : ''}`;
};

/**
 * خطة إنقاذ ٧ أيام: معاينة الأول، والتطبيق بس لما الطالب يأكّد.
 * الخطة الأصلية ما بتتمسحش، وبعد التطبيق فيه تراجع بيرجعها زي ما كانت.
 */
export const RescuePlanCard: React.FC<RescuePlanCardProps> = ({
  preview,
  isArabic,
  showDetail,
  onApply,
  canUndo,
  onUndo
}) => {
  const [open, setOpen] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);
  // قفل المعاينة (تطبيق أو إلغاء) بيشيل الزرار المضغوط من الصفحة،
  // فالتركيز يرجع لزرار «شوف خطة الإنقاذ» بدل ما يضيع على body
  const closePreview = () => {
    setOpen(false);
    requestAnimationFrame(() => openButtonRef.current?.focus());
  };
  if (!preview.needed && !canUndo) return null;

  const triggerLine = (): string => {
    if (!showDetail) {
      return isArabic
        ? 'رتّبنا لك الأسبوع الجاي بالأولوية، بص عليه قبل ما نطبّقه.'
        : 'We reordered your coming week by priority. Look it over before we apply it.';
    }
    const parts: string[] = [];
    if (preview.triggers.includes('stopped')) parts.push(isArabic ? 'وقفت كام يوم' : 'you paused for a few days');
    if (preview.triggers.includes('behind') || preview.triggers.includes('overdue')) {
      parts.push(isArabic ? 'فيه جلسات اتأجلت' : 'some sessions were postponed');
    }
    if (preview.triggers.includes('weak')) parts.push(isArabic ? 'فيه دروس محتاجة شغل' : 'some lessons need work');
    if (preview.triggers.includes('review-due')) parts.push(isArabic ? 'فيه مراجعات مستحقة' : 'reviews are due');
    if (preview.triggers.includes('exam-soon') && preview.examDaysLeft !== null) {
      parts.push(
        isArabic ? `الامتحان بعد ${preview.examDaysLeft} يوم` : `the exam is in ${preview.examDaysLeft} day(s)`
      );
    }
    return isArabic
      ? `${parts.join('، و')}. دي خطة ٧ أيام بالأولوية، بص عليها قبل ما نطبّقها.`
      : `${parts.join(', and ')}. Here is a 7-day priority plan, look it over before we apply it.`;
  };

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="rescue-plan-title"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
          <LifeBuoy aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="rescue-plan-title" className="text-sm font-bold text-slate-900">
            {isArabic ? 'خطة إنقاذ ٧ أيام' : '7-day rescue plan'}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {canUndo
              ? isArabic
                ? 'طبّقنا خطة الإنقاذ على أسبوعك. لو مش عاجباك ارجع لخطتك اللي قبلها.'
                : 'The rescue plan is applied to your week. Undo it if it does not suit you.'
              : triggerLine()}
          </p>
        </div>
      </div>

      {canUndo && (
        <button
          onClick={onUndo}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
        >
          <Undo2 aria-hidden="true" className="w-4 h-4" />
          {isArabic ? 'ارجع لخطتي قبل الإنقاذ' : 'Back to my plan before the rescue'}
        </button>
      )}

      {preview.needed && !canUndo && !open && (
        <button
          ref={openButtonRef}
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls="rescue-plan-preview"
          className="w-full min-h-[44px] rounded-xl bg-brand-blue px-4 py-3 text-sm font-bold text-white hover:bg-brand-blue-dark"
        >
          {isArabic ? 'شوف خطة الإنقاذ' : 'See the rescue plan'}
        </button>
      )}

      {preview.needed && !canUndo && open && (
        <div className="space-y-3" id="rescue-plan-preview">
          {preview.placed.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
              {isArabic
                ? 'مفيش جلسات أولوية لقينا لها مكان في الأسبوع الجاي ضمن وقتك اليومي وأيام راحتك، فخطتك هتفضل زي ما هي. زوّد وقت المذاكرة اليومي لو تقدر وجرّب تاني.'
                : 'No priority session fits into the coming week within your daily time and rest days, so your plan stays as it is. Increase your daily study time if you can and try again.'}
            </p>
          ) : (
            <ul className="space-y-2">
              {preview.days.map(day => (
                <li key={day.date} className="rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900">{dayLabel(day.date, isArabic)}</h3>
                    <span className="text-[11px] text-slate-500">
                      {day.isRestDay
                        ? isArabic ? 'يوم راحة' : 'Rest day'
                        : isArabic
                          ? arabicMinutesLabel(day.totalMinutes)
                          : `${day.totalMinutes} min`}
                    </span>
                  </div>
                  {day.items.length > 0 ? (
                    <ul className="mt-2 space-y-1.5">
                      {day.items.map(item => (
                        <li key={item.sessionId} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span
                            className="font-semibold text-slate-800 min-w-0 break-words"
                            {...dirProps(isArabic ? item.titleAr : item.title)}
                          >
                            {isArabic ? item.titleAr : item.title}
                          </span>
                          <span className="text-slate-500">
                            {isArabic ? arabicMinutesLabel(item.minutes) : `${item.minutes} min`}
                          </span>
                          {item.reasons.map(reason => (
                            <span
                              key={reason}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                reason === 'overdue'
                                  ? 'bg-amber-100 text-amber-900'
                                  : reason === 'weak'
                                    ? 'bg-rose-100 text-rose-900'
                                    : 'bg-brand-blue/10 text-brand-blue-dark'
                              }`}
                            >
                              {reasonLabel(reason, isArabic, showDetail, item.weakPercent)}
                            </span>
                          ))}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    !day.isRestDay && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        {isArabic ? 'جلساتك العادية زي ما هي في اليوم ده.' : 'Your regular sessions stay as they are.'}
                      </p>
                    )
                  )}
                </li>
              ))}
            </ul>
          )}

          {preview.displaced.length > 0 && (
            <p className="text-[11px] leading-relaxed text-slate-500">
              {isArabic
                ? `${preview.displaced.length} جلسة عادية هتتنقل لبعد الأسبوع عشان تفضّي مكان للأولوية، ومفيش جلسة هتضيع.`
                : `${preview.displaced.length} regular session(s) move to after this week to make room for the priorities. No session is lost.`}
            </p>
          )}
          {preview.notFitted.length > 0 && (
            <p className="text-[11px] leading-relaxed text-amber-900">
              {isArabic
                ? `${preview.notFitted.length} جلسة أولوية ملقتش مكان في الأسبوع ده وهتفضل في معادها.`
                : `${preview.notFitted.length} priority session(s) did not fit this week and stay on their dates.`}
            </p>
          )}
          {preview.overflowDays.length > 0 && (
            <p className="text-[11px] leading-relaxed text-amber-900">
              {isArabic
                ? 'فيه يوم هيعدّي وقتك اليومي لأن جلسة ملقتش مكان تاني قبل الامتحان.'
                : 'One day will exceed your daily time because a session had nowhere else to go before the exam.'}
            </p>
          )}
          {showDetail && preview.unmatchedWeak.length > 0 && (
            <p className="text-[11px] leading-relaxed text-slate-500">
              {isArabic
                ? `دروس ضعيفة مالها جلسة جاية في خطتك: ${preview.unmatchedWeak.map(l => l.lessonTitle).join('، ')}. مش هنخترع لها جلسة، راجعها من أسئلتها.`
                : `Weak lessons with no upcoming session in your plan: ${preview.unmatchedWeak.map(l => l.lessonTitle).join(', ')}. We will not invent a session for them; review them from their questions.`}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {preview.changed && (
              <button
                onClick={() => {
                  onApply();
                  closePreview();
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-brand-blue px-4 py-3 text-sm font-bold text-white hover:bg-brand-blue-dark"
              >
                {isArabic ? 'طبّق خطة الإنقاذ' : 'Apply the rescue plan'}
              </button>
            )}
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
              ? 'التطبيق بيحرّك جلسات الأسبوع ده بس، وبعدها تقدر ترجع لخطتك قبل الإنقاذ طول ما الصفحة مفتوحة.'
              : 'Applying only moves this week’s sessions, and you can undo it while this page stays open.'}
          </p>
        </div>
      )}
    </section>
  );
};

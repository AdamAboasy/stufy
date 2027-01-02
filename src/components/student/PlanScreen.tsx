import React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { GeneratedPlan, StudySession } from '../../types';
import { Calendar, CheckCircle, FileText, RefreshCw, Trash2 } from 'lucide-react';
import { MANIFEST_STALE_MS } from '../../lib/queryClient';
import { attachPapersToPlan, loadPaperMap, papersFor } from '../../lib/paperRevision';
import { kindStyles } from '../../lib/sessionKind';
import { formatDateAr } from '../../lib/planEngine';
import { LazyCardBoundary, LazyCardFallback } from '../LazyCardFallback';
// ورقة الأسبوع المطبوعة بتتحمّل لوحدها بعد ما شاشة الخطة ترسم
const PrintableWeek = React.lazy(() =>
  import('./PrintableWeek').then(m => ({ default: m.PrintableWeek }))
);
// تصدير التقويم كسول زي ورقة الأسبوع: مش بيتنزّل إلا لما شاشة الخطة تفتح
const CalendarExportCard = React.lazy(() =>
  import('./CalendarExportCard').then(m => ({ default: m.CalendarExportCard }))
);

interface PlanScreenProps {
  plan: GeneratedPlan | null;
  isArabic: boolean;
  progress: number;
  /** لورقة الأسبوع المطبوعة: الاسم والسنة وأيام الراحة والنهارده */
  today: string;
  studentName?: string;
  stageLabel?: string;
  daysOff?: number[];
  /** مواد أبوابها تقديرية لأن فهرس كتاب الوزارة مش منشور */
  estimatedSubjects: number;
  onDelete: () => void;
  onToggleSession: (session: StudySession) => void;
  onRebuild: () => void;
}

/** جدول المذاكرة كامل: قائمة يوم بيوم على الموبايل، مش جدول بيتسحب أفقي */
export const PlanScreen: React.FC<PlanScreenProps> = ({ plan, isArabic, progress, today, studentName, stageLabel, daysOff, estimatedSubjects, onDelete, onToggleSession, onRebuild }) => {
  // الأوراق بتتحط في الجدول بعد دروسها كبند مراجعة. الخطة نفسها مش بتتعدل في
  // مكانها: اللي بيتعرض هو الخطة + بنود الأوراق اللي استحقت (paperRevision.ts).
  const paperMapQuery = useQuery({ queryKey: ['paper-map'], queryFn: loadPaperMap, staleTime: MANIFEST_STALE_MS });
  const papers = React.useMemo(() => {
    const map = paperMapQuery.data;
    if (!map || !plan) return [];
    // الخطة القديمة ممكن مايكونش فيها `stageId`؛ هوية الدرس في الجلسة بتبدأ
    // بالمرحلة، فبناخدها من هناك بدل ما الأوراق تختفي بصمت.
    const stageId = plan.stageId ?? plan.sessions.find(session => session.lessonId)?.lessonId?.split('|')[0];
    if (!stageId) return [];
    const subjects = new Set(plan.sessions.map(session => session.subjectId).filter(Boolean) as string[]);
    return papersFor(map, { stageId }).filter(paper => subjects.size === 0 || subjects.has(paper.subject));
  }, [paperMapQuery.data, plan]);

  const schedule = React.useMemo(() => {
    if (!plan) return null;
    const completed = plan.sessions.filter(session => session.isCompleted && session.lessonId).map(session => session.lessonId!);
    const subjectNames = Object.fromEntries(
      plan.sessions.filter(session => session.subjectId).map(session => [session.subjectId!, session.subjectNameAr ?? ''])
    );
    return attachPapersToPlan(plan, papers, completed, { subjectNames }).plan;
  }, [plan, papers]);

  const days = schedule
    ? Array.from(new Set(schedule.sessions.map(s => s.date))).sort()
    : [];
  return (
          <div className="space-y-4">
            {estimatedSubjects > 0 && (
              <p className="rounded-2xl border border-amber-300/50 bg-amber-50/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-900">
                {isArabic
                  ? `${estimatedSubjects} مادة في خطتك أبوابها تقديرية، لأن الوزارة ما نشرتش فهرس كتابها للترم ده. شوفها في «منهجي».`
                  : `${estimatedSubjects} subject(s) in your plan have estimated topics, because the ministry has not published their book index for this term. See them in Curriculum.`}
              </p>
            )}

            {plan && (plan.warningAr || plan.warningEn) && (
              <div className="rounded-2xl border border-amber-300/30 bg-amber-50/30 px-4 py-3 text-xs text-amber-800 font-semibold">
                {isArabic ? plan.warningAr : plan.warningEn}
              </div>
            )}
            {!plan ? (
              <div className="panel rounded-3xl border border-slate-200 p-8 text-center space-y-3">
                <Calendar aria-hidden="true" className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-sm text-slate-600 font-bold">{isArabic ? 'لسه ما اتظبطش جدولك' : 'No schedule yet'}</p>
                <button
                  onClick={() => onRebuild()}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold"
                >
                  {isArabic ? 'اختار سنتك وابدأ' : 'Pick your year & start'}
                </button>
              </div>
            ) : (
              <>
                {/* Plan header */}
                <div className="panel rounded-3xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 break-words">{plan.bookTitle}</h2>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {plan.subject} • {plan.chapters.length} {isArabic ? 'باب' : 'topics'} •{' '}
                        {plan.dailyMinutes / 60} {isArabic ? 'ساعة/يوم' : 'h/day'}
                      </p>
                    </div>
                    <button
                      onClick={onDelete}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-red-50/60 text-red-700 border border-red-300/30 shrink-0"
                      aria-label={isArabic ? 'حذف الخطة' : 'Delete plan'}
                      title={isArabic ? 'حذف الخطة' : 'Delete plan'}
                    >
                      <Trash2 aria-hidden="true" className="w-4 h-4" />
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-500">{isArabic ? 'تقدم الخطة' : 'Plan progress'}</span>
                      <span className="font-bold text-brand-blue-dark">{progress}%</span>
                    </div>
                    <div
                      className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden"
                      role="progressbar"
                      aria-label={isArabic ? 'تقدم الخطة' : 'Plan progress'}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress)}
                    >
                      <div
                        className="bg-gradient-to-r from-brand-blue to-emerald-400 h-full transition-all duration-500"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">{isArabic ? 'البداية' : 'Start'}</div>
                      <div className="text-[11px] font-bold text-slate-900 font-mono">{plan.startDate.slice(5)}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">{isArabic ? 'نهاية القراءة' : 'First pass'}</div>
                      <div className="text-[11px] font-bold text-slate-900 font-mono">{plan.firstPassEndDate.slice(5)}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">{isArabic ? 'الامتحان' : 'Exam'}</div>
                      <div className="text-[11px] font-bold text-blue-700 font-mono">{plan.examDate.slice(5)}</div>
                    </div>
                  </div>
                </div>

                {/* Revision rounds */}
                {plan.rounds.length > 0 && (
                  <div className="panel rounded-3xl border border-slate-200 p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <RefreshCw aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                      {isArabic ? 'جولات المراجعة' : 'Revision rounds'}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {plan.rounds.map(r => (
                        <div key={r.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30">
                              {isArabic ? `جولة ${r.roundNumber}` : `Round ${r.roundNumber}`}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {isArabic
                                ? (r.status === 'Completed' ? 'خلصت' : r.status === 'In Progress' ? 'شغالة' : 'لسه')
                                : r.status}
                            </span>
                          </div>
                          <h4 className="text-[11px] font-bold text-slate-900 leading-snug">{isArabic ? r.titleAr : r.title}</h4>
                          <div className="text-[10px] text-slate-500 font-mono">{r.startDate} → {r.targetDate}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* أسبوعك على ورقة: طباعة A4 + مشاركة نصية */}
                <React.Suspense
                  fallback={
                    <LazyCardFallback isArabic={isArabic} labelAr="ورقة أسبوعك" labelEn="your printable week" />
                  }
                >
                <PrintableWeek
                  plan={plan}
                  today={today}
                  isArabic={isArabic}
                  studentName={studentName}
                  stageLabel={stageLabel}
                  daysOff={daysOff}
                />
                </React.Suspense>

                {/* الخطة في تقويم الموبايل: ملف .ics بتنبيهات */}
                <LazyCardBoundary isArabic={isArabic} labelAr="تصدير التقويم" labelEn="Calendar export">
                <React.Suspense
                  fallback={
                    <LazyCardFallback isArabic={isArabic} labelAr="تصدير التقويم" labelEn="calendar export" />
                  }
                >
                <CalendarExportCard plan={plan} today={today} isArabic={isArabic} />
                </React.Suspense>
                </LazyCardBoundary>

                {/* Full schedule grouped by date */}
                <div className="panel rounded-3xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{isArabic ? 'جدول المذاكرة كامل' : 'Full schedule'}</h3>
                    <span className="text-[11px] text-slate-500 font-mono">
                      {plan.sessions.length} {isArabic ? 'جلسة' : 'sessions'} · {days.length} {isArabic ? 'يوم' : 'days'}
                    </span>
                  </div>

                  <div className="max-h-[26rem] overflow-y-auto pe-1 space-y-3">
                    {days.map(date => {
                      const daySessions = (schedule ?? plan).sessions.filter(s => s.date === date);
                      const done = daySessions.filter(s => s.isCompleted).length;
                      const minutes = daySessions.reduce((sum, s) => sum + s.durationMinutes, 0);
                      return (
                        <section key={date} aria-label={date}>
                          <div className="sticky top-0 z-10 flex items-baseline justify-between gap-2 bg-surface/95 py-1">
                            <h4 className="text-[11px] font-black text-slate-700">{formatDateAr(date)}</h4>
                            <span className="text-[10px] text-slate-500">
                              {done}/{daySessions.length} · {minutes} {isArabic ? 'دقيقة' : 'min'}
                            </span>
                          </div>
                          <ul className="space-y-1.5">
                            {daySessions.map(session => {
                              const st = kindStyles(session.kind);
                              if (session.paper) {
                                // ورقة مراجعة: بند مستقل، بيتفتح من «أسئلتي» بعد
                                // دروسه، ومش بيتعلّم خلص من هنا لأنه مش جلسة خطة.
                                return (
                                  <li key={session.id}>
                                    <div className="w-full min-h-[44px] p-2.5 rounded-xl border border-brand-blue/40 bg-white text-start flex items-center gap-2.5">
                                      <FileText aria-hidden="true" className="w-4 h-4 shrink-0 text-brand-blue-dark" />
                                      <span className="min-w-0 flex-1">
                                        <span className="block text-[11px] font-semibold leading-snug text-slate-800">
                                          {isArabic ? session.titleAr : session.title}
                                        </span>
                                        <span className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 mt-0.5">
                                          <span className="px-1 rounded bg-brand-blue/15 text-brand-blue-dark font-bold">
                                            {isArabic ? 'ورقة مراجعة' : 'Revision paper'}
                                          </span>
                                          <span>· {session.durationMinutes} {isArabic ? 'دقيقة' : 'min'}</span>
                                          <span>
                                            ·{' '}
                                            {(() => {
                                              const count = session.paper.covers.length;
                                              if (!isArabic) return `after ${count} ${count === 1 ? 'lesson' : 'lessons'}`;
                                              if (count === 1) return 'بعد درس واحد';
                                              if (count === 2) return 'بعد درسين';
                                              return `بعد ${count} دروس`;
                                            })()}
                                          </span>
                                        </span>
                                      </span>
                                    </div>
                                  </li>
                                );
                              }
                              return (
                                <li key={session.id}>
                                  <button
                                    onClick={() => onToggleSession(session)}
                                    aria-pressed={session.isCompleted}
                                    className={`w-full min-h-[44px] p-2.5 rounded-xl border text-start flex items-center gap-2.5 ${
                                      session.isCompleted ? 'bg-slate-50/40 border-emerald-300/25' : 'bg-slate-50 border-slate-200'
                                    }`}
                                  >
                                    <span className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                                      session.isCompleted ? 'bg-emerald-500' : 'border-2 border-slate-300'
                                    }`}>
                                      {session.isCompleted && <CheckCircle aria-hidden="true" className="w-3 h-3 text-slate-900" />}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className={`block text-[11px] font-semibold leading-snug ${session.isCompleted ? 'text-slate-500 line-through' : 'text-slate-700'}`}>
                                        {isArabic ? session.titleAr : session.title}
                                      </span>
                                      <span className="flex items-center gap-1.5 text-[10px] text-slate-500 mt-0.5">
                                        <span className={`px-1 rounded ${st.bg} ${st.text}`}>{isArabic ? st.labelAr : st.labelEn}</span>
                                        <span>· {session.durationMinutes} {isArabic ? 'دقيقة' : 'min'}</span>
                                      </span>
                                    </span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </section>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
  );
};

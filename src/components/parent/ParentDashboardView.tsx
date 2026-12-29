import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  Flame,
  LogOut,
  Target,
  TrendingUp
} from 'lucide-react';
import { Logo } from '../brand/Logo';
import type { ParentAccount, Student } from '../../types';
import { parentDisplayName } from '../../lib/parentAccount';
import {
  PERIOD_LABEL,
  buildPeriodReport,
  formatMinutes,
  planSnapshot,
  type ReportPeriod
} from '../../lib/parentReport';
import { planInfo, effectivePlan } from '../../lib/plans';
import { weaknessAudience } from '../../lib/lessonWeakness';
import { LessonWeaknessCard } from '../LessonWeaknessCard';
import { computeEarlyWarning, earlyWarningAudience } from '../../lib/earlyWarning';
import { EarlyWarningCard } from '../EarlyWarningCard';
import { ProgressCardPanel } from '../ProgressCardPanel';
import { GuardianDigestCard } from '../GuardianDigestCard';
import { cairoTodayIso } from '../../lib/examCountdown';

interface Props {
  parent: ParentAccount | null;
  student: Student | null;
  isArabic: boolean;
  onLogout: () => void;
}

/** «النهارده» بتوقيت القاهرة — نفس مصدر اللوحة والتقارير، مش ساعة الجهاز */
const todayIso = (): string => cairoTodayIso();

const PERIODS: ReportPeriod[] = ['day', 'week', 'month'];

/**
 * لوحة ولي الأمر — قراءة بس.
 * ==========================
 * بتقرا ملف الطالب اللي مربوط بحساب ولي الأمر (وقواعد Firestore هي اللي
 * بتضمن إنه ملفه هو بس). مفيش أي زرار بيكتب أو بيغيّر حاجة.
 */
export const ParentDashboardView: React.FC<Props> = ({ parent, student, isArabic, onLogout }) => {
  const [period, setPeriod] = useState<ReportPeriod>('week');
  const today = todayIso();

  const report = useMemo(
    () => buildPeriodReport(student, period, today, isArabic),
    [student, period, today, isArabic]
  );
  const snapshot = useMemo(() => planSnapshot(student, today), [student, today]);
  const earlyWarning = useMemo(
    () =>
      computeEarlyWarning({
        sessions: student?.generatedPlan?.sessions,
        today,
        daysOff: student?.studyProfile?.daysOff ?? student?.reminder?.restDays,
        planStartDate: student?.generatedPlan?.startDate,
        activityDates: (student?.quizResults || []).map(q => q.at)
      }),
    [student, today]
  );

  const parentName = parent ? parentDisplayName(parent.nameAr, parent.nameEn, isArabic) : '';
  const studentName = student
    ? isArabic
      ? student.fullNameAr || student.fullName
      : student.fullNameEn || student.fullName
    : '';

  const planLabel = student
    ? (() => {
        const info = planInfo(effectivePlan(student));
        return isArabic ? info.nameAr : info.nameEn;
      })()
    : '';

  const stageLabel = student
    ? (isArabic ? student.academicYearAr || student.academicYear : student.academicYear) || ''
    : '';

  const maxDayMinutes = Math.max(1, ...report.byDay.map(d => d.minutes));

  return (
    <div className="min-h-screen bg-surface text-slate-800">
      <header className="border-b border-slate-200/80 bg-surface-raised">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Logo variant="main" size="sm" isArabic={isArabic} />
          <div className="flex items-center gap-3">
            <div className="text-end">
              <div className="text-xs font-black text-slate-900">{parentName}</div>
              <div className="text-[10px] text-slate-500">
                {isArabic ? 'حساب ولي أمر' : 'Parent account'}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[44px] items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 hover:bg-slate-200 text-slate-600 border border-slate-300/60"
            >
              <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
              <span>{isArabic ? 'خروج' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 space-y-4">
        {!student ? (
          <div className="panel rounded-3xl p-8 border border-slate-200 text-center space-y-2">
            <p className="text-sm font-bold text-slate-900">
              {isArabic ? 'بنجهّز بيانات الطالب…' : "Loading the student's data…"}
            </p>
            <p className="text-xs text-slate-500">
              {isArabic
                ? 'لو الشاشة دي فضلت واقفة، الحساب مش مربوط بملف طالب. تواصل مع الدعم.'
                : 'If this stays, the account is not linked to a student profile. Contact support.'}
            </p>
          </div>
        ) : (
          <>
            {/* بيانات الطالب */}
            <section className="panel rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h1 className="text-lg font-black text-slate-900">{studentName}</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {[stageLabel, planLabel].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {snapshot.examDate && (
                  <div className="text-xs text-slate-600 flex items-center gap-1.5">
                    <CalendarDays aria-hidden="true" className="w-4 h-4 text-brand-blue" />
                    <span>
                      {isArabic ? 'الامتحان' : 'Exam'}: {snapshot.examDate}
                      {snapshot.daysToExam !== null && (
                        <span className="text-slate-500">
                          {' '}
                          ({isArabic ? `فاضل ${snapshot.daysToExam} يوم` : `${snapshot.daysToExam} days left`})
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>

              {!snapshot.hasPlan ? (
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isArabic
                    ? 'الطالب لسه ما بناش جدول مذاكرة. أول ما يبني جدوله، التقارير دي هتبدأ تمتلي بأرقامه.'
                    : 'The student has not built a study schedule yet. Once they do, these reports start filling with their numbers.'}
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <TrendingUp aria-hidden="true" className="w-3 h-3" /> {isArabic ? 'تقدّم الخطة' : 'Plan progress'}
                    </div>
                    <div className="text-lg font-black text-slate-900">{snapshot.progressPercent}%</div>
                    <div className="text-[10px] text-slate-500">
                      {snapshot.completedSessions}/{snapshot.totalSessions} {isArabic ? 'جلسة' : 'sessions'}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Flame aria-hidden="true" className="w-3 h-3" /> {isArabic ? 'أيام متتالية' : 'Streak'}
                    </div>
                    <div className="text-lg font-black text-slate-900">{snapshot.streakDays}</div>
                    <div className="text-[10px] text-slate-500">{isArabic ? 'يوم بمذاكرة' : 'days studied'}</div>
                  </div>
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Clock aria-hidden="true" className="w-3 h-3" /> {isArabic ? 'مذاكرة (٧ أيام)' : 'Study (7 days)'}
                    </div>
                    <div className="text-lg font-black text-slate-900">
                      {formatMinutes(buildPeriodReport(student, 'week', today, isArabic).minutes, isArabic)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {isArabic ? 'آخر أسبوع' : 'last week'}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Target aria-hidden="true" className="w-3 h-3" /> {isArabic ? 'آخر اختبار' : 'Last quiz'}
                    </div>
                    <div className="text-lg font-black text-slate-900">
                      {(() => {
                        const last = (student.quizResults || []).slice(-1)[0];
                        return last && last.total ? `${Math.round((last.correct / last.total) * 100)}%` : (isArabic ? 'مفيش' : 'none');
                      })()}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {isArabic ? 'من اختبارات الدروس' : 'lesson quizzes'}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* إنذار مبكر لولي الأمر بس، وطالما متابعته مشمولة في باقة الطالب.
                لو مش مشمولة، الكارت بيظهر للطالب نفسه في شاشة النهاردة بدل هنا.
                مش بيروح للمدرس: المدرس بيراجع وبيضيف أسئلة بس. */}
            {earlyWarningAudience(student) === 'guardian' && (
              <EarlyWarningCard
                warning={earlyWarning}
                isArabic={isArabic}
                audience="guardian"
                studentName={studentName}
                showWhenOk
              />
            )}

            {/* ملخص الأسبوع لولي الأمر بس، وطالما تقاريره مشمولة في
                باقة الطالب. لو مش مشمولة، الملخص بيظهر للطالب نفسه
                في شاشة النهاردة بدل هنا. المشاركة بيد ولي الأمر. */}
            {weaknessAudience(student) === 'guardian' && (
              <GuardianDigestCard
                sessions={student.generatedPlan?.sessions ?? null}
                quizResults={student.quizResults}
                mistakeNotebook={student.mistakeNotebook}
                today={today}
                isArabic={isArabic}
                daysOff={student.studyProfile?.daysOff ?? student.reminder?.restDays ?? []}
                planStartDate={student.generatedPlan?.startDate}
                audience="guardian"
                guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
                studentName={studentName}
                stageLabel={stageLabel}
              />
            )}

            {/* التقارير */}
            <section className="panel rounded-3xl p-5 border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <ClipboardList aria-hidden="true" className="w-4 h-4 text-brand-blue" />
                  {isArabic ? 'التقارير' : 'Reports'}
                </h2>
                <div className="p-1 rounded-xl bg-slate-100 border border-slate-200 flex flex-wrap gap-1" role="group" aria-label={isArabic ? 'فترة التقرير' : 'Report period'}>
                  {PERIODS.map(p => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={period === p}
                      onClick={() => setPeriod(p)}
                      className={`min-h-[44px] px-3 rounded-lg text-[11px] font-bold transition-colors ${
                        period === p ? 'bg-surface text-slate-900 shadow-sm border border-slate-200' : 'text-slate-600'
                      }`}
                    >
                      {isArabic ? PERIOD_LABEL[p].ar : PERIOD_LABEL[p].en}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-2xl bg-brand-blue/5 border border-brand-blue/20 p-3">
                  <div className="text-[10px] text-slate-500">{isArabic ? 'وقت المذاكرة' : 'Study time'}</div>
                  <div className="text-base font-black text-slate-900">{formatMinutes(report.minutes, isArabic)}</div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[10px] text-slate-500">{isArabic ? 'جلسات خلصها' : 'Sessions done'}</div>
                  <div className="text-base font-black text-slate-900">
                    {report.done}
                    <span className="text-xs font-semibold text-slate-500"> / {report.sessions}</span>
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[10px] text-slate-500">{isArabic ? 'أيام فيها مذاكرة' : 'Active days'}</div>
                  <div className="text-base font-black text-slate-900">
                    {report.activeDays}
                    <span className="text-xs font-semibold text-slate-500"> / {report.byDay.length}</span>
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[10px] text-slate-500">{isArabic ? 'جلسات فايتة' : 'Missed'}</div>
                  <div className={`text-base font-black ${report.missed > 0 ? 'text-rose-700' : 'text-slate-900'}`}>{report.missed}</div>
                </div>
              </div>

              {report.quizzes ? (
                <div className="rounded-2xl bg-emerald-50/60 border border-emerald-300/40 p-3 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                  <span>
                    {isArabic
                      ? `${report.quizzes.count} اختبار درس · ${report.quizzes.correct} صح من ${report.quizzes.total} (${report.quizzes.percent}%)`
                      : `${report.quizzes.count} lesson quizzes · ${report.quizzes.correct} correct of ${report.quizzes.total} (${report.quizzes.percent}%)`}
                  </span>
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 leading-relaxed">
                  {isArabic
                    ? 'مفيش اختبارات دروس متسجّلة في الفترة دي. التطبيق بيبدأ يسجّل نتيجة كل اختبار من دلوقتي، فالاختبارات القديمة مش موجودة.'
                    : 'No lesson quizzes recorded in this period. The app starts recording every quiz from now on, so older quizzes are not in the data.'}
                </div>
              )}

              {/* الأيام */}
              {report.byDay.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-[11px] font-bold text-slate-600">
                    {isArabic ? 'المذاكرة يوم بيوم' : 'Day by day'}
                  </h3>
                  <div
                    className="flex items-end gap-1 h-20"
                    dir="ltr"
                    role="img"
                    aria-label={report.byDay
                      .map(d => (isArabic ? `${d.date}: ${d.minutes} دقيقة` : `${d.date}: ${d.minutes} min`))
                      .join(isArabic ? '، ' : ', ')}
                  >
                    {report.byDay.map(d => (
                      <div key={d.date} className="flex-1 flex flex-col items-center justify-end gap-1" title={`${d.date} — ${d.minutes} min`}>
                        <div
                          className={`w-full rounded-t ${d.minutes > 0 ? 'bg-brand-blue' : 'bg-slate-200'}`}
                          style={{ height: `${Math.max(3, Math.round((d.minutes / maxDayMinutes) * 64))}px` }}
                        />
                        <span className="text-[10px] text-slate-500">{d.date.slice(8)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* المواد */}
              {report.bySubject.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                    <BookOpen aria-hidden="true" className="w-3.5 h-3.5" />
                    {isArabic ? 'بالمادة' : 'By subject'}
                  </h3>
                  <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 overflow-hidden">
                    {report.bySubject.map(s => (
                      <li key={s.key} className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-surface-raised">
                        <span className="font-semibold text-slate-800 min-w-0 break-words">{s.name}</span>
                        <span className="text-slate-500 shrink-0">
                          {formatMinutes(s.minutes, isArabic)} · {s.done}/{s.sessions}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="text-[10px] text-slate-500 leading-relaxed">
                {isArabic
                  ? 'الأرقام دي من جدول الطالب نفسه: وقت المذاكرة = دقايق الجلسات اللي علّم عليها إنها خلصت. التطبيق مش بيسجّل وقت مذاكرة بالثانية ولا إجابة سؤال بسؤال، فمفيش أرقام من النوع ده هنا.'
                  : "These numbers come from the student's own schedule: study time = minutes of sessions they marked as done. The app does not record per-second study time or per-question answers, so no such figures appear here."}
              </p>
            </section>

            {/* نقاط ضعف الدروس لولي الأمر بس، وطالما باقته مشمولة في الباقة.
                لو الباقة ما بقتش تشمله، الكارت بيظهر للطالب نفسه بدل هنا. */}
            {weaknessAudience(student) === 'guardian' && (
              <LessonWeaknessCard
                quizResults={student.quizResults}
                isArabic={isArabic}
                audience="guardian"
                showWhenEmpty
              />
            )}

            {/* بطاقة تقدم الأسبوع: ولي الأمر يشارك اللي شايفه في لوحته،
                وهو اللي يختار يبعتها لمين */}
            <ProgressCardPanel
              sessions={student.generatedPlan?.sessions ?? null}
              quizResults={student.quizResults}
              today={today}
              isArabic={isArabic}
              daysOff={student.studyProfile?.daysOff ?? student.reminder?.restDays ?? []}
              examDate={snapshot.examDate}
              audience="guardian"
              guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
              studentName={studentName}
              stageLabel={stageLabel}
            />
          </>
        )}
      </main>
    </div>
  );
};

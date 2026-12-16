/**
 * وضع المعاينة (Support Mode): الأدمن يشوف الطالب بيعمل إيه دلوقتي وكل إحصائياته.
 * ============================================================
 * الشاشة للقراءة فقط. الأرقام كلها محسوبة من بيانات الطالب الحقيقية:
 * نبضة الحضور (`presence`)، مهام اليوم (`dailyTasks`)، الخطة (`generatedPlan`)،
 * تقرير الأداء، الأجهزة، والاشتراك. مفيش رقم أو جملة مكتوبة بالإيد.
 */
import React, { useMemo, useState } from 'react';
import { Student } from '../../types';
import { Logo } from '../brand/Logo';
import { Button } from '../ui/button';
import { Tab, TabList } from '../ui/tabs';
import { deriveStats, toLocalIsoDate } from '../../lib/studentStats';
import {
  currentSlot,
  formatAgeMinutes,
  isPresenceFresh,
  minutesOfDay,
  nextSlot,
  presenceAgeMinutes,
  presenceLabel,
  slotProgressPercent
} from '../../lib/studentPresence';
import {
  Eye,
  ShieldAlert,
  LogOut,
  Clock,
  BookOpen,
  Calendar,
  Flame,
  CheckCircle,
  GraduationCap,
  Activity,
  BarChart3,
  Smartphone,
  CreditCard,
  AlertTriangle
} from 'lucide-react';

interface StudentSupportModeProps {
  student: Student;
  isArabic: boolean;
  onExitSupportMode: () => void;
}

type SupportTab = 'now' | 'tasks' | 'curriculum' | 'revision' | 'stats';

const StatTile: React.FC<{ label: string; value: string; hint?: string; tone?: 'default' | 'warning' | 'good' }> = ({
  label,
  value,
  hint,
  tone = 'default'
}) => (
  <div className="rounded-2xl border border-line bg-surface-raised p-3">
    <div className="text-[11px] font-bold text-slate-500">{label}</div>
    <div
      className={
        'mt-1 text-xl font-black ' +
        (tone === 'warning' ? 'text-amber-700' : tone === 'good' ? 'text-emerald-700' : 'text-ink')
      }
    >
      {value}
    </div>
    {hint && <div className="mt-0.5 text-[10px] text-slate-500">{hint}</div>}
  </div>
);

export const StudentSupportMode: React.FC<StudentSupportModeProps> = ({
  student,
  isArabic,
  onExitSupportMode
}) => {
  const [activeTab, setActiveTab] = useState<SupportTab>('now');
  const [notice, setNotice] = useState<string | null>(null);

  const showReadOnlyNotice = () => {
    setNotice(
      isArabic
        ? 'أنت في وضع المعاينة: الشاشة دي للقراءة بس، مفيش أي تعديل بيتم على بيانات الطالب.'
        : 'You are in preview mode: this screen is read-only, nothing is changed on the student record.'
    );
    setTimeout(() => setNotice(null), 3500);
  };

  const now = new Date();
  const today = toLocalIsoDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const stats = useMemo(() => deriveStats(student.generatedPlan, today), [student.generatedPlan, today]);
  const report = student.performanceReport;

  // الأرقام اللي بتتحسب من الخطة بتغلب القيم المخزّنة (نفس منطق withDerivedStats)،
  // عشان الأدمن يشوف رقم واحد مش رقمين متضاربين.
  const hasPlan = (student.generatedPlan?.sessions?.length ?? 0) > 0;
  const progress = hasPlan ? stats.progressPercent : student.overallProgress;
  const streakDays = hasPlan ? stats.studyStreakDays : report?.studyStreakDays ?? 0;
  const hoursStudied = hasPlan ? stats.totalHoursStudied : report?.totalHoursStudied ?? 0;
  const dailyAverage = hasPlan ? stats.averageDailyMinutes : report?.averageDailyMinutes ?? 0;
  const weekly = hasPlan ? stats.weeklyActivity : report?.weeklyActivity ?? [];

  const todaySessions = useMemo(
    () => (student.generatedPlan?.sessions ?? []).filter(s => s.date === today),
    [student.generatedPlan, today]
  );
  const doneTodaySessions = todaySessions.filter(s => s.isCompleted);
  const upcomingSessions = (student.generatedPlan?.sessions ?? []).filter(s => s.date > today).slice(0, 6);

  const tasks = student.dailyTasks ?? [];
  const doneTasks = tasks.filter(t => t.isCompleted);
  const running = currentSlot(tasks, nowMinutes);
  const upcoming = nextSlot(tasks, nowMinutes);

  const presence = student.presence;
  const fresh = isPresenceFresh(presence, now.getTime());
  const presenceAge = presenceAgeMinutes(presence, now.getTime());
  const lastActivityAge = presenceAgeMinutes({ screen: 'home', at: student.lastActivity }, now.getTime());

  const daysToExpiry = student.subscriptionExpiryDate
    ? Math.round(
        (new Date(`${student.subscriptionExpiryDate}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000
      )
    : null;

  const lastDevice = [...(student.registeredDevices ?? [])].sort((a, b) => (a.lastActive < b.lastActive ? 1 : -1))[0];
  const lastDeviceAge = lastDevice
    ? presenceAgeMinutes({ screen: 'home', at: lastDevice.lastActive }, now.getTime())
    : null;
  const lastActivation = [...(student.activationHistory ?? [])].sort((a, b) =>
    (a.activatedAt || '') < (b.activatedAt || '') ? 1 : -1
  )[0];
  const maxWeeklyHours = Math.max(1, ...weekly.map(w => w.hours));

  const tabs: { id: SupportTab; label: string; icon: React.ReactNode }[] = [
    { id: 'now', label: isArabic ? 'دلوقتي' : 'Now', icon: <Activity aria-hidden="true" className="w-4 h-4" /> },
    { id: 'tasks', label: isArabic ? 'مهام اليوم' : 'Today', icon: <Clock aria-hidden="true" className="w-4 h-4" /> },
    { id: 'curriculum', label: isArabic ? 'المنهج' : 'Curriculum', icon: <BookOpen aria-hidden="true" className="w-4 h-4" /> },
    { id: 'revision', label: isArabic ? 'المراجعة' : 'Revision', icon: <Calendar aria-hidden="true" className="w-4 h-4" /> },
    { id: 'stats', label: isArabic ? 'الإحصائيات' : 'Stats', icon: <BarChart3 aria-hidden="true" className="w-4 h-4" /> }
  ];

  return (
    <div className="min-h-screen bg-surface text-ink flex flex-col font-sans">
      {/* شريط الوضع: تحذير ثابت إن الشاشة للقراءة فقط */}
      <div className="bg-amber-50 border-b border-amber-300/60 px-4 py-3 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-700 border border-amber-300/60">
              <ShieldAlert aria-hidden="true" className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-amber-800 text-sm">
                  {isArabic ? 'وضع المعاينة: بتشوف الطالب من جوه' : 'Preview mode: viewing as the student'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-surface-raised text-amber-800 border border-amber-300/60">
                  {isArabic ? 'قراءة فقط' : 'Read only'}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                {isArabic
                  ? `${student.fullNameAr || student.fullName} · ${student.studentId}`
                  : `${student.fullName} · ${student.studentId}`}
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            className="border-amber-300 bg-surface-raised text-amber-900 hover:bg-amber-100"
            onClick={onExitSupportMode}
          >
            <LogOut aria-hidden="true" className="w-4 h-4" />
            <span>{isArabic ? 'خروج والعودة للوحة الإدارة' : 'Exit preview'}</span>
          </Button>
        </div>
      </div>

      <header className="bg-surface-raised border-b border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Logo variant="student-dash" size="sm" isArabic={isArabic} />
            <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs">
              <Flame aria-hidden="true" className="w-4 h-4 text-amber-700" />
              <span className="font-bold text-ink">
                {streakDays} {isArabic ? 'أيام متتالية' : 'day streak'}
              </span>
            </div>
          </div>
          <TabList label={isArabic ? 'أقسام معاينة الطالب' : 'Student preview sections'}>
            {tabs.map(tab => (
              <Tab key={tab.id} active={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}>
                {tab.icon}
                <span>{tab.label}</span>
              </Tab>
            ))}
          </TabList>
        </div>
      </header>

      {notice && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4">
          <div className="rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 flex items-center gap-2">
            <Eye aria-hidden="true" className="w-4 h-4" />
            {notice}
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto w-full p-4 sm:p-6 lg:p-8 flex-1 space-y-5">
        {/* ---------- دلوقتي ---------- */}
        {activeTab === 'now' && (
          <div className="space-y-5">
            <section className="rounded-3xl border border-line bg-surface-raised p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-black text-ink flex items-center gap-2">
                  <Activity aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                  {isArabic ? 'الطالب بيعمل إيه دلوقتي' : 'What the student is doing now'}
                </h2>
                <span className="text-[11px] text-slate-500">
                  {isArabic ? 'آخر تحديث من جهازه' : 'Last ping from their device'}:{' '}
                  {presenceAge === null ? (isArabic ? 'مفيش' : 'none') : formatAgeMinutes(presenceAge, isArabic)}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-line bg-surface p-4">
                  <div className="text-[11px] font-bold text-slate-500">
                    {isArabic ? 'الشاشة المفتوحة' : 'Open screen'}
                  </div>
                  <div className="mt-1 text-base font-black text-ink">
                    {fresh ? presenceLabel(presence, isArabic) : isArabic ? 'مش فاتح التطبيق دلوقتي' : 'Not in the app right now'}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {fresh
                      ? isArabic
                        ? 'النبضة حديثة، يعني دي الشاشة اللي قدامه فعلاً.'
                        : 'The ping is recent, so this is the screen in front of them.'
                      : isArabic
                        ? `آخر نبضة كانت ${presenceAge === null ? 'مش مسجّلة' : formatAgeMinutes(presenceAge, isArabic)}، فمش بنخمّن.`
                        : `Last ping was ${presenceAge === null ? 'never recorded' : formatAgeMinutes(presenceAge, isArabic)}, so nothing is assumed.`}
                  </div>
                </div>

                <div className="rounded-2xl border border-line bg-surface p-4">
                  <div className="text-[11px] font-bold text-slate-500">
                    {isArabic ? 'الفتحة المجدولة دلوقتي' : 'Scheduled slot now'}
                  </div>
                  {running ? (
                    <>
                      <div className="mt-1 text-base font-black text-ink">
                        {isArabic ? running.titleAr || running.title : running.title}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {running.subject} · {running.scheduledTime} · {running.durationMinutes}{' '}
                        {isArabic ? 'دقيقة' : 'min'}
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full bg-brand-blue" style={{ width: `${slotProgressPercent(running, nowMinutes)}%` }} />
                      </div>
                      <div className="mt-1 text-[10px] text-slate-500">
                        {isArabic ? 'مضى من الفتحة' : 'Elapsed'} {slotProgressPercent(running, nowMinutes)}%
                      </div>
                    </>
                  ) : upcoming ? (
                    <>
                      <div className="mt-1 text-base font-black text-ink">
                        {isArabic ? upcoming.titleAr || upcoming.title : upcoming.title}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {isArabic
                          ? `الجاية ${upcoming.scheduledTime} · ${upcoming.durationMinutes} دقيقة`
                          : `Next at ${upcoming.scheduledTime} · ${upcoming.durationMinutes} min`}
                      </div>
                    </>
                  ) : (
                    <div className="mt-1 text-sm font-bold text-slate-600">
                      {isArabic ? 'مفيش فتحة مجدولة باقية النهاردة.' : 'No scheduled slot left today.'}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatTile
                  label={isArabic ? 'مهام النهاردة' : "Today's tasks"}
                  value={`${doneTasks.length}/${tasks.length}`}
                  hint={isArabic ? 'مكتمل / الكل' : 'done / total'}
                  tone={tasks.length > 0 && doneTasks.length === tasks.length ? 'good' : 'default'}
                />
                <StatTile
                  label={isArabic ? 'حصص النهاردة' : "Today's sessions"}
                  value={`${doneTodaySessions.length}/${todaySessions.length}`}
                  hint={isArabic ? 'مكتمل / الكل' : 'done / total'}
                  tone={todaySessions.length > 0 && doneTodaySessions.length === todaySessions.length ? 'good' : 'default'}
                />
                <StatTile
                  label={isArabic ? 'التقدّم الكلي' : 'Overall progress'}
                  value={`${progress}%`}
                  hint={isArabic ? `${stats.completedSessions} من ${stats.totalSessions} حصة` : `${stats.completedSessions} of ${stats.totalSessions} sessions`}
                />
                <StatTile
                  label={isArabic ? 'حصص متأخرة' : 'Delayed sessions'}
                  value={`${stats.delayedSessions}`}
                  hint={isArabic ? 'فات معادها' : 'past their date'}
                  tone={stats.delayedSessions > 0 ? 'warning' : 'good'}
                />
              </div>
            </section>

            <section className="rounded-2xl border border-line bg-surface-raised p-4 space-y-2">
              <h3 className="text-xs font-black text-ink">{isArabic ? 'آخر نشاط' : 'Last activity'}</h3>
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded-xl border border-line bg-surface px-3 py-2">
                  <div className="text-[10px] font-bold text-slate-500">
                    {isArabic ? 'آخر نشاط على الملف' : 'Last activity on record'}
                  </div>
                  <div className="text-[11px] font-bold text-ink">
                    {lastActivityAge === null ? (isArabic ? 'مفيش' : 'none') : formatAgeMinutes(lastActivityAge, isArabic)}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-surface px-3 py-2">
                  <div className="text-[10px] font-bold text-slate-500">{isArabic ? 'آخر جهاز نشط' : 'Last active device'}</div>
                  <div className="text-[11px] font-bold text-ink">
                    {lastDevice
                      ? `${lastDevice.deviceName} · ${lastDeviceAge === null ? (isArabic ? 'وقت مش معروف' : 'unknown') : formatAgeMinutes(lastDeviceAge, isArabic)}`
                      : isArabic ? 'مفيش أجهزة مسجّلة' : 'none registered'}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-surface px-3 py-2">
                  <div className="text-[10px] font-bold text-slate-500">{isArabic ? 'الدرس المفتوح' : 'Open lesson'}</div>
                  <div className="text-[11px] font-bold text-ink">
                    {presence?.lessonId ?? (isArabic ? 'مفيش درس مفتوح' : 'no open lesson')}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ---------- مهام اليوم ---------- */}
        {activeTab === 'tasks' && (
          <section className="rounded-3xl border border-line bg-surface-raised p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-ink flex items-center gap-2">
                <Clock aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                {isArabic ? 'مهام النهاردة' : "Today's tasks"}
              </h2>
              <span className="text-[11px] text-slate-500" dir="ltr">
                {doneTasks.length} / {tasks.length}
              </span>
            </div>

            {tasks.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isArabic ? 'مفيش مهام مسجّلة للطالب.' : 'No tasks recorded for this student.'}
              </p>
            ) : (
              <ul className="space-y-2">
                {tasks.map(task => {
                  const isRunning = running?.id === task.id;
                  return (
                    <li
                      key={task.id}
                      onClick={showReadOnlyNotice}
                      className={
                        'rounded-2xl border p-3 cursor-pointer ' +
                        (isRunning ? 'border-brand-blue/50 bg-brand-blue/5' : 'border-line bg-surface')
                      }
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <CheckCircle
                              aria-hidden="true"
                              className={'w-4 h-4 ' + (task.isCompleted ? 'text-emerald-700' : 'text-slate-300')}
                            />
                            <span
                              className={
                                'text-xs font-bold ' + (task.isCompleted ? 'text-slate-500 line-through' : 'text-ink')
                              }
                            >
                              {isArabic ? task.titleAr || task.title : task.title}
                            </span>
                            {isRunning && (
                              <span className="rounded-full bg-brand-blue/10 px-2 py-0.5 text-[10px] font-bold text-brand-blue-dark">
                                {isArabic ? 'دلوقتي' : 'now'}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500">
                            {task.subject} · {task.scheduledTime} · {task.durationMinutes} {isArabic ? 'دقيقة' : 'min'}
                          </div>
                        </div>
                        <span
                          className={
                            'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ' +
                            (task.isCompleted
                              ? 'bg-emerald-50 text-emerald-700'
                              : task.isOverdue
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-slate-100 text-slate-600')
                          }
                        >
                          {task.isCompleted
                            ? isArabic ? 'خلصها' : 'done'
                            : task.isOverdue
                              ? isArabic ? 'متأخرة' : 'late'
                              : isArabic ? 'لسه' : 'pending'}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {/* ---------- المنهج ---------- */}
        {activeTab === 'curriculum' && (
          <section className="rounded-3xl border border-line bg-surface-raised p-5 space-y-4">
            <h2 className="text-sm font-black text-ink flex items-center gap-2">
              <BookOpen aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
              {isArabic ? 'المنهج والخطة' : 'Curriculum & plan'}
            </h2>

            {student.studyProfile ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <StatTile
                  label={isArabic ? 'السنة' : 'Year'}
                  value={isArabic ? student.studyProfile.academicYearAr : student.studyProfile.academicYear}
                  hint={`${student.studyProfile.dailyHours} ${isArabic ? 'ساعة/يوم' : 'h/day'}`}
                />
                <StatTile
                  label={isArabic ? 'الأبواب' : 'Chapters'}
                  value={`${student.generatedPlan?.chapters.length ?? 0}`}
                  hint={`${student.generatedPlan?.sessions.length ?? 0} ${isArabic ? 'حصة' : 'sessions'}`}
                />
                <StatTile
                  label={isArabic ? 'تاريخ الامتحان' : 'Exam date'}
                  value={student.generatedPlan?.examDate ?? student.studyProfile.examDate ?? '—'}
                  hint={
                    student.revisionPlanner?.daysRemaining !== undefined
                      ? isArabic
                        ? `فاضل ${student.revisionPlanner.daysRemaining} يوم`
                        : `${student.revisionPlanner.daysRemaining} days left`
                      : undefined
                  }
                />
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                {isArabic ? 'الطالب لسه ما ظبطش إعداداته (السنة والجدول).' : 'The student has not set up their year yet.'}
              </p>
            )}

            {todaySessions.length > 0 && (
              <div>
                <h3 className="mb-2 text-[11px] font-black text-slate-600">
                  {isArabic ? 'حصص النهاردة' : "Today's sessions"}
                </h3>
                <ul className="space-y-1.5">
                  {todaySessions.map(session => (
                    <li
                      key={session.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-[11px]"
                    >
                      <span className="min-w-0 truncate font-bold text-ink">
                        {isArabic ? session.titleAr || session.title : session.title}
                      </span>
                      <span className="shrink-0 text-slate-500">
                        {session.durationMinutes} {isArabic ? 'دقيقة' : 'min'} ·{' '}
                        {session.isCompleted ? (isArabic ? 'خلصها' : 'done') : isArabic ? 'لسه' : 'pending'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <h3 className="mb-2 text-[11px] font-black text-slate-600">
                {isArabic ? 'الجاي في الخطة' : 'Coming up in the plan'}
              </h3>
              {upcomingSessions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isArabic ? 'مفيش حصص جاية في الخطة.' : 'No upcoming sessions in the plan.'}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {upcomingSessions.map(session => (
                    <li
                      key={session.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-[11px]"
                    >
                      <span className="min-w-0 truncate font-bold text-ink">
                        {isArabic ? session.titleAr || session.title : session.title}
                      </span>
                      <span className="shrink-0 text-slate-500">
                        <span dir="ltr">{session.date}</span> · {session.durationMinutes} {isArabic ? 'دقيقة' : 'min'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        {/* ---------- المراجعة ---------- */}
        {activeTab === 'revision' && (
          <section className="rounded-3xl border border-line bg-surface-raised p-5 space-y-4">
            <h2 className="text-sm font-black text-ink flex items-center gap-2">
              <Calendar aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
              {isArabic ? 'مخطط المراجعة' : 'Revision planner'}
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <StatTile
                label={isArabic ? 'تاريخ الامتحان' : 'Exam date'}
                value={student.revisionPlanner?.targetExamDate || '—'}
                hint={
                  student.revisionPlanner?.daysRemaining !== undefined
                    ? isArabic
                      ? `فاضل ${student.revisionPlanner.daysRemaining} يوم`
                      : `${student.revisionPlanner.daysRemaining} days left`
                    : undefined
                }
                tone={(student.revisionPlanner?.daysRemaining ?? 99) <= 7 ? 'warning' : 'default'}
              />
              <StatTile
                label={isArabic ? 'جولات المراجعة' : 'Revision rounds'}
                value={`${student.revisionPlanner?.rounds?.length ?? 0}`}
                hint={isArabic ? 'عدد الجولات المسجّلة' : 'recorded rounds'}
              />
            </div>

            {(student.revisionPlanner?.rounds?.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-500">
                {isArabic ? 'مفيش جولات مراجعة مسجّلة.' : 'No revision rounds recorded.'}
              </p>
            ) : (
              <ul className="space-y-2">
                {student.revisionPlanner.rounds.map(round => (
                  <li key={round.id} className="rounded-2xl border border-line bg-surface p-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-ink">{isArabic ? round.titleAr || round.title : round.title}</span>
                      <span className="font-bold text-brand-blue-dark">{round.progressPercent}%</span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full bg-brand-blue" style={{ width: `${round.progressPercent}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* ---------- الإحصائيات ---------- */}
        {activeTab === 'stats' && (
          <div className="space-y-5">
            <section className="rounded-3xl border border-line bg-surface-raised p-5 space-y-4">
              <h2 className="text-sm font-black text-ink flex items-center gap-2">
                <BarChart3 aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                {isArabic ? 'كل الإحصائيات' : 'All statistics'}
              </h2>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatTile label={isArabic ? 'التقدّم' : 'Progress'} value={`${progress}%`} hint={isArabic ? 'من الخطة' : 'of the plan'} />
                <StatTile label={isArabic ? 'حصص مكتملة' : 'Completed'} value={`${stats.completedSessions}`} hint={isArabic ? `من ${stats.totalSessions}` : `of ${stats.totalSessions}`} />
                <StatTile label={isArabic ? 'حصص فاضلة' : 'Remaining'} value={`${stats.remainingSessions}`} />
                <StatTile label={isArabic ? 'حصص متأخرة' : 'Delayed'} value={`${stats.delayedSessions}`} tone={stats.delayedSessions > 0 ? 'warning' : 'good'} />
                <StatTile label={isArabic ? 'ساعات مذاكرة' : 'Hours studied'} value={`${hoursStudied}`} hint={isArabic ? 'من الحصص المكتملة' : 'from completed sessions'} />
                <StatTile label={isArabic ? 'متوسط يومي' : 'Daily average'} value={`${dailyAverage}`} hint={isArabic ? 'دقيقة/يوم مذاكرة' : 'min per study day'} />
                <StatTile label={isArabic ? 'أيام متتالية' : 'Streak'} value={`${streakDays}`} tone={stats.studyStreakDays > 0 ? 'good' : 'default'} />
                <StatTile
                  label={isArabic ? 'دقة الأسئلة' : 'Quiz accuracy'}
                  value={report?.quizAccuracyPercent ? `${report.quizAccuracyPercent}%` : isArabic ? 'مفيش' : 'none'}
                  hint={isArabic ? 'من الامتحانات المسجّلة' : 'from recorded quizzes'}
                />
              </div>

              <div>
                <h3 className="mb-2 text-[11px] font-black text-slate-600">
                  {isArabic ? 'نشاط آخر ٧ أيام (ساعات)' : 'Last 7 days (hours)'}
                </h3>
                {weekly.length === 0 ? (
                  <p className="text-xs text-slate-500">{isArabic ? 'مفيش نشاط مسجّل.' : 'No activity recorded.'}</p>
                ) : (
                  <div className="flex items-end gap-2">
                    {weekly.map(day => (
                      <div key={day.day} className="flex flex-1 flex-col items-center gap-1">
                        <div className="flex h-24 w-full items-end rounded-md bg-slate-100">
                          <div
                            className="w-full rounded-t-md bg-brand-blue"
                            style={{ height: `${Math.max(2, Math.round((day.hours / maxWeeklyHours) * 100))}%` }}
                            title={`${day.day}: ${day.hours}h`}
                          />
                        </div>
                        <span className="text-[10px] text-slate-500">{day.day}</span>
                        <span className="text-[10px] font-bold text-ink">{day.hours}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {(report?.subjectMastery?.length ?? 0) > 0 && (
                <div>
                  <h3 className="mb-2 text-[11px] font-black text-slate-600">
                    {isArabic ? 'إتقان المواد' : 'Subject mastery'}
                  </h3>
                  <ul className="space-y-2">
                    {report.subjectMastery.map(subject => (
                      <li key={subject.subject}>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-ink">{subject.subject}</span>
                          <span className="text-slate-500">{subject.score}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full bg-brand-blue" style={{ width: `${subject.score}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-line bg-surface-raised p-4 space-y-1.5">
                <h3 className="flex items-center gap-2 text-xs font-black text-ink">
                  <CreditCard aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                  {isArabic ? 'الاشتراك' : 'Subscription'}
                </h3>
                <p className="text-[11px] text-slate-600">
                  {isArabic ? 'الباقة' : 'Plan'}: <span className="font-bold text-ink">{student.subscriptionPlan}</span>
                </p>
                <p className="text-[11px] text-slate-600">
                  {isArabic ? 'ينتهي' : 'Expires'}: <span className="font-bold text-ink" dir="ltr">{student.subscriptionExpiryDate}</span>
                </p>
                {daysToExpiry !== null && (
                  <p className={'text-[11px] font-bold ' + (daysToExpiry <= 7 ? 'text-amber-700' : 'text-slate-600')}>
                    {daysToExpiry < 0
                      ? isArabic
                        ? `منتهي من ${Math.abs(daysToExpiry)} يوم`
                        : `Expired ${Math.abs(daysToExpiry)} days ago`
                      : isArabic
                        ? `فاضل ${daysToExpiry} يوم`
                        : `${daysToExpiry} days left`}
                  </p>
                )}
                <p className="text-[11px] text-slate-600">
                  {isArabic ? 'آخر تفعيل' : 'Last activation'}:{' '}
                  <span className="font-bold text-ink"><span dir="ltr">{lastActivation?.activatedAt || (isArabic ? 'مفيش' : 'none')}</span></span>
                </p>
              </div>

              <div className="rounded-2xl border border-line bg-surface-raised p-4 space-y-1.5">
                <h3 className="flex items-center gap-2 text-xs font-black text-ink">
                  <Smartphone aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                  {isArabic ? 'الأجهزة' : 'Devices'}
                </h3>
                <p className="text-[11px] text-slate-600">
                  {isArabic ? 'عدد الأجهزة' : 'Registered'}:{' '}
                  <span className="font-bold text-ink">{student.registeredDevices?.length ?? 0}</span>
                </p>
                {(student.registeredDevices ?? []).slice(0, 3).map(device => (
                  <p key={device.id} className="text-[11px] text-slate-600 truncate">
                    {device.deviceName} · {device.os}
                  </p>
                ))}
              </div>

              <div className="rounded-2xl border border-line bg-surface-raised p-4 space-y-1.5">
                <h3 className="flex items-center gap-2 text-xs font-black text-ink">
                  <GraduationCap aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                  {isArabic ? 'الحساب' : 'Account'}
                </h3>
                <p className="text-[11px] text-slate-600">
                  {isArabic ? 'الحالة' : 'Status'}: <span className="font-bold text-ink">{student.status}</span>
                </p>
                <p className="text-[11px] text-slate-600">
                  {isArabic ? 'اتسجّل' : 'Registered'}: <span className="font-bold text-ink" dir="ltr">{student.registrationDate}</span>
                </p>
                <p className="text-[11px] text-slate-600">
                  {isArabic ? 'السنة' : 'Year'}: <span className="font-bold text-ink">{student.academicYearAr || student.academicYear}</span>
                </p>
                <p className="text-[11px] text-slate-600">
                  {isArabic ? 'أدمن' : 'Admin'}:{' '}
                  <span className="font-bold text-ink">{student.isAdmin ? (isArabic ? 'أيوه' : 'yes') : isArabic ? 'لأ' : 'no'}</span>
                </p>
              </div>
            </section>

            {stats.delayedSessions > 0 && (
              <p className="flex items-center gap-2 rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-2.5 text-[11px] font-bold text-amber-900">
                <AlertTriangle aria-hidden="true" className="w-4 h-4" />
                {isArabic
                  ? `عند الطالب ${stats.delayedSessions} حصة فات معادها ولسه ما اتعملتش.`
                  : `${stats.delayedSessions} sessions are past their date and still not done.`}
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

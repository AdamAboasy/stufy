import React from 'react';
import type { DailyTask, GeneratedPlan, Student, StudySession } from '../../types';
import { FocusCard } from './FocusCard';
import { WeekRhythm } from './WeekRhythm';
import { AlertTriangle, ArrowLeft, CheckCircle, Clock, GraduationCap, Play, SlidersHorizontal } from 'lucide-react';
import type { TodayNote } from '../../lib/todayNote';
import { ReminderPrompt } from './ReminderPrompt';

interface TodayScreenProps {
  student: Student;
  plan: GeneratedPlan | null;
  today: string;
  isArabic: boolean;
  examDaysLeft: number;
  overallPlanProgress: number;
  completedSessions: number;
  todaySessions: StudySession[];
  legacyTasks: DailyTask[];
  note: TodayNote | null;
  overdueCount: number;
  onRebuild: () => void;
  onToggleSession: (session: StudySession) => void;
  /** بعد ما الطالب يعلّم الجلسة «خلصت» من كارت التركيز: نفتح امتحان الدرس */
  onSessionFinished?: (session: StudySession) => void;
  onToggleLegacyTask: (taskId: string) => void;
  onReschedule: () => void;
  onViewPlan: () => void;
  onSaveStudent?: (updated: Student) => void;
}

const kindLabel = (kind: StudySession['kind'], ar: boolean): string =>
  kind === 'revision' ? (ar ? 'مراجعة' : 'Revision')
    : kind === 'mock' ? (ar ? 'امتحان تجريبي' : 'Mock exam')
      : (ar ? 'مذاكرة' : 'Study');

/**
 * الشاشة الرئيسية: بتجاوب سؤال واحد — أذاكر إيه دلوقتي.
 * جلسة واحدة فوق، وبعدها جملة المحرك، وقائمة النهاردة القصيرة،
 * والباقي (الجدول الكامل، المنهج، المواد) في التابات التانية.
 */
export const TodayScreen: React.FC<TodayScreenProps> = ({
  student,
  plan,
  today,
  isArabic,
  examDaysLeft,
  overallPlanProgress,
  completedSessions,
  todaySessions,
  legacyTasks,
  note,
  overdueCount,
  onRebuild,
  onToggleSession,
  onSessionFinished,
  onToggleLegacyTask,
  onReschedule,
  onViewPlan,
  onSaveStudent
}) => {
  const openToday = todaySessions.filter(s => !s.isCompleted);
  const shownTasks = todaySessions.slice(0, 4);
  const restCount = todaySessions.length - shownTasks.length;

  const noteLine = note ? (
    note.tone === 'ok' ? (
      <p className="px-1 text-[11px] sm:text-xs leading-relaxed text-slate-500">{note.sentence}</p>
    ) : (
      <div
        className={`flex items-start gap-2 rounded-2xl border px-3.5 py-3 text-xs leading-relaxed ${
          note.tone === 'warn'
            ? 'border-amber-300/50 bg-amber-50/50 text-amber-900'
            : 'border-red-300/40 bg-red-50/40 text-red-900'
        }`}
        role="status"
      >
        <AlertTriangle aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p>{note.sentence}</p>
          {note.unplaced > 0 && (
            <p className="mt-1 font-semibold">
              {isArabic
                ? `${note.unplaced} درس مش لاقي مكان قبل الامتحان.`
                : `${note.unplaced} lesson(s) did not fit before the exam.`}
            </p>
          )}
          <button
            onClick={onRebuild}
            className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-current/20 bg-surface/70 px-3 py-2 text-[11px] font-bold"
          >
            <SlidersHorizontal aria-hidden="true" className="w-3.5 h-3.5" />
            {isArabic ? 'عدّل الساعات أو المواد' : 'Change hours or subjects'}
          </button>
        </div>
      </div>
    )
  ) : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      {!plan ? (
        <section className="panel rounded-3xl border border-slate-200 p-6 sm:p-10 text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center">
            <GraduationCap aria-hidden="true" className="w-8 h-8 text-brand-blue-dark" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            {isArabic ? 'خطوتين ونطلعلك جدول كامل' : 'Two steps to your full schedule'}
          </h1>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            {isArabic
              ? 'اختار سنتك الدراسية (المنهج محفوظ عندنا جاهز)، وقولنا بتذاكر قد إيه في اليوم، وإحنا نوزّع أبواب المنهج على أيامك قبل الامتحان.'
              : 'Pick your academic year (the curriculum is already stored), tell us how long you study daily, and we distribute its chapters across your days before the exam.'}
          </p>
          <button
            onClick={onRebuild}
            className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-brand-blue hover:bg-brand-blue-dark text-white text-sm font-bold"
          >
            <Play aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'يلا نبدأ' : "Let's start"}
          </button>

          {legacyTasks.length > 0 && (
            <div className="pt-4 border-t border-slate-200 text-start space-y-2">
              <h2 className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                <Clock aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                {isArabic ? 'مهامك الحالية' : 'Your current tasks'}
              </h2>
              {legacyTasks.map(task => (
                <button
                  key={task.id}
                  onClick={() => onToggleLegacyTask(task.id)}
                  className={`w-full p-3 rounded-xl border text-start flex items-center gap-2.5 ${
                    task.isCompleted ? 'bg-slate-50/40 border-emerald-300/25' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                      task.isCompleted ? 'bg-emerald-500' : 'border-2 border-slate-300'
                    }`}
                  >
                    {task.isCompleted && <CheckCircle aria-hidden="true" className="w-3 h-3 text-slate-900" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[11px] font-semibold truncate ${task.isCompleted ? 'text-slate-500 line-through' : 'text-slate-700'}`}>
                      {isArabic ? task.titleAr || task.title : task.title}
                    </span>
                    <span className="block text-[10px] text-slate-500 mt-0.5">
                      {task.subject} • {task.scheduledTime} • {task.durationMinutes}m
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          <FocusCard
            sessions={plan.sessions}
            today={today}
            name={(isArabic ? student.fullNameAr || student.fullName : student.fullName).split(' ')[0]}
            isArabic={isArabic}
            onComplete={session => {
              if (!session.isCompleted) onToggleSession(session);
            }}
            onFinished={session => onSessionFinished?.(session)}
          />

          {noteLine}

          {overdueCount > 0 && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-50/30 px-3.5 py-3 flex items-center gap-3">
              <p className="flex-1 text-xs text-amber-900 leading-relaxed">
                {isArabic
                  ? `${overdueCount} جلسة اتأجلت. نرتّبها على الأيام الجاية؟`
                  : `${overdueCount} session(s) were postponed. Fit them into the coming days?`}
              </p>
              <button
                onClick={onReschedule}
                className="shrink-0 rounded-xl bg-amber-400 px-3.5 py-2.5 text-xs font-black text-amber-950"
              >
                {isArabic ? 'رتّب المتأجل' : 'Reschedule'}
              </button>
            </div>
          )}

          <section className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3" aria-labelledby="today-tasks">
            <div className="flex items-center justify-between gap-2">
              <h2 id="today-tasks" className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                {isArabic ? 'مهام النهاردة' : "Today's sessions"}
              </h2>
              <span className="text-[11px] text-slate-500 font-mono">
                {todaySessions.length - openToday.length}/{todaySessions.length}
              </span>
            </div>

            {todaySessions.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isArabic ? 'مفيش جلسات النهاردة (يوم راحة أو الخطة لسه ما بدأتش).' : 'No sessions today (rest day or the plan has not started).'}
              </p>
            ) : (
              <ul className="space-y-2">
                {shownTasks.map(session => (
                  <li key={session.id}>
                    <button
                      onClick={() => onToggleSession(session)}
                      className={`w-full p-3 rounded-2xl border text-start flex items-start gap-3 ${
                        session.isCompleted ? 'bg-slate-50/40 border-emerald-300/30' : 'bg-slate-50/90 border-slate-200'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-lg flex items-center justify-center shrink-0 ${
                          session.isCompleted ? 'bg-emerald-500 text-slate-900' : 'border-2 border-slate-300'
                        }`}
                      >
                        {session.isCompleted && <CheckCircle aria-hidden="true" className="w-3.5 h-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-xs sm:text-sm font-bold ${session.isCompleted ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                          {isArabic ? session.titleAr : session.title}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                          <span className="rounded bg-surface px-1.5 py-0.5 font-bold text-slate-600 border border-slate-200">
                            {kindLabel(session.kind, isArabic)}
                          </span>
                          <span>{session.durationMinutes} {isArabic ? 'دقيقة' : 'min'}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              onClick={onViewPlan}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold text-brand-blue-dark hover:bg-slate-100"
            >
              {restCount > 0
                ? (isArabic ? `وفيه ${restCount} جلسة كمان في خطتي` : `${restCount} more session(s) in my plan`)
                : (isArabic ? 'شوف خطتي كاملة' : 'See my full plan')}
              <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          </section>

          {onSaveStudent && completedSessions > 0 && (
            <ReminderPrompt student={student} isArabic={isArabic} onSave={onSaveStudent} />
          )}

          <WeekRhythm sessions={plan.sessions} today={today} isArabic={isArabic} />

          <p className="text-[11px] text-slate-500 text-center leading-relaxed">
            {isArabic
              ? `باقي ${examDaysLeft} يوم على الامتحان · ${overallPlanProgress}% من الخطة · ${completedSessions} جلسة خلصتها`
              : `${examDaysLeft} days to the exam · ${overallPlanProgress}% of the plan · ${completedSessions} session(s) done`}
          </p>
        </>
      )}
    </div>
  );
};

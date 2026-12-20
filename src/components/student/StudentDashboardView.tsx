import { PlansModal } from '../plans/PlansModal';
import { useModalEscape } from '../../lib/useModalEscape';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GeneratedPlan, Student, StudyProfile, StudySession } from '../../types';
import { Logo } from '../brand/Logo';
import { StudySetupWizard } from './StudySetupWizard';
import { buildPathCurriculum } from '../../data/pathCurriculum';
import { StudentSettings } from './StudentSettings';
import { MinistryLinks } from './MinistryLinks';
import { TodayScreen } from './TodayScreen';
import { PlanScreen } from './PlanScreen';
import { CurriculumScreen } from './CurriculumScreen';
import { buildTodayNote } from '../../lib/todayNote';
import { appendQuizResult } from '../../lib/quizHistory';
import { track } from '../../lib/analytics';
import { subscribeHidden } from '../../lib/questionOverrides';
import type { HiddenByLesson } from '../../lib/questionIndex';
// صفحة الأسئلة معاها فهرس البنوك (٤٤٠ كيلو)، فبتتحمّل لما الطالب يفتح التبويب
// مش مع لوحة الطالب نفسها.
const StudentQuestions = React.lazy(() =>
  import('./StudentQuestions').then(m => ({ default: m.StudentQuestions }))
);
import { WeekRhythm } from './WeekRhythm';
import { Button } from '../ui/button';
import { Tab, TabList, bottomTabClass } from '../ui/tabs';
import { overdueSessions, rescheduleOverdue } from '../../lib/reschedule';
import { formatDateAr, planProgressPercent } from '../../lib/planEngine';
import { AlertTriangle, Award, BookOpen, Calendar, CheckCircle, CheckCircle2, Clock, FileText, Flame, Globe, GraduationCap, Home, KeyRound, Laptop, Library, ListChecks, ListTodo, LogOut, MoreHorizontal, Package, Play, PlusCircle, RefreshCw, Settings, Shield, ShieldCheck, Smartphone, Tablet, Target, Trash2, TrendingUp, X } from 'lucide-react';

interface StudentDashboardViewProps {
  student: Student;
  isArabic: boolean;
  isAdmin?: boolean;
  onGoToActivation: (code?: string) => void;
  onSwitchToAdmin: () => void;
  onLogout: () => void;
  onToggleLanguage?: () => void;
  onUpdateStudent?: (updated: Student) => void;
  /** baseStudent: أحدث نسخة من الملف (لو فيه تعديل لسه مش ظاهر في الـ state) */
  onSavePlan?: (plan: GeneratedPlan, baseStudent?: Student) => void;
  /** إعداد الطالب لأول مرة: السنة + عاداته اليومية + الجدول */
  onSaveSetup?: (profile: StudyProfile, plan: GeneratedPlan) => void;
  /** نبضة حضور: بتتنادى لما الطالب يفتح قسم، ووضع المعاينة عند الأدمن بيقراها */
  onPresence?: (screen: SubTab) => void;
}

export type SubTab = 'home' | 'plan' | 'curriculum' | 'questions' | 'exam' | 'settings' | 'devices';

const todayIso = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;
};

export const StudentDashboardView: React.FC<StudentDashboardViewProps> = ({
  student,
  isArabic,
  isAdmin = false,
  onGoToActivation,
  onSwitchToAdmin,
  onLogout,
  onToggleLanguage,
  onUpdateStudent,
  onSavePlan,
  onSaveSetup,
  onPresence,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('home');

  // نبضة حضور: أول ما الطالب يفتح اللوحة أو يتنقل بين قسم، بنسجّل القسم اللي
  // فاتحه عشان الأدمن في وضع المعاينة يشوفه. مفيش كتابة لكل رندر: نفس القسم
  // ما بيتكتبش تاني قبل ٦٠ ثانية.
  const lastPresence = useRef<{ screen: SubTab; at: number } | null>(null);
  useEffect(() => {
    if (!onPresence) return;
    const now = Date.now();
    const prev = lastPresence.current;
    if (prev && prev.screen === activeSubTab && now - prev.at < 60_000) return;
    lastPresence.current = { screen: activeSubTab, at: now };
    onPresence(activeSubTab);
  }, [activeSubTab, onPresence]);
  // الأسئلة اللي الإدارة شالتها — الطالب مش بيشوفها
  // الأسئلة اللي الإدارة شالتها، مجمّعة لكل درس — عدّاد الدرس بيتقرا من فهرس
  // البنوك من غير ما ينزّل بنك
  const [hiddenByLesson, setHiddenByLesson] = useState<HiddenByLesson>(new Map());
  useEffect(() => subscribeHidden((_ids, byLesson) => setHiddenByLesson(byLesson)), []);
  const [showBuilder, setShowBuilder] = useState(false);
  // الجلسة اللي الطالب قال عليها «خلصت»: بعد تسجيلها بنفتح امتحان درسها فورًا
  const [examSession, setExamSession] = useState<StudySession | null>(null);
  const [showPlans, setShowPlans] = useState(false);
  const openPlans = () => {
    setShowPlans(true);
    void track('plans_opened', { from: 'student_dashboard' });
  };
  const curriculum = buildPathCurriculum({
    stageId: student.curriculumStageId,
    path: student.academicPath
  });
  const [menuOpen, setMenuOpen] = useState(false);
  useModalEscape(menuOpen, () => setMenuOpen(false));
  const [saveNote, setSaveNote] = useState<string | null>(null);

  const plan = student.generatedPlan || null;
  /** الطالب الجديد: لازم يختار سنته ويوصف يومه قبل ما نعرض جدول */
  const needsSetup = !plan;
  const today = todayIso();

  // أول دخول: بنفتح إعداد السنة/اليوم تلقائياً (مرة واحدة بس)
  const autoOpened = useRef(false);
  useEffect(() => {
    if (needsSetup && !autoOpened.current && onSaveSetup) {
      autoOpened.current = true;
      setShowBuilder(true);
    }
  }, [needsSetup, onSaveSetup]);
  const todaySessions = useMemo(
    () => (plan ? plan.sessions.filter(s => s.date === today) : []),
    [plan, today]
  );
  const nextSessions = useMemo(() => {
    if (!plan) return [];
    const upcoming = plan.sessions.filter(s => s.date > today).slice(0, 5);
    if (upcoming.length >= 5) return upcoming;
    const past = plan.sessions.filter(s => s.date <= today && !s.isCompleted).slice(0, 5 - upcoming.length);
    return [...past, ...upcoming];
  }, [plan, today]);

  const examDaysLeft = plan?.examDate
    ? Math.max(0, Math.round((new Date(`${plan.examDate}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000))
    : student.revisionPlanner?.daysRemaining || 0;

  const completedSessions = plan ? plan.sessions.filter(s => s.isCompleted).length : 0;
  const overallPlanProgress = planProgressPercent(plan);
  /** مواد المنهج اللي أبوابها تقديرية (مفيش فهرس كتاب وزارة ليها) */
  const estimatedSubjects = curriculum ? curriculum.subjects.filter(s => !s.bookSource).length : 0;

  const activeStudent = student;

  /** جملة المحرك عن حالة الخطة (كانت بتتحسب ومش بتظهر للطالب) */
  const todayNote = useMemo(
    () => (plan && curriculum ? buildTodayNote({ curriculum, student, plan, isArabic }) : null),
    [curriculum, student, plan, isArabic]
  );

  const flash = (msg: string) => {
    setSaveNote(msg);
    setTimeout(() => setSaveNote(null), 3000);
  };

  /* ---------- actions ---------- */

  const handleToggleSession = (session: StudySession) => {
    if (!plan || !onUpdateStudent) return;
    const updatedPlan: GeneratedPlan = {
      ...plan,
      sessions: plan.sessions.map(s => (s.id === session.id ? { ...s, isCompleted: !s.isCompleted } : s))
    };
    onUpdateStudent({ ...activeStudent, generatedPlan: updatedPlan });
    if (!session.isCompleted) {
      void track('session_done', {
        chapter: (isArabic ? session.titleAr : session.title).slice(0, 60),
        minutes: session.durationMinutes,
        completed: true
      });
    }
  };

  /**
   * نتيجة اختبار درس: بتتضاف لملف الطالب (آخر ٢٠٠ نتيجة بس — الملف مش سجل دائم).
   * دي البيانات الوحيدة اللي بتخلي «نتائج الاختبارات» في تقرير ولي الأمر حقيقية.
   */
  const handleQuizResult = (result: { lessonId: string; lessonTitle: string; correct: number; total: number }) => {
    if (!onUpdateStudent) return;
    // الاختبار نفسه خلص وعرض نتيجته قبل السطر ده. الحفظ هنا مش شرط لعرض
    // النتيجة، ولو فشل (شبكة/قواعد) مابنكسرش حاجة في وش الطالب.
    try {
      onUpdateStudent({ ...activeStudent, quizResults: appendQuizResult(activeStudent.quizResults, result) });
    } catch (error) {
      console.warn('[quiz] could not record result', error);
    }
  };

  const handleReschedule = () => {
    if (!plan || !onUpdateStudent) return;
    const r = rescheduleOverdue(plan, today);
    if (r.moved > 0) onUpdateStudent({ ...activeStudent, generatedPlan: r.plan });
    flash(
      r.unplaced > 0
        ? (isArabic
            ? `اتنقلت ${r.moved} جلسة. و${r.unplaced} ملقيناش لها مكان قبل الامتحان، زوّد وقت المذاكرة اليومي.`
            : `${r.moved} moved. ${r.unplaced} did not fit before the exam, increase daily study time.`)
        : (isArabic ? `اتنقلت ${r.moved} جلسة لأيام جاية ✓` : `${r.moved} session(s) moved ✓`)
    );
  };

  const handleSetupFinish = (profile: StudyProfile, generated: GeneratedPlan) => {
    if (!onSaveSetup) return;
    onSaveSetup(profile, generated);
    setShowBuilder(false);
    setActiveSubTab('home');
    flash(isArabic ? 'تم بناء جدولك على كل المنهج!' : 'Your full curriculum schedule is ready!');
  };

  const handleToggleLegacyTask = (taskId: string) => {
    if (!onUpdateStudent) return;
    onUpdateStudent({
      ...activeStudent,
      dailyTasks: (activeStudent.dailyTasks || []).map(t =>
        t.id === taskId ? { ...t, isCompleted: !t.isCompleted } : t
      )
    });
  };

  const handleDeletePlan = () => {
    if (!onUpdateStudent) return;
    onUpdateStudent({ ...activeStudent, generatedPlan: null });
    flash(isArabic ? 'تم حذف الخطة الحالية، يمكنك بناء خطة جديدة.' : 'Plan removed. You can build a new one.');
  };

  /* ---------- small UI helpers ---------- */


  const navItems: { key: SubTab; labelAr: string; labelEn: string; icon: React.ReactNode }[] = [
    { key: 'home', labelAr: 'الرئيسية', labelEn: 'Home', icon: <Home aria-hidden="true" className="w-5 h-5" /> },
    { key: 'plan', labelAr: 'خطتي', labelEn: 'My plan', icon: <Calendar aria-hidden="true" className="w-5 h-5" /> },
    { key: 'curriculum', labelAr: 'منهجي', labelEn: 'Curriculum', icon: <Library aria-hidden="true" className="w-5 h-5" /> },
    { key: 'questions', labelAr: 'أسئلتي', labelEn: 'Questions', icon: <ListChecks aria-hidden="true" className="w-5 h-5" /> },
    { key: 'exam', labelAr: 'الامتحان', labelEn: 'Exam', icon: <Target aria-hidden="true" className="w-5 h-5" /> },
    { key: 'settings', labelAr: 'إعداداتي', labelEn: 'Settings', icon: <Settings aria-hidden="true" className="w-5 h-5" /> }
  ];

  const desktopTabs: { key: SubTab; labelAr: string; labelEn: string; icon: React.ReactNode }[] = [
    ...navItems,
    { key: 'devices', labelAr: 'الأجهزة والاشتراك', labelEn: 'Devices & Plan', icon: <ShieldCheck aria-hidden="true" className="w-5 h-5" /> }
  ];

  return (
    <div className="min-h-screen bg-surface text-slate-800 flex flex-col font-sans selection:bg-brand-blue selection:text-white">

      {/* ============ Header ============ */}
      <header className="bg-slate-50/95 border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-2">

          <button onClick={() => setActiveSubTab('home')} className="flex items-center gap-2 min-w-0">
            <Logo variant="student-dash" size="sm" isArabic={isArabic} />
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">

            {/* Subscription badge (desktop) */}
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-raised border border-brand-blue/40 text-xs font-bold text-ink">
              <Award aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
              <span>{student.subscriptionPlan}</span>
            </div>

            {onToggleLanguage && (
              <Button
                variant="secondary"
                size="icon"
                onClick={onToggleLanguage}
                aria-label={isArabic ? 'Switch to English' : 'التحويل للعربية'}
                title={isArabic ? 'Switch to English' : 'التحويل للعربية'}
                className="text-slate-600"
              >
                <Globe aria-hidden="true" className="w-4 h-4" />
              </Button>
            )}

            {/* Account menu */}
            <div className="relative">
              <button
                onClick={() => setMenuOpen(v => !v)}
                className="flex items-center gap-2 p-1 pl-2 rtl:pl-1 rtl:pr-2 rounded-xl bg-slate-100 hover:bg-slate-300"
              >
                <span className="hidden sm:inline text-xs font-bold text-slate-700 max-w-[110px] truncate">
                  {isArabic ? student.fullNameAr || student.fullName : student.fullName}
                </span>
                <img
                  src={student.avatarUrl}
                  alt={student.fullName}
                  width={32}
                  height={32}
                  className="w-8 h-8 rounded-lg object-cover border border-brand-blue/40"
                />
              </button>

              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute z-50 mt-2 w-56 rounded-2xl bg-slate-50 border border-slate-200 shadow-md p-1.5 end-0">
                    <div className="px-3 py-2 border-b border-slate-200 mb-1">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {isArabic ? student.fullNameAr || student.fullName : student.fullName}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono truncate">{student.studentId}</div>
                    </div>

                    <button
                      onClick={() => { setMenuOpen(false); setActiveSubTab('settings'); }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <Settings aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                      {isArabic ? 'إعدادات الحساب' : 'Account settings'}
                    </button>

                    <button
                      onClick={() => { setMenuOpen(false); onGoToActivation(); }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <KeyRound aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                      {isArabic ? 'تفعيل كود' : 'Redeem code'}
                    </button>

                    {isAdmin && (
                      <button
                        onClick={() => { setMenuOpen(false); onSwitchToAdmin(); }}
                        className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-blue-800 hover:bg-blue-100/50"
                      >
                        <Shield aria-hidden="true" className="w-4 h-4 text-blue-700" />
                        {isArabic ? 'لوحة الإدارة' : 'Admin dashboard'}
                      </button>
                    )}

                    <button
                      onClick={() => { setMenuOpen(false); onLogout(); }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-red-700 hover:bg-red-100/50"
                    >
                      <LogOut aria-hidden="true" className="w-4 h-4" />
                      {isArabic ? 'تسجيل الخروج' : 'Log out'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Desktop sub-navigation: شريط تابات واحد زي لوحة الأدمن */}
        <div className="hidden md:block border-t border-slate-200/70">
          <div className="max-w-7xl mx-auto px-6 lg:px-8 py-1.5">
            <TabList label={isArabic ? 'أقسام لوحة الطالب' : 'Student sections'}>
              {desktopTabs.map(tab => (
                <Tab key={tab.key} active={activeSubTab === tab.key} onClick={() => setActiveSubTab(tab.key)}>
                  {tab.icon}
                  <span>{isArabic ? tab.labelAr : tab.labelEn}</span>
                </Tab>
              ))}
            </TabList>
          </div>
        </div>
      </header>

      {/* ============ Body ============ */}
      <main className="max-w-7xl mx-auto w-full px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex-1 space-y-4 sm:space-y-6 pb-28 md:pb-8">

        {saveNote && (
          <div className="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-300/40 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
            {saveNote}
          </div>
        )}

        {/* ---------- HOME ---------- */}
        {activeSubTab === 'home' && (
          <TodayScreen
            student={activeStudent}
            plan={plan}
            today={today}
            isArabic={isArabic}
            examDaysLeft={examDaysLeft}
            overallPlanProgress={overallPlanProgress}
            completedSessions={completedSessions}
            todaySessions={todaySessions}
            legacyTasks={activeStudent.dailyTasks || []}
            note={todayNote}
            overdueCount={plan ? overdueSessions(plan, today).length : 0}
            onRebuild={() => setShowBuilder(true)}
            onToggleSession={handleToggleSession}
            onSessionFinished={session => {
              setExamSession(session);
              setActiveSubTab('questions');
            }}
            onToggleLegacyTask={handleToggleLegacyTask}
            onReschedule={handleReschedule}
            onViewPlan={() => setActiveSubTab('plan')}
            onSaveStudent={onUpdateStudent}
          />
        )}

        {/* ---------- PLAN ---------- */}
        {activeSubTab === 'plan' && (
          <PlanScreen
            plan={plan}
            isArabic={isArabic}
            progress={overallPlanProgress}
            estimatedSubjects={estimatedSubjects}
            onDelete={handleDeletePlan}
            onToggleSession={handleToggleSession}
            onRebuild={() => setShowBuilder(true)}
          />
        )}

        {/* ---------- CURRICULUM (منهج سنتي) ---------- */}
        {activeSubTab === 'questions' && (
          <React.Suspense
            fallback={
              <p className="text-xs text-slate-500 px-1">
                {isArabic ? 'بنجهّز الأسئلة…' : 'Loading the questions…'}
              </p>
            }
          >
            <StudentQuestions
              isArabic={isArabic}
              stageId={student.curriculumStageId}
              hiddenByLesson={hiddenByLesson}
              todaySessions={todaySessions}
              openSession={examSession}
              onSessionOpened={() => setExamSession(null)}
              religiousEducation={activeStudent.academicPath?.religiousEducation ?? null}
              academicPath={activeStudent.academicPath ?? null}
              subjectIds={activeStudent.studyProfile?.subjectIds ?? []}
              onCompletePath={() => setActiveSubTab('settings')}
              student={activeStudent}
              onSeePlans={openPlans}
              onChooseReligiousEducation={choice => {
                if (!onUpdateStudent) return;
                const base = activeStudent.academicPath || { languageTrack: 'arabic' as const, system: 'general' as const };
                onUpdateStudent({ ...activeStudent, academicPath: { ...base, religiousEducation: choice } });
              }}
              onQuizResult={handleQuizResult}
            />
          </React.Suspense>
        )}

        {activeSubTab === 'curriculum' && (
          <CurriculumScreen
            curriculum={curriculum}
            student={activeStudent}
            plan={plan}
            isArabic={isArabic}
            onRebuild={() => setShowBuilder(true)}
          />
        )}

        {/* ---------- EXAM ---------- */}
        {activeSubTab === 'exam' && (
          <div className="space-y-4">
            <div className="panel rounded-3xl border border-slate-200 p-5 space-y-4">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Target aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
                {isArabic ? 'خطة الامتحان' : 'Exam plan'}
              </h2>

              {!plan ? (
                <div className="text-center py-6 space-y-3">
                  <p className="text-xs text-slate-500">{isArabic ? 'حدد امتحانك ووقتك اليومي عشان نحسب لك العد التنازلي والمراجعات.' : 'Set your exam and daily time to see the countdown and revisions.'}</p>
                  <button
                    onClick={() => setShowBuilder(true)}
                    className="px-5 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold"
                  >
                    {isArabic ? 'حدد الامتحان' : 'Set the exam'}
                  </button>
                </div>
              ) : (
                <>
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-brand-blue/15 to-slate-50 border border-brand-blue/30 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-slate-500">{isArabic ? 'يوم الامتحان' : 'Exam date'}</div>
                      <div className="text-base font-black text-slate-900">{formatDateAr(plan.examDate)}</div>
                    </div>
                    <div className="text-center shrink-0">
                      <div className="text-2xl font-black text-blue-700">{examDaysLeft}</div>
                      <div className="text-[10px] text-slate-500">{isArabic ? 'يوم متبقي' : 'days left'}</div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-slate-600">{isArabic ? 'خطة المراجعة' : 'Revision plan'}</h3>
                    {plan.rounds.length === 0 && (
                      <p className="text-[11px] text-slate-500">{isArabic ? 'بدون جولات مراجعة (اخترت بدون).' : 'No revision rounds selected.'}</p>
                    )}
                    {plan.rounds.map(r => (
                      <div key={`exam-${r.id}`} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-slate-900 truncate">{isArabic ? r.titleAr : r.title}</div>
                          <div className="text-[10px] text-slate-500 font-mono">{r.startDate} {isArabic ? '←' : '→'} {r.targetDate}</div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">{r.status}</span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setShowBuilder(true)}
                      className="py-2.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold"
                    >
                      {isArabic ? 'تعديل الجدول' : 'Adjust schedule'}
                    </button>
                    <button
                      onClick={() => setActiveSubTab('plan')}
                      className="py-2.5 rounded-xl bg-brand-blue text-white text-[11px] font-bold"
                    >
                      {isArabic ? 'جدول المذاكرة' : 'Study schedule'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ---------- SETTINGS ---------- */}
        {activeSubTab === 'settings' && onUpdateStudent && (
          <StudentSettings
            student={student}
            isArabic={isArabic}
            onSave={(updated) => {
              onUpdateStudent(updated);
              flash(isArabic ? 'تم تحديث بياناتك.' : 'Profile updated.');
            }}
            onBack={() => setActiveSubTab('home')}
          />
        )}

        {/* ---------- DEVICES & SUBSCRIPTION ---------- */}
        {activeSubTab === 'devices' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="panel rounded-3xl p-5 border border-slate-200 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
                {isArabic ? 'باقة الاشتراك' : 'Subscription'}
              </h2>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-brand-blue/30 space-y-2 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">{isArabic ? 'الباقة' : 'Plan'}</span>
                  <span className="font-black text-brand-blue-dark">{student.subscriptionPlan}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{isArabic ? 'التفعيل' : 'Activated'}</span>
                  <span className="text-slate-900 font-mono">{student.registrationDate?.split('T')[0]}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{isArabic ? 'الانتهاء' : 'Expires'}</span>
                  <span className="text-emerald-700 font-mono font-bold">{student.subscriptionExpiryDate?.split('T')[0]}</span>
                </div>
              </div>
              <button
                onClick={() => onGoToActivation()}
                className="w-full py-2.5 rounded-xl bg-slate-50 hover:bg-slate-200 text-brand-blue-dark border border-brand-blue/40 text-[11px] font-bold flex items-center justify-center gap-1.5"
              >
                <KeyRound aria-hidden="true" className="w-3.5 h-3.5" />
                {isArabic ? 'تفعيل كود تجديد' : 'Redeem renewal code'}
              </button>
              <button
                onClick={openPlans}
                className="w-full py-2.5 rounded-xl bg-brand-blue/20 text-slate-900 border border-brand-blue/40 text-[11px] font-bold flex items-center justify-center gap-1.5"
              >
                <Package aria-hidden="true" className="w-3.5 h-3.5" />
                {isArabic ? 'الباقات والتجربة المجانية' : 'Plans & free trial'}
              </button>
            </div>

            <div className="panel rounded-3xl p-5 border border-slate-200 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck aria-hidden="true" className="w-5 h-5 text-emerald-700" />
                {isArabic ? 'الأجهزة المسجلة' : 'Devices'}
              </h2>
              <div className="space-y-2">
                {student.registeredDevices?.map(dev => (
                  <div key={dev.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-brand-blue-dark shrink-0">
                        {dev.deviceType === 'desktop' && <Laptop aria-hidden="true" className="w-4 h-4" />}
                        {dev.deviceType === 'mobile' && <Smartphone aria-hidden="true" className="w-4 h-4" />}
                        {dev.deviceType === 'tablet' && <Tablet aria-hidden="true" className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{dev.deviceName}</div>
                        <div className="text-slate-500 text-[10px] truncate">{dev.os} • {dev.browser}</div>
                      </div>
                    </div>
                    {dev.isCurrent && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-300/30 shrink-0">
                        {isArabic ? 'الحالي' : 'Current'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

      </main>

      {/* ============ Mobile bottom navigation ============ */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line bg-surface-raised px-1.5 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))]"
        aria-label={isArabic ? 'أقسام لوحة الطالب' : 'Student sections'}
      >
        <div className="flex items-stretch gap-0.5 overflow-x-auto">
          {navItems.map(item => (
            <button
              key={item.key}
              onClick={() => setActiveSubTab(item.key)}
              aria-current={activeSubTab === item.key ? 'page' : undefined}
              className={bottomTabClass(activeSubTab === item.key, 'flex-1 min-w-[56px]')}
            >
              {item.icon}
              <span className="max-w-full">{isArabic ? item.labelAr : item.labelEn}</span>
            </button>
          ))}
        </div>
      </nav>

      {showPlans && (
        <PlansModal isArabic={isArabic} student={student} onClose={() => setShowPlans(false)} onGoToActivation={onGoToActivation} />
      )}

      {/* ============ First-run setup / rebuild schedule ============ */}
      {showBuilder && (
        <StudySetupWizard
          student={student}
          isArabic={isArabic}
          onRestart={plan ? () => setShowBuilder(false) : undefined}
          onFinish={handleSetupFinish}
          onGoToActivation={onGoToActivation}
        />
      )}

      <footer className="max-w-7xl mx-auto w-full text-center text-[11px] text-slate-500 py-4 border-t border-slate-200/60 mb-16 md:mb-0">
        © 2026 SSP • {isArabic ? 'جدولك مبني على منهج سنتك' : 'Your schedule is built on your year’s curriculum'}
      </footer>

    </div>
  );
};

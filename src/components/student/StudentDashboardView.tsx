import { PlansModal } from '../plans/PlansModal';
import { useModalEscape } from '../../lib/useModalEscape';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GeneratedPlan, Student, StudyProfile, StudySession } from '../../types';
import { Logo } from '../brand/Logo';
import { StudySetupWizard } from './StudySetupWizard';
import { buildPathCurriculum } from '../../data/pathCurriculum';
import { StudentSettings } from './StudentSettings';
import { MinistryLinks } from './MinistryLinks';
import { FocusCard } from './FocusCard';
import { WeekRhythm } from './WeekRhythm';
import { overdueSessions, rescheduleOverdue } from '../../lib/reschedule';
import { formatDateAr, planProgressPercent } from '../../lib/planEngine';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  Globe,
  GraduationCap,
  Home,
  KeyRound,
  Laptop,
  Library,
  ListTodo,
  LogOut,
  MoreHorizontal,
  Package,
  Play,
  PlusCircle,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Tablet,
  Target,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';

interface StudentDashboardViewProps {
  student: Student;
  isArabic: boolean;
  isAdmin?: boolean;
  onGoToActivation: () => void;
  onSwitchToAdmin: () => void;
  onLogout: () => void;
  onToggleLanguage?: () => void;
  onUpdateStudent?: (updated: Student) => void;
  /** baseStudent: أحدث نسخة من الملف (لو فيه تعديل لسه مش ظاهر في الـ state) */
  onSavePlan?: (plan: GeneratedPlan, baseStudent?: Student) => void;
  /** إعداد الطالب لأول مرة: السنة + عاداته اليومية + الجدول */
  onSaveSetup?: (profile: StudyProfile, plan: GeneratedPlan) => void;
}

type SubTab = 'home' | 'plan' | 'curriculum' | 'exam' | 'settings' | 'devices';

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
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('home');
  const [showBuilder, setShowBuilder] = useState(false);
  const [showPlans, setShowPlans] = useState(false);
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

  const activeStudent = student;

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

  const kindStyles = (kind: StudySession['kind']) => {
    if (kind === 'revision') return { bg: 'bg-blue-50/60', text: 'text-blue-700', border: 'border-blue-300/30', labelAr: 'مراجعة', labelEn: 'Revision' };
    if (kind === 'mock') return { bg: 'bg-emerald-50/60', text: 'text-emerald-700', border: 'border-emerald-300/30', labelAr: 'امتحان تجريبي', labelEn: 'Mock exam' };
    return { bg: 'bg-brand-blue/15', text: 'text-brand-blue-dark', border: 'border-brand-blue/30', labelAr: 'مذاكرة', labelEn: 'Study' };
  };

  const navItems: { key: SubTab; labelAr: string; labelEn: string; icon: React.ReactNode }[] = [
    { key: 'home', labelAr: 'الرئيسية', labelEn: 'Home', icon: <Home aria-hidden="true" className="w-5 h-5" /> },
    { key: 'plan', labelAr: 'خطتي', labelEn: 'My plan', icon: <Calendar aria-hidden="true" className="w-5 h-5" /> },
    { key: 'curriculum', labelAr: 'منهجي', labelEn: 'Curriculum', icon: <Library aria-hidden="true" className="w-5 h-5" /> },
    { key: 'exam', labelAr: 'الامتحان', labelEn: 'Exam', icon: <Target aria-hidden="true" className="w-5 h-5" /> },
    { key: 'settings', labelAr: 'إعداداتي', labelEn: 'Settings', icon: <Settings aria-hidden="true" className="w-5 h-5" /> }
  ];

  const desktopTabs: { key: SubTab; labelAr: string; labelEn: string; icon: React.ReactNode }[] = [
    ...navItems,
    { key: 'devices', labelAr: 'الأجهزة والاشتراك', labelEn: 'Devices & Plan', icon: <ShieldCheck aria-hidden="true" className="w-5 h-5" /> }
  ];

  return (
    <div className="min-h-screen bg-white text-slate-800 flex flex-col font-sans selection:bg-brand-blue selection:text-white">

      {/* ============ Header ============ */}
      <header className="bg-slate-50/95 border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-2">

          <button onClick={() => setActiveSubTab('home')} className="flex items-center gap-2 min-w-0">
            <Logo variant="student-dash" size="sm" isArabic={isArabic} />
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">

            {/* Subscription badge (desktop) */}
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-brand-blue/20 to-brand-blue/20 border border-brand-blue/40 text-xs font-bold text-slate-900">
              <Award aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
              <span>{student.subscriptionPlan}</span>
            </div>

            {onToggleLanguage && (
              <button
                onClick={onToggleLanguage}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-300 text-slate-600 text-xs font-bold"
                aria-label={isArabic ? 'Switch to English' : 'التحويل للعربية'}
                title={isArabic ? 'Switch to English' : 'التحويل للعربية'}
              >
                <Globe aria-hidden="true" className="w-4 h-4" />
              </button>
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
                  className="w-8 h-8 rounded-lg object-cover border border-brand-blue/40"
                />
              </button>

              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute z-50 mt-2 w-56 rounded-2xl bg-slate-50 border border-slate-200 shadow-lg p-1.5 end-0">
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

        {/* Desktop sub-navigation */}
        <div className="hidden md:block border-t border-slate-200/70">
          <div className="max-w-7xl mx-auto px-6 lg:px-8 flex items-center gap-1 overflow-x-auto py-1.5">
            {desktopTabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveSubTab(tab.key)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                  activeSubTab === tab.key
                    ? 'bg-brand-blue text-white'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                }`}
              >
                {tab.icon}
                <span>{isArabic ? tab.labelAr : tab.labelEn}</span>
              </button>
            ))}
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
          <div className="space-y-4 sm:space-y-6">

            {/* Welcome hero */}
            <div className="panel rounded-3xl p-5 sm:p-7 border border-slate-200 relative overflow-hidden bg-gradient-to-br from-slate-50/90 via-slate-50/60 to-brand-blue/10">

              <div className="relative z-10 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30">
                    <GraduationCap aria-hidden="true" className="w-3 h-3" />
                    {isArabic ? student.academicYearAr || student.academicYear : student.academicYear}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50/60 text-emerald-700 border border-emerald-300/30">
                    <CheckCircle2 aria-hidden="true" className="w-3 h-3" />
                    {isArabic ? `باقة ${student.subscriptionPlan}` : `${student.subscriptionPlan} plan`}
                  </span>
                </div>

                <div>
                  <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-slate-900 leading-tight">
                    {isArabic
                      ? `أهلاً ${student.fullNameAr || student.fullName} 👋`
                      : `Welcome back, ${student.fullName} 👋`}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
                    {plan
                      ? (isArabic
                          ? `خطتك جاهزة على منهج سنتك: باقي ${examDaysLeft} يوم على الامتحان، ومحتاج تخلص ${todaySessions.filter(s => !s.isCompleted).length} جلسة النهاردة.`
                          : `Your curriculum plan is ready: ${examDaysLeft} days to the exam, ${todaySessions.filter(s => !s.isCompleted).length} session(s) left today.`)
                      : (isArabic
                          ? 'اختار سنتك وقولنا بتذاكر قد إيه في اليوم، وإحنا نوزّع المنهج على أيامك.'
                          : 'Pick your year and tell us your daily study time — we distribute the curriculum across your days.')}
                  </p>
                </div>

                {/* Primary CTA */}
                <button
                  onClick={() => setShowBuilder(true)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-brand-blue text-white text-sm font-bold  active:scale-[0.99]"
                >
                  <PlusCircle aria-hidden="true" className="w-5 h-5" />
                  {plan
                    ? (isArabic ? 'إعادة توزيع الجدول' : 'Rebuild the schedule')
                    : (isArabic ? 'اختار سنتك وابنِ جدولك' : 'Pick your year & build your schedule')}
                </button>

                {/* Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-2xl bg-slate-50/90 border border-slate-200 text-center">
                    <div className="flex items-center justify-center gap-1 text-amber-700 text-[10px] font-bold mb-0.5">
                      <Flame aria-hidden="true" className="w-3.5 h-3.5 fill-amber-400" />
                      {isArabic ? 'التزام' : 'Streak'}
                    </div>
                    <div className="text-lg font-black text-slate-900">
                      {student.performanceReport?.studyStreakDays || 0}
                      <span className="text-[10px] font-normal text-slate-500 mr-1 rtl:mr-0 rtl:ml-1">{isArabic ? 'يوم' : 'd'}</span>
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-50/90 border border-slate-200 text-center">
                    <div className="flex items-center justify-center gap-1 text-brand-blue-dark text-[10px] font-bold mb-0.5">
                      <TrendingUp aria-hidden="true" className="w-3.5 h-3.5" />
                      {isArabic ? 'الخطة' : 'Plan'}
                    </div>
                    <div className="text-lg font-black text-brand-blue-dark">{overallPlanProgress}%</div>
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-50/90 border border-slate-200 text-center">
                    <div className="flex items-center justify-center gap-1 text-emerald-700 text-[10px] font-bold mb-0.5">
                      <CheckCircle aria-hidden="true" className="w-3.5 h-3.5" />
                      {isArabic ? 'خلصت' : 'Done'}
                    </div>
                    <div className="text-lg font-black text-slate-900">{completedSessions}</div>
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-50/90 border border-slate-200 text-center">
                    <div className="flex items-center justify-center gap-1 text-blue-700 text-[10px] font-bold mb-0.5">
                      <Target aria-hidden="true" className="w-3.5 h-3.5" />
                      {isArabic ? 'للامتحان' : 'Exam in'}
                    </div>
                    <div className="text-lg font-black text-blue-700">
                      {examDaysLeft}
                      <span className="text-[10px] font-normal text-slate-500 mr-1 rtl:mr-0 rtl:ml-1">{isArabic ? 'يوم' : 'd'}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {plan && overdueSessions(plan, today).length > 0 && onUpdateStudent && (
              <div className="rounded-2xl border border-amber-400/30 bg-amber-50/30 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <p className="flex-1 text-sm text-amber-800/90 leading-relaxed">
                  {isArabic
                    ? `عندك ${overdueSessions(plan, today).length} جلسة اتأجلت. عادي جداً، نرتّبها لك على الأيام الجاية.`
                    : `${overdueSessions(plan, today).length} session(s) were postponed. That's fine — we'll fit them into the coming days.`}
                </p>
                <button
                  onClick={() => {
                    const r = rescheduleOverdue(plan, today);
                    if (r.moved > 0) onUpdateStudent({ ...activeStudent, generatedPlan: r.plan });
                    flash(
                      r.unplaced > 0
                        ? (isArabic
                            ? `اتنقلت ${r.moved} جلسة. و${r.unplaced} ملقيناش لها مكان قبل الامتحان — زوّد وقت المذاكرة اليومي.`
                            : `${r.moved} moved. ${r.unplaced} did not fit before the exam — increase daily study time.`)
                        : (isArabic ? `اتنقلت ${r.moved} جلسة لأيام جاية ✓` : `${r.moved} session(s) moved ✓`)
                    );
                  }}
                  className="px-4 py-2.5 rounded-xl bg-amber-400 text-amber-950 text-sm font-black"
                >
                  {isArabic ? 'رتّب المتأجل' : 'Reschedule'}
                </button>
              </div>
            )}

            {plan && (
              <FocusCard
                sessions={plan.sessions}
                today={today}
                name={(isArabic ? student.fullNameAr || student.fullName : student.fullName).split(' ')[0]}
                isArabic={isArabic}
                onComplete={session => {
                  if (!session.isCompleted) handleToggleSession(session);
                }}
              />
            )}

            {plan && <WeekRhythm sessions={plan.sessions} today={today} isArabic={isArabic} />}

            {!plan ? (
              /* Empty state: الطالب يختار سنته ويوصف يومه → البرنامج يوزّع المنهج */
              <div className="panel rounded-3xl border border-slate-200 p-6 sm:p-10 text-center space-y-4">
                <div className="w-16 h-16 mx-auto rounded-3xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center">
                  <GraduationCap aria-hidden="true" className="w-8 h-8 text-brand-blue-dark" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  {isArabic ? 'خطوتين ونطلعلك جدول كامل' : 'Two steps to your full schedule'}
                </h2>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  {isArabic
                    ? 'اختار سنتك الدراسية (المنهج محفوظ عندنا جاهز)، وقولنا بتذاكر قد إيه في اليوم — والبرنامج يوزّع أبواب المنهج على أيامك قبل الامتحان.'
                    : 'Pick your academic year (the curriculum is already stored), tell us how long you study daily, and we distribute its chapters across your days before the exam.'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-md mx-auto pt-2 text-start">
                  {[
                    { ar: '١. اختار سنتك', en: '1. Pick your year', icon: <GraduationCap aria-hidden="true" className="w-4 h-4" /> },
                    { ar: '٢. وصف يومك', en: '2. Describe your day', icon: <Clock aria-hidden="true" className="w-4 h-4" /> }
                  ].map((st, i) => (
                    <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-600 flex items-center gap-2">
                      <span className="text-brand-blue-dark">{st.icon}</span>
                      {isArabic ? st.ar : st.en}
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => setShowBuilder(true)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-sm font-bold"
                >
                  <Play aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? 'يلا نبدأ' : "Let's start"}
                </button>

                {activeStudent.dailyTasks?.length > 0 && (
                  <div className="pt-4 border-t border-slate-200 text-start space-y-2">
                    <h3 className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                      <Clock aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                      {isArabic ? 'مهامك الحالية' : 'Your current tasks'}
                    </h3>
                    {activeStudent.dailyTasks.map(task => (
                      <div
                        key={task.id}
                        onClick={() => handleToggleLegacyTask(task.id)}
                        className={`p-3 rounded-xl border cursor-pointer flex items-center gap-2.5 ${
                          task.isCompleted ? 'bg-slate-50/40 border-emerald-300/25' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                          task.isCompleted ? 'bg-emerald-500' : 'border-2 border-slate-300'
                        }`}>
                          {task.isCompleted && <CheckCircle aria-hidden="true" className="w-3 h-3 text-slate-900" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className={`text-[11px] font-semibold truncate ${task.isCompleted ? 'text-slate-500 line-through' : 'text-slate-700'}`}>
                            {isArabic ? task.titleAr || task.title : task.title}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {task.subject} • {task.scheduledTime} • {task.durationMinutes}m
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">

                {/* Today's sessions */}
                <div className="lg:col-span-2 panel rounded-3xl p-5 border border-slate-200 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                      <Clock aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
                      {isArabic ? 'مهام النهاردة' : "Today's sessions"}
                    </h2>
                    <span className="text-[11px] text-slate-500 font-mono">
                      {todaySessions.filter(s => s.isCompleted).length}/{todaySessions.length}
                    </span>
                  </div>

                  {todaySessions.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-slate-50/70 border border-slate-200 text-center text-xs text-slate-500">
                      {isArabic ? 'مفيش جلسات النهاردة (يوم راحة أو الخطة لسه ما بدأتش).' : 'No sessions today (rest day or plan not started).'}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {todaySessions.map(session => {
                        const st = kindStyles(session.kind);
                        return (
                          <div
                            key={session.id}
                            onClick={() => handleToggleSession(session)}
                            className={`p-3.5 rounded-2xl border cursor-pointer active:scale-[0.99] transition-all flex items-start gap-3 ${
                              session.isCompleted
                                ? 'bg-slate-50/40 border-emerald-300/30'
                                : 'bg-slate-50/90 border-slate-300'
                            }`}
                          >
                            <div className={`mt-0.5 w-5 h-5 rounded-lg flex items-center justify-center shrink-0 ${
                              session.isCompleted ? 'bg-emerald-500 text-slate-900' : 'border-2 border-slate-300'
                            }`}>
                              {session.isCompleted && <CheckCircle aria-hidden="true" className="w-3.5 h-3.5" />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3 className={`text-xs sm:text-sm font-bold ${session.isCompleted ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                                {isArabic ? session.titleAr : session.title}
                              </h3>
                              <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 mt-1">
                                <span className={`px-1.5 py-0.5 rounded ${st.bg} ${st.text} border ${st.border} font-bold`}>
                                  {isArabic ? st.labelAr : st.labelEn}
                                </span>
                                <span>{session.durationMinutes} {isArabic ? 'دقيقة' : 'min'}</span>
                                <span>•</span>
                                <span className="font-mono">{session.date}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    onClick={() => setActiveSubTab('plan')}
                    className="w-full py-2.5 rounded-xl bg-slate-50 hover:bg-slate-200 text-brand-blue-dark text-xs font-bold border border-slate-300"
                  >
                    {isArabic ? 'عرض الخطة كاملة' : 'View the full plan'}
                  </button>
                </div>

                {/* Side: exam countdown + next up */}
                <div className="space-y-4">
                  <div className="panel rounded-3xl p-5 border border-slate-200 space-y-3 bg-gradient-to-br from-brand-blue/10 to-transparent">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Calendar aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                      {isArabic ? 'الامتحان' : 'Exam'}
                    </h3>
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                      <div className="text-[11px] text-slate-500">{isArabic ? 'تاريخ الامتحان' : 'Exam date'}</div>
                      <div className="text-sm font-black text-slate-900">{formatDateAr(plan.examDate)}</div>
                      <div className="text-brand-blue-dark font-bold text-xs">
                        {isArabic ? `باقي ${examDaysLeft} يوم` : `${examDaysLeft} days left`}
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {isArabic
                        ? `${plan.revisionRounds} جولة مراجعة • ${plan.sessions.length} جلسة إجمالاً`
                        : `${plan.revisionRounds} revision round(s) • ${plan.sessions.length} sessions`}
                    </div>
                  </div>

                  <div className="panel rounded-3xl p-5 border border-slate-200 space-y-2.5">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <ListTodo aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                      {isArabic ? 'الجاي في خطتك' : 'Up next'}
                    </h3>
                    {nextSessions.length === 0 && (
                      <p className="text-[11px] text-slate-500">{isArabic ? 'مفيش جلسات قادمة.' : 'No upcoming sessions.'}</p>
                    )}
                    {nextSessions.map(s => (
                      <div key={`next-${s.id}`} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] flex items-center justify-between gap-2">
                        <span className="text-slate-600 truncate">{isArabic ? s.titleAr : s.title}</span>
                        <span className="text-slate-500 font-mono shrink-0">{s.date.slice(5)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <MinistryLinks isArabic={isArabic} />
          </div>
        )}

        {/* ---------- PLAN ---------- */}
        {activeSubTab === 'plan' && (
          <div className="space-y-4">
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
                  onClick={() => setShowBuilder(true)}
                  className="px-5 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold"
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
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">{plan.bookTitle}</h2>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {plan.subject} • {plan.chapters.length} {isArabic ? 'باب' : 'topics'} •{' '}
                        {plan.dailyMinutes / 60} {isArabic ? 'ساعة/يوم' : 'h/day'}
                      </p>
                    </div>
                    <button
                      onClick={handleDeletePlan}
                      className="p-2 rounded-xl bg-red-50/60 text-red-700 border border-red-300/30 shrink-0"
                      aria-label={isArabic ? 'حذف الخطة' : 'Delete plan'}
                      title={isArabic ? 'حذف الخطة' : 'Delete plan'}
                    >
                      <Trash2 aria-hidden="true" className="w-4 h-4" />
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-500">{isArabic ? 'تقدم الخطة' : 'Plan progress'}</span>
                      <span className="font-bold text-brand-blue-dark">{overallPlanProgress}%</span>
                    </div>
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-brand-blue to-emerald-400 h-full transition-all duration-500"
                        style={{ width: `${overallPlanProgress}%` }}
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
                            <span className="text-[10px] text-slate-500 font-mono">{r.status}</span>
                          </div>
                          <h4 className="text-[11px] font-bold text-slate-900 leading-snug">{isArabic ? r.titleAr : r.title}</h4>
                          <div className="text-[10px] text-slate-500 font-mono">{r.startDate} → {r.targetDate}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Full schedule grouped by date */}
                <div className="panel rounded-3xl border border-slate-200 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">{isArabic ? 'جدول المذاكرة كامل' : 'Full schedule'}</h3>
                  <div className="space-y-2 max-h-[26rem] overflow-y-auto pr-1">
                    {plan.sessions.map(session => {
                      const st = kindStyles(session.kind);
                      return (
                        <div
                          key={session.id}
                          onClick={() => handleToggleSession(session)}
                          className={`p-2.5 rounded-xl border cursor-pointer flex items-center gap-2.5 ${
                            session.isCompleted ? 'bg-slate-50/40 border-emerald-300/25' : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                            session.isCompleted ? 'bg-emerald-500' : 'border-2 border-slate-300'
                          }`}>
                            {session.isCompleted && <CheckCircle aria-hidden="true" className="w-3 h-3 text-slate-900" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className={`text-[11px] font-semibold truncate ${session.isCompleted ? 'text-slate-500 line-through' : 'text-slate-700'}`}>
                              {isArabic ? session.titleAr : session.title}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mt-0.5">
                              <span className={`px-1 rounded ${st.bg} ${st.text}`}>{isArabic ? st.labelAr : st.labelEn}</span>
                              <span className="font-mono">{session.date}</span>
                              <span>• {session.durationMinutes}m</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ---------- CURRICULUM (منهج سنتي) ---------- */}
        {activeSubTab === 'curriculum' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Library aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
                {isArabic ? 'منهج سنتي' : 'My curriculum'}
              </h2>
              <button
                onClick={() => setShowBuilder(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold"
              >
                <RefreshCw aria-hidden="true" className="w-4 h-4" />
                {isArabic ? 'إعادة ضبط الجدول' : 'Rebuild schedule'}
              </button>
            </div>

            {!curriculum ? (
              <div className="panel rounded-3xl border border-slate-200 p-8 text-center space-y-3">
                <GraduationCap aria-hidden="true" className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-500">
                  {isArabic ? 'اختار سنتك الدراسية عشان نحمّل منهجك.' : 'Pick your academic year to load your curriculum.'}
                </p>
                <button
                  onClick={() => setShowBuilder(true)}
                  className="px-5 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold"
                >
                  {isArabic ? 'اختار سنتي' : 'Pick my year'}
                </button>
              </div>
            ) : (
              <>
                <div className="panel rounded-3xl border border-slate-200 p-4 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-slate-900">
                      {isArabic ? curriculum.labelAr : curriculum.labelEn}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30 font-bold">
                      {curriculum.subjects.length} {isArabic ? 'مواد' : 'subjects'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-50 text-slate-600 border border-slate-300 font-bold">
                      {curriculum.subjects.reduce((sum, sub) => sum + sub.chapters.length, 0)}{' '}
                      {isArabic ? 'باب' : 'topics'}
                    </span>
                    {student.academicPath?.languageTrack === 'languages' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-50 text-slate-600 border border-slate-300 font-bold">
                        {isArabic ? 'المواد العلمية بالإنجليزي' : 'Science subjects in English'}
                      </span>
                    )}
                  </div>
                  {(curriculum.sourceNoteAr || curriculum.sourceNoteEn) && (
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      {isArabic ? curriculum.sourceNoteAr : curriculum.sourceNoteEn}
                    </p>
                  )}
                  {student.studyProfile?.routineNotes && (
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {isArabic ? 'طريقة مذاكرتك: ' : 'Your routine: '}
                      {student.studyProfile.routineNotes}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {curriculum.subjects.map(subject => {
                    const chosen = !student.studyProfile?.subjectIds?.length
                      ? true
                      : student.studyProfile.subjectIds.includes(subject.id);
                    const subjectSessions = plan?.sessions.filter(
                      sess => sess.titleAr.startsWith(subject.nameAr) || sess.title.startsWith(subject.name)
                    ) || [];
                    const done = subjectSessions.filter(x => x.isCompleted).length;
                    return (
                      <div
                        key={subject.id}
                        className={`panel rounded-2xl border p-4 space-y-2.5 ${
                          chosen ? 'border-slate-200' : 'border-slate-200/50 opacity-60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xs font-bold text-slate-900">
                            {isArabic ? subject.nameAr : subject.name}
                          </h3>
                          <span className="text-[10px] text-slate-500 font-mono shrink-0">
                            {subject.chapters.length} {isArabic ? 'باب' : 'topics'}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {subject.chapters.map(chapter => {
                            const chapterSessions = subjectSessions.filter(
                              sess => sess.chapterTitleAr === chapter.titleAr
                            );
                            const chapterDone =
                              chapterSessions.length > 0 && chapterSessions.every(x => x.isCompleted);
                            return (
                              <span
                                key={chapter.id}
                                className={`px-2 py-0.5 rounded-md text-[10px] border ${
                                  chapterDone
                                    ? 'bg-emerald-50/60 text-emerald-700 border-emerald-300/30'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                              >
                                {isArabic ? chapter.titleAr : chapter.titleEn}
                              </span>
                            );
                          })}
                        </div>
                        {subjectSessions.length > 0 && (
                          <div className="text-[10px] text-slate-500 font-mono">
                            {done}/{subjectSessions.length} {isArabic ? 'جلسة مكتملة' : 'sessions done'}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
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
                          <div className="text-[10px] text-slate-500 font-mono">{r.startDate} → {r.targetDate}</div>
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
                onClick={onGoToActivation}
                className="w-full py-2.5 rounded-xl bg-slate-50 hover:bg-slate-200 text-brand-blue-dark border border-brand-blue/40 text-[11px] font-bold flex items-center justify-center gap-1.5"
              >
                <KeyRound aria-hidden="true" className="w-3.5 h-3.5" />
                {isArabic ? 'تفعيل كود تجديد' : 'Redeem renewal code'}
              </button>
              <button
                onClick={() => setShowPlans(true)}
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
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-slate-50/95 border-t border-slate-200 px-1.5 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-5 gap-0.5">
          {navItems.map(item => (
            <button
              key={item.key}
              onClick={() => setActiveSubTab(item.key)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-bold transition-colors ${
                activeSubTab === item.key ? 'bg-brand-blue/15 text-brand-blue-dark' : 'text-slate-500'
              }`}
            >
              {item.icon}
              <span>{isArabic ? item.labelAr : item.labelEn}</span>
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
        © 2026 Smart Study Planner • {isArabic ? 'جدولك مبني على منهج سنتك' : 'Your schedule is built on your year’s curriculum'}
      </footer>

    </div>
  );
};

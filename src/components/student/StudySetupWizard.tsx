import { clampDailyHours, formatHours } from '../../lib/studyHours';
import { clampSubjects, effectivePlan, isUnlimited, limitLabel, subjectLimit } from '../../lib/plans';
import { PlansModal } from '../plans/PlansModal';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { useModalEscape } from '../../lib/useModalEscape';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { track } from '../../lib/analytics';
import { GeneratedPlan, Student, StudyProfile } from '../../types';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import { totalLessons } from '../../data/curriculum';
import { buildPathCurriculum } from '../../data/pathCurriculum';
import {
  buildCurriculumPlan,
  checkCurriculumFeasibility,
  recommendDailyHours,
  clampDone,
  availableStudyHours
} from '../../lib/curriculumPlanner';
import {
  GraduationCap,
  Clock,
  CalendarDays,
  Repeat,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Coffee,
  BookOpen,
  ListChecks,
  NotebookPen,
  Flag,
  Lightbulb
} from 'lucide-react';

interface StudySetupWizardProps {
  student: Student;
  isArabic: boolean;
  /** حذف الخطة وإعادة الإعداد من الأول */
  onRestart?: () => void;
  onFinish: (profile: StudyProfile, plan: GeneratedPlan) => void;
  onGoToActivation?: (code?: string) => void;
}

const DAY_NAMES_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
/** اختصارات أيام الراحة: الأحد=ح الاثنين=ن الثلاثاء=ث الأربعاء=ر الخميس=خ الجمعة=ج السبت=س */
const DAY_LETTERS_AR = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
const DAY_NAMES_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;
};

const defaultExamDate = () => {
  const d = new Date();
  d.setDate(d.getDate() + 60);
  return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;
};

/**
 * إعداد الطالب لأول مرة
 * ============================================================
 * ١) يختار سنته الدراسية  →  المنهج بيتحمّل جاهز (مش بيرفع كتاب).
 * ٢) يوصف يومه: بيذاكر كام ساعة، أيام الراحة، الامتحان، وطريقته.
 * ٣) البرنامج يوزّع أبواب المنهج على الأيام ويطلع الجدول الكامل.
 *
 * First-run setup: pick the academic year (curriculum is pre-seeded), describe
 * the day, then the app distributes the curriculum chapters over the calendar.
 */
export const StudySetupWizard: React.FC<StudySetupWizardProps> = ({
  student,
  isArabic,
  onRestart,
  onFinish,
  onGoToActivation
}) => {
  const guessedStage =
    student.curriculumStageId ||
    ACADEMIC_STAGES.find(
      s => s.labelAr === student.academicYearAr || s.labelEn === student.academicYear
    )?.id ||
    '';

  const [step, setStep] = useState<1 | 2 | 3>(guessedStage ? 2 : 1);
  const [stageId, setStageId] = useState(guessedStage);
  const [dailyHours, setDailyHours] = useState(() => clampDailyHours(student.preferredDailyHours));
  const [daysOff, setDaysOff] = useState<number[]>([5]);
  const [examDate, setExamDate] = useState(defaultExamDate());
  const [revisionRounds, setRevisionRounds] = useState(1);
  const [subjectIds, setSubjectIds] = useState<string[]>([]);
  const [plansReason, setPlansReason] = useState<string | null>(null);
  const [doneLessons, setDoneLessons] = useState<Record<string, number>>({});
  const [routineNotes, setRoutineNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(true);
  // Escape يقفل بس لو فيه خروج أصلاً (إعادة ضبط)؛ أول إعداد لازم يكمل
  useModalEscape(!!onRestart && !plansReason, () => onRestart?.());

  const curriculum = useMemo(
    () => buildPathCurriculum({ stageId, path: student.academicPath }),
    [stageId, student.academicPath]
  );
  const planLimit = subjectLimit(student);
  const selectedSubjects = useMemo(
    () =>
      clampSubjects(
        subjectIds.length > 0 ? subjectIds : curriculum?.subjects.filter(s => !s.optionalByDefault).map(s => s.id) || [],
        planLimit
      ),
    [subjectIds, curriculum, planLimit]
  );
  const defaultCount = curriculum?.subjects.filter(s => !s.optionalByDefault).length || 0;

  const feasibility = useMemo(() => {
    if (!curriculum || !examDate) return null;
    return checkCurriculumFeasibility(curriculum, selectedSubjects, examDate, dailyHours, daysOff, undefined, doneLessons);
  }, [curriculum, selectedSubjects, examDate, dailyHours, daysOff, doneLessons]);

  // «الوقت مش كافي» — بيتبعت مرة واحدة لكل تشكيلة مواد، مش مع كل إعادة رسم
  const infeasibleSent = useRef('');
  useEffect(() => {
    if (!feasibility || !feasibility.isImpossible) return;
    const signature = `${selectedSubjects.length}-${dailyHours}-${examDate}`;
    if (infeasibleSent.current === signature) return;
    infeasibleSent.current = signature;
    void track('plan_infeasible', {
      subjects: selectedSubjects.length,
      hours: dailyHours,
      needed_hours: Math.round(Number((feasibility as { requiredHours?: number }).requiredHours ?? 0))
    });
  }, [feasibility, selectedSubjects.length, dailyHours, examDate]);

  const recommendation = useMemo(() => {
    if (!curriculum || !examDate) return null;
    return recommendDailyHours(curriculum, selectedSubjects, examDate, dailyHours, daysOff, undefined, doneLessons, revisionRounds);
  }, [curriculum, selectedSubjects, examDate, dailyHours, daysOff, doneLessons, revisionRounds]);

  const toggleDayOff = (day: number) =>
    setDaysOff(prev => (prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]));

  const toggleSubject = (id: string) => {
    if (selectedSubjects.includes(id)) {
      setSubjectIds(selectedSubjects.filter(s => s !== id));
      return;
    }
    if (selectedSubjects.length >= planLimit) {
      setPlansReason(
        isArabic
          ? `باقتك (${effectivePlan(student)}) بتسمح بـ ${planLimit} مواد كحد أقصى. شيل مادة أو اختار باقة أكبر.`
          : `Your plan (${effectivePlan(student)}) allows up to ${planLimit} subjects. Remove one or choose a bigger plan.`
      );
      return;
    }
    setSubjectIds([...selectedSubjects, id]);
  };

  const canBuild =
    !!curriculum &&
    !!examDate &&
    new Date(`${examDate}T00:00:00`).getTime() > Date.now() &&
    selectedSubjects.length > 0;

  const hasDone = Object.values(doneLessons).some(n => n > 0);

  const handleBuild = () => {
    if (!curriculum) {
      setError(isArabic ? 'اختار سنتك الدراسية الأول.' : 'Pick your academic year first.');
      return;
    }
    if (!examDate || new Date(`${examDate}T00:00:00`).getTime() <= Date.now()) {
      setError(isArabic ? 'اختار تاريخ امتحان في المستقبل.' : 'Pick a future exam date.');
      return;
    }
    if (selectedSubjects.length === 0) {
      setError(isArabic ? 'اختار مادة واحدة على الأقل.' : 'Pick at least one subject.');
      return;
    }
    if (selectedSubjects.length > planLimit) {
      setPlansReason(isArabic ? `باقتك بتسمح بـ ${planLimit} مواد كحد أقصى.` : `Your plan allows up to ${planLimit} subjects.`);
      return;
    }

    const plan = buildCurriculumPlan({
      curriculum,
      subjectIds: selectedSubjects,
      examDate,
      dailyHours,
      daysOff,
      revisionRounds,
      startDate: todayIso(),
      doneLessons: hasDone ? doneLessons : undefined
    });

    const profile: StudyProfile = {
      stageId: curriculum.stageId,
      academicYear: curriculum.labelEn,
      academicYearAr: curriculum.labelAr,
      dailyHours,
      daysOff,
      revisionRounds,
      examDate,
      subjectIds: selectedSubjects,
      routineNotes: routineNotes.trim(),
      updatedAt: new Date().toISOString()
    };

    onFinish(profile, plan);
  };

  const steps = [
    { n: 1, ar: 'سنتك', en: 'Your year', icon: GraduationCap },
    { n: 2, ar: 'يومك', en: 'Your day', icon: Clock },
    { n: 3, ar: 'التأكيد', en: 'Confirm', icon: CheckCircle2 }
  ];

  return (
    <div className="fixed inset-0 z-[60] bg-surface backdrop-blur-sm overflow-y-auto">
      <div className="min-h-full flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="setup-wizard-title"
          className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl bg-slate-50 border border-slate-200 shadow-md max-h-[96vh] overflow-y-auto"
        >

          {/* Header */}
          <div className="sticky top-0 z-10 bg-slate-50/95 border-b border-slate-200 px-4 sm:px-6 py-3.5 space-y-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30 shrink-0">
                <CheckCircle2 aria-hidden="true" className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 id="setup-wizard-title" className="font-bold text-slate-900 text-sm sm:text-base break-words">
                  {isArabic ? 'خلّينا نظبط برنامجك' : "Let's set up your schedule"}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {isArabic
                    ? 'سنتك + وقتك في اليوم = جدول كامل موزّع على المنهج'
                    : 'Your year + your daily time = a full curriculum-based schedule'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {steps.map(s => {
                const Icon = s.icon;
                const active = step === s.n;
                const done = step > s.n;
                return (
                  <div
                    key={s.n}
                    aria-current={active ? 'step' : undefined}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-[10px] font-bold border ${
                      active
                        ? 'bg-brand-blue/15 text-brand-blue-dark border-brand-blue/40'
                        : done
                        ? 'bg-emerald-50/50 text-emerald-700 border-emerald-300/30'
                        : 'bg-surface text-slate-500 border-slate-200'
                    }`}
                  >
                    {done ? <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" /> : <Icon aria-hidden="true" className="w-3.5 h-3.5" />}
                    {isArabic ? s.ar : s.en}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-4">

            {/* ---------- STEP 1: year ---------- */}
            {step === 1 && (
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <GraduationCap aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                    {isArabic ? 'إنت في سنة كام؟' : 'Which year are you in?'}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    {isArabic
                      ? 'المنهج محفوظ عندنا لكل سنة، وبمجرد ما تختار، البرنامج يوزّع أبواب المنهج على أيامك. البكالوريا نظام جوه تانية وتالتة ثانوي، فاختار سنتك وبعدها النظام في نفس الخطوة.'
                      : 'The curriculum for every year is already stored. Pick yours and we distribute its chapters across your days. Baccalaureate is a system inside second and third secondary, so pick your year and then the system in the same step.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ACADEMIC_STAGES.map(stage => {
                    const stageCurriculum = buildPathCurriculum({ stageId: stage.id, path: student.academicPath });
                    const selected = stageId === stage.id;
                    return (
                      <button
                        key={stage.id}
                        aria-pressed={selected}
                        onClick={() => setStageId(stage.id)}
                        className={`p-3 rounded-2xl border text-start transition-colors ${
                          selected
                            ? 'bg-brand-blue/15 border-brand-blue/50'
                            : 'bg-surface border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-bold ${selected ? 'text-slate-900' : 'text-slate-700'}`}>
                            {isArabic ? stage.labelAr : stage.labelEn}
                          </span>
                          {selected && <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-brand-blue-dark shrink-0" />}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1">
                          {stageCurriculum
                            ? `${stageCurriculum.subjects.length} ${isArabic ? 'مواد' : 'subjects'} • ${totalLessons(stageCurriculum)} ${
                                isArabic ? 'باب/درس' : 'topics'
                              }`
                            : isArabic
                            ? 'المنهج لسه بيتجهّز'
                            : 'Curriculum coming soon'}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {onRestart ? (
                    <button onClick={onRestart} className="min-h-[44px] px-2 text-[11px] text-slate-500 hover:text-slate-900 font-bold">
                      {isArabic ? 'إلغاء' : 'Cancel'}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    onClick={() => setStep(2)}
                    disabled={!curriculum}
                    className="inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blue-dark disabled:opacity-40 text-white text-xs font-bold"
                  >
                    {isArabic ? 'التالي' : 'Next'}
                    {isArabic ? <ChevronLeft aria-hidden="true" className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* ---------- STEP 2: the day ---------- */}
            {step === 2 && curriculum && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Clock aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                    {isArabic ? 'يومك بيشبه إيه؟' : 'What does your day look like?'}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    {isArabic
                      ? 'قولنا بتذاكر قد إيه في اليوم وإمتى بترتاح، والبرنامج يبني الجدول على كده.'
                      : 'Tell us how long you study each day and when you rest, the schedule is built around it.'}
                  </p>
                </div>

                {/* daily hours */}
                <div className="p-3.5 rounded-2xl bg-surface border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="setup-daily-hours" className="text-[11px] font-bold text-slate-700">
                      {isArabic ? 'ساعات المذاكرة في اليوم' : 'Study hours per day'}
                    </label>
                    <span className="text-xs font-black text-brand-blue-dark font-mono">
                      {dailyHours} {isArabic ? 'ساعة' : 'h'}
                    </span>
                  </div>
                  <input
                    id="setup-daily-hours"
                    type="range"
                    min={0.5}
                    max={10}
                    step={0.5}
                    value={dailyHours}
                    onChange={e => setDailyHours(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                    <span>0.5h</span>
                    <span>10h</span>
                  </div>
                </div>

                {/* days off */}
                <div className="p-3.5 rounded-2xl bg-surface border border-slate-200 space-y-2">
                  <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                    <Coffee aria-hidden="true" className="w-3.5 h-3.5 text-amber-700" />
                    {isArabic ? 'أيام الراحة' : 'Days off'}
                  </span>
                  <div className="grid grid-cols-4 min-[480px]:grid-cols-7 gap-1" role="group" aria-label={isArabic ? 'أيام الراحة' : 'Days off'}>
                    {DAY_NAMES_AR.map((_, day) => {
                      const off = daysOff.includes(day);
                      return (
                        <button
                          key={day}
                          onClick={() => toggleDayOff(day)}
                          aria-pressed={off}
                          aria-label={isArabic ? DAY_NAMES_AR[day] : DAY_NAMES_EN[day]}
                          title={isArabic ? DAY_NAMES_AR[day] : DAY_NAMES_EN[day]}
                          className={`min-h-[44px] py-2 rounded-lg text-sm font-bold border transition-colors ${
                            off
                              ? 'bg-amber-500/20 text-amber-700 border-amber-300/40'
                              : 'bg-slate-50 text-slate-500 border-slate-200'
                          }`}
                        >
                          {isArabic ? DAY_LETTERS_AR[day] : DAY_NAMES_EN[day]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* exam date + rounds */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-3.5 rounded-2xl bg-surface border border-slate-200 space-y-2">
                    <label htmlFor="setup-exam-date" className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                      <CalendarDays aria-hidden="true" className="w-3.5 h-3.5 text-blue-700" />
                      {isArabic ? 'يوم الامتحان' : 'Exam date'}
                    </label>
                    <input
                      id="setup-exam-date"
                      type="date"
                      value={examDate}
                      min={todayIso()}
                      onChange={e => setExamDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs"
                    />
                  </div>
                  <div className="p-3.5 rounded-2xl bg-surface border border-slate-200 space-y-2">
                    <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                      <Repeat aria-hidden="true" className="w-3.5 h-3.5 text-emerald-700" />
                      {isArabic ? 'جولات المراجعة' : 'Revision rounds'}
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {[0, 1, 2, 3].map(n => (
                        <button
                          key={n}
                          aria-pressed={revisionRounds === n}
                          onClick={() => setRevisionRounds(n)}
                          className={`min-h-[44px] py-2 rounded-lg text-[11px] font-bold border ${
                            revisionRounds === n
                              ? 'bg-emerald-500/20 text-emerald-700 border-emerald-300/40'
                              : 'bg-slate-50 text-slate-500 border-slate-200'
                          }`}
                        >
                          {n === 0 ? (isArabic ? 'بدون' : 'None') : n}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* subjects */}
                <div className="p-3.5 rounded-2xl bg-surface border border-slate-200 space-y-2">
                  <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                    <BookOpen aria-hidden="true" className="w-3.5 h-3.5 text-brand-blue-dark" />
                    {isArabic ? 'المواد اللي هتذاكرها' : 'Subjects to study'}
                    <span className="mx-1 font-mono text-slate-500">{selectedSubjects.length}/{isUnlimited(planLimit) ? '∞' : planLimit}</span>
                  </span>
                  <p className="text-[10px] text-slate-500 leading-relaxed">
                    {isArabic
                      ? isUnlimited(planLimit)
                        ? `باقتك ${effectivePlan(student)}: ${limitLabel(planLimit, true)} من غير حد.`
                        : `باقتك ${effectivePlan(student)}: لحد ${planLimit} مواد. تقدر تختار أقل.`
                      : isUnlimited(planLimit)
                      ? `Your ${effectivePlan(student)} plan: no subject limit.`
                      : `Your ${effectivePlan(student)} plan: up to ${planLimit} subjects. You can pick fewer.`}
                    {!isUnlimited(planLimit) && defaultCount > planLimit && (
                      <button type="button" onClick={() => setPlansReason(isArabic ? 'منهج سنتك فيه مواد أكتر من حد باقتك.' : 'Your year has more subjects than your plan allows.')} className="mx-1 inline-flex min-h-[44px] items-center px-1 underline text-brand-blue-dark font-bold">
                        {isArabic ? 'شوف الباقات' : 'See plans'}
                      </button>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {curriculum.subjects.map(subject => {
                      const selected = selectedSubjects.includes(subject.id);
                      return (
                        <button
                          key={subject.id}
                          aria-pressed={selected}
                          onClick={() => toggleSubject(subject.id)}
                          className={`min-h-[44px] px-3 py-1.5 rounded-lg text-[10px] font-bold border break-words ${
                            selected
                              ? 'bg-brand-blue/20 text-brand-blue-dark border-brand-blue/40'
                              : 'bg-slate-50 text-slate-500 border-slate-200'
                          }`}
                        >
                          {isArabic ? subject.nameAr : subject.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* where to start */}
                {selectedSubjects.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-surface border border-slate-200 space-y-2.5">
                    <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                      <Flag aria-hidden="true" className="w-3.5 h-3.5 text-brand-blue-dark" />
                      {isArabic ? 'هتبدأ كل مادة من فين؟' : 'Where do you start each subject?'}
                    </span>
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      {isArabic
                        ? 'لو ذاكرت جزء قبل كده، اختار أول درس لسه ما ذاكرتوش. الخطة هتبدأ منه، والمراجعة هتفضل شاملة المنهج كله.'
                        : 'If you already studied part of it, pick the first lesson you have not studied. The plan starts there; revision still covers everything.'}
                    </p>
                    {curriculum.subjects.filter(s => selectedSubjects.includes(s.id)).map(subject => {
                      const flat = subject.chapters.flatMap((c, ci) =>
                        Array.from({ length: c.lessons }, (_, n) => {
                          const real = c.lessonList?.[n];
                          const chapter = isArabic ? c.titleAr : c.titleEn;
                          const label = real
                            ? `${real.title}${real.page ? ` (${isArabic ? 'ص' : 'p.'} ${real.page})` : ''}`
                            : `${chapter}، ${isArabic ? 'درس' : 'lesson'} ${n + 1}`;
                          return { key: `${ci}-${n}`, label };
                        })
                      );
                      const done = clampDone(subject, doneLessons[subject.id]);
                      return (
                        <div key={subject.id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold text-slate-600">
                              {isArabic ? subject.nameAr : subject.name}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {isArabic ? `ذاكرت ${done} من ${flat.length}` : `${done} of ${flat.length} done`}
                            </span>
                          </div>
                          <select
                            value={done}
                            onChange={e => setDoneLessons(prev => ({ ...prev, [subject.id]: Number(e.target.value) }))}
                            aria-label={isArabic ? `ابدأ ${subject.nameAr} من` : `Start ${subject.name} from`}
                            className="w-full px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-[11px]"
                          >
                            <option value={0}>{isArabic ? 'من الأول' : 'From the beginning'}</option>
                            {flat.slice(1).map((l, i) => (
                              <option key={l.key} value={i + 1}>
                                {isArabic ? 'ابدأ من: ' : 'Start from: '}{l.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* routine notes */}
                <div className="p-3.5 rounded-2xl bg-surface border border-slate-200 space-y-2">
                  <label htmlFor="setup-routine" className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                    <NotebookPen aria-hidden="true" className="w-3.5 h-3.5 text-slate-500" />
                    {isArabic ? 'احكي لنا عن يومك (اختياري)' : 'Describe your day (optional)'}
                  </label>
                  <textarea
                    id="setup-routine"
                    value={routineNotes}
                    onChange={e => setRoutineNotes(e.target.value)}
                    rows={3}
                    placeholder={
                      isArabic
                        ? 'مثال: بذاكر بعد المدرسة من ٦ لـ ٩، وباخد بريك كل ساعة، وبحب أبدأ بالرياضيات.'
                        : 'e.g. I study after school 6–9pm, take a break every hour, and prefer starting with math.'
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-[11px] leading-relaxed resize-none"
                  />
                </div>

                {recommendation && recommendation.verdict !== 'no-days' && (
                  <div
                    className={`p-3 rounded-2xl border text-[11px] leading-relaxed flex items-start gap-2 ${
                      recommendation.verdict === 'ok' || recommendation.verdict === 'plenty'
                        ? 'bg-emerald-50/30 border-emerald-300/30 text-emerald-800'
                        : 'bg-amber-50/30 border-amber-300/30 text-amber-800'
                    }`}
                  >
                    <Lightbulb aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <div className="font-bold">{isArabic ? 'توصيتنا لساعات المذاكرة' : 'Our study-hours tip'}</div>
                      <div>{isArabic ? recommendation.messageAr : recommendation.messageEn}</div>
                      {recommendation.verdict !== 'ok' && recommendation.realistic && recommendation.recommendedHours !== dailyHours && (
                        <button
                          type="button"
                          onClick={() => setDailyHours(clampDailyHours(recommendation.recommendedHours))}
                          className="min-h-[44px] px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-slate-900 text-[10px] font-bold"
                        >
                          {isArabic
                            ? `خلّيها ${formatHours(recommendation.recommendedHours, true)} في اليوم`
                            : `Set to ${formatHours(recommendation.recommendedHours, false)} a day`}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {feasibility && (
                  <div
                    className={`p-3 rounded-2xl border text-[11px] leading-relaxed flex items-start gap-2 ${
                      feasibility.isImpossible
                        ? 'bg-red-50/40 border-red-300/40 text-red-800'
                        : feasibility.isTight
                        ? 'bg-amber-50/40 border-amber-300/40 text-amber-800'
                        : 'bg-emerald-50/40 border-emerald-300/40 text-emerald-800'
                    }`}
                  >
                    <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        {isArabic ? feasibility.messageAr : feasibility.messageEn}
                      </div>
                      <div className="text-[10px] opacity-80 mt-1 font-mono">
                        {feasibility.days} {isArabic ? 'يوم' : 'days'} •{' '}
                        {availableStudyHours(examDate, dailyHours, daysOff)}{' '}
                        {isArabic ? 'ساعة متاحة' : 'hours available'}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    onClick={() => setStep(1)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
                  >
                    {isArabic ? <ChevronRight aria-hidden="true" className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                    {isArabic ? 'السنة' : 'Year'}
                  </button>
                  <button
                    onClick={() => setStep(3)}
                    disabled={!canBuild}
                    className="inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blue-dark disabled:opacity-40 text-white text-xs font-bold"
                  >
                    {isArabic ? 'التالي' : 'Next'}
                    {isArabic ? <ChevronLeft aria-hidden="true" className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* ---------- STEP 3: confirm ---------- */}
            {step === 3 && curriculum && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <ListChecks aria-hidden="true" className="w-4 h-4 text-emerald-700" />
                    {isArabic ? 'مراجعة سريعة قبل بناء الجدول' : 'Quick check before we build it'}
                  </h3>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { labelAr: 'السنة', labelEn: 'Year', value: isArabic ? curriculum.labelAr : curriculum.labelEn },
                    { labelAr: 'ساعات/يوم', labelEn: 'Hours/day', value: `${dailyHours}` },
                    {
                      labelAr: 'المواد',
                      labelEn: 'Subjects',
                      value: `${selectedSubjects.length}/${curriculum.subjects.length}`
                    },
                    { labelAr: 'المراجعات', labelEn: 'Revisions', value: `${revisionRounds}` }
                  ].map(item => (
                    <div key={item.labelEn} className="p-3 rounded-xl bg-surface border border-slate-200">
                      <div className="text-[10px] text-slate-500">{isArabic ? item.labelAr : item.labelEn}</div>
                      <div className="text-xs font-bold text-slate-900 mt-0.5 break-words">{item.value}</div>
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded-2xl bg-surface border border-slate-200 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700">
                    {isArabic ? 'المنهج اللي هيتوزّع' : 'The curriculum being distributed'}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {curriculum.subjects
                      .filter(s => selectedSubjects.includes(s.id))
                      .map(subject => (
                        <span
                          key={subject.id}
                          className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[10px] text-slate-600"
                        >
                          {isArabic ? subject.nameAr : subject.name} ·{' '}
                          {subject.chapters.reduce((sum, c) => sum + c.lessons, 0)}
                        </span>
                      ))}
                  </div>
                  <p className="text-[10px] text-slate-500 leading-relaxed pt-1">
                    {isArabic
                      ? 'التوزيع بيتم على أبواب/دروس المنهج، مش على عدد صفحات.'
                      : 'Distribution is over curriculum chapters/lessons, never page counts.'}
                  </p>
                </div>

                {error && (
                  <div role="alert" className="p-3 rounded-xl bg-red-50/50 border border-red-300/40 text-red-800 text-[11px] font-bold">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => setStep(2)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
                  >
                    {isArabic ? <ChevronRight aria-hidden="true" className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                    {isArabic ? 'رجوع' : 'Back'}
                  </button>
                  <button
                    onClick={handleBuild}
                    className="inline-flex min-h-[44px] items-center gap-1.5 px-5 py-3 rounded-xl bg-brand-blue text-white text-xs font-black "
                  >
                    <CalendarDays aria-hidden="true" className="w-4 h-4" />
                    {isArabic ? 'ابنِ جدولي كامل' : 'Build my full schedule'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {plansReason && (
        <PlansModal
          isArabic={isArabic}
          student={student}
          reason={plansReason}
          onClose={() => setPlansReason(null)}
          onGoToActivation={onGoToActivation}
        />
      )}
    </div>
  );
};

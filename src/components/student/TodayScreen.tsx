import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DailyTask, GeneratedPlan, SessionDoneSource, Student, StudySession } from '../../types';
import { FocusCard } from './FocusCard';
import { WeekRhythm } from './WeekRhythm';
import { AlertTriangle, ArrowLeft, CheckCircle, Clock, GraduationCap, Play, SlidersHorizontal } from 'lucide-react';
import type { TodayNote } from '../../lib/todayNote';
import { ReminderPrompt } from './ReminderPrompt';
import { LessonWeaknessCard } from '../LessonWeaknessCard';
import { END_OF_SESSION_QUIZ_QUESTIONS, weaknessAudience } from '../../lib/lessonWeakness';
import { computeEarlyWarning, earlyWarningAudience } from '../../lib/earlyWarning';
import { EarlyWarningCard } from '../EarlyWarningCard';
import { SessionSourceRow } from './SessionSourceRow';
import { SessionNoteRow } from './LessonNotes';
import type { LessonNote } from '../../types';
import { buildRescuePlan } from '../../lib/rescuePlan';
import { buildDiagnosticPlan } from '../../lib/diagnosticPlan';
import { buildExamCountdown, cairoTodayIso, isIsoDate } from '../../lib/examCountdown';
import { ExamCountdownCard } from './ExamCountdownCard';
import { buildFinalRevision } from '../../lib/finalRevision';
import { DailyQuestCard } from './DailyQuestCard';
import { OnboardingChecklistCard } from './OnboardingChecklistCard';
import type { OnboardingAction } from '../../lib/onboardingChecklist';
import type { WeeklyReviewActionTarget } from '../../lib/weeklyReview';
import { WeeklyChallengeCard } from './WeeklyChallengeCard';
import { WeeklyHub } from './WeeklyHub';
import {
  resolveTodayHubTab,
  todayHubBadges,
  todayHubTabs,
  type TodayHubTab
} from '../../lib/todayHub';
import { LazyCardBoundary, LazyCardFallback } from '../LazyCardFallback';
// كروت تقيلة أو نادرة الظهور: بتتحمّل في chunks لوحدها بعد ما شاشة
// النهاردة ترسم، مش جوّه chunk لوحة الطالب. كارت التركيز ومهمة اليوم
// والعد التنازلي فضلوا ثابتين لأنهم أول الشاشة وهدف الرابط العميق.
const RescuePlanCard = React.lazy(() =>
  import('./RescuePlanCard').then(m => ({ default: m.RescuePlanCard }))
);
const DiagnosticPlanCard = React.lazy(() =>
  import('./DiagnosticPlanCard').then(m => ({ default: m.DiagnosticPlanCard }))
);
const FinalRevisionCard = React.lazy(() =>
  import('./FinalRevisionCard').then(m => ({ default: m.FinalRevisionCard }))
);
const PlacementDiagnosticCard = React.lazy(() =>
  import('./PlacementDiagnosticCard').then(m => ({ default: m.PlacementDiagnosticCard }))
);
const GuardianDigestCard = React.lazy(() =>
  import('../GuardianDigestCard').then(m => ({ default: m.GuardianDigestCard }))
);
const ProgressCardPanel = React.lazy(() =>
  import('../ProgressCardPanel').then(m => ({ default: m.ProgressCardPanel }))
);
// رفيق المذاكرة كسول زي باقي كروت المحاسبة: بيظهر دايمًا فبديله
// بيحجز مكانه، وحالته المحلية على الجهاز بس من غير باك إند
const StudyBuddyCard = React.lazy(() =>
  import('./StudyBuddyCard').then(m => ({ default: m.StudyBuddyCard }))
);
// مراجعة الأسبوع كسولة زي باقي كروت المحاسبة: بتتفتح لوحدها الجمعة
// والسبت بس، فبديلها بيحجز مكان العنوان في نص الأسبوع
const WeeklyReviewCard = React.lazy(() =>
  import('./WeeklyReviewCard').then(m => ({ default: m.WeeklyReviewCard }))
);
import type { HiddenByLesson } from '../../lib/questionIndex';
import { placementPromptState, type PlacementMode, type SimulationLessonResult } from '../../lib/placementDiagnostic';

/**
 * تشيك-إن الرفيق النهاردة متعلّم على الجهاز؟ قراءة خفيفة من نفس مفتاح
 * `studyBuddyStorageKey` في lib/studyBuddy.ts من غير استيراد المكتبة
 * الكسولة في شاشة النهاردة. أي شكل بايظ يعني مش متعلّم، فالشارة تفضل
 * ظاهرة بدل ما تختفي على بيانات مش موثوقة.
 */
const readBuddyCheckInDone = (studentId: string | undefined, today: string): boolean => {
  const id = typeof studentId === 'string' ? studentId.trim() : '';
  if (!id || !today) return false;
  try {
    const raw = window.localStorage.getItem(`ssp_study_buddy_v1:${encodeURIComponent(id)}`);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const days = (parsed as { buddyCheckIns?: unknown }).buddyCheckIns;
    return Array.isArray(days) && days.includes(today);
  } catch {
    return false;
  }
};

/** حدث الكارت لما تعليم التشيك-إن يتغيّر (STUDY_BUDDY_CHECKIN_EVENT) */
const BUDDY_CHECKIN_EVENT = 'ssp:study-buddy-checkin';

interface TodayScreenProps {
  /** الفتح جاي من اختصار «تركيز»: كارت التركيز يظهر متعلّم ويتوصّل له */
  highlightFocus?: boolean;
  student: Student;
  plan: GeneratedPlan | null;
  today: string;
  isArabic: boolean;
  overallPlanProgress: number;
  completedSessions: number;
  todaySessions: StudySession[];
  legacyTasks: DailyTask[];
  note: TodayNote | null;
  overdueCount: number;
  onRebuild: () => void;
  onToggleSession: (session: StudySession) => void;
  /** الطالب قال «فهمت» (كارت التركيز أو زرار الجلسة المخلّصة): نفتح اختبار سريع لدرسها */
  onSessionFinished?: (session: StudySession) => void;
  onToggleLegacyTask: (taskId: string) => void;
  onReschedule: () => void;
  onViewPlan: () => void;
  onSaveStudent?: (updated: Student) => void;
  /** ربط/تغيير/شيل رابط مصدر الدرس على الجلسة (null = شيل) */
  onSaveSessionSource?: (session: StudySession, url: string | null) => void;
  /** حفظ قائمة ملاحظات الطالب على الدروس بعد كتابة أو تعديل أو مسح */
  onSaveLessonNotes?: (notes: LessonNote[]) => void;
  /** تسجيل مكان الإنجاز؛ لو الجلسة لسه ما خلصتش بتتعلّم خلصت بالمكان ده */
  onMarkDoneAt?: (session: StudySession, source: SessionDoneSource) => void;
  /** تطبيق خطة إنقاذ ٧ أيام بعد ما الطالب شاف المعاينة وأكّد */
  onApplyRescue?: (plan: GeneratedPlan) => void;
  /** فيه خطة قبل الإنقاذ محفوظة للتراجع؟ */
  canUndoRescue?: boolean;
  onUndoRescue?: () => void;
  /** تطبيق اقتراح مراجعة الأسبوع بعد ما الطالب شاف المعاينة وأكّد */
  onApplyDiagnostic?: (plan: GeneratedPlan) => void;
  canUndoDiagnostic?: boolean;
  onUndoDiagnostic?: () => void;
  /** تطبيق ترتيب المراجعة الأخيرة بعد ما الطالب شاف المعاينة وأكّد */
  onApplyFinalRevision?: (plan: GeneratedPlan) => void;
  canUndoFinalRevision?: boolean;
  onUndoFinalRevision?: () => void;
  /** الأسئلة المشالة من الإدارة، لعد أسئلة اختبار تحديد المستوى الظاهرة */
  hiddenByLesson?: HiddenByLesson;
  /** اختبار تحديد المستوى بدأ والأسئلة ظهرت: بتتحسب على الباقة مرة واحدة */
  onPlacementBegin?: (servedCount: number, mode: PlacementMode) => void;
  /** نتيجة اختبار تحديد المستوى لكل درس، بتتسجل في تحديث واحد */
  onPlacementRecord?: (perLesson: SimulationLessonResult[]) => void;
  /** الطالب أجّل اختبار تحديد المستوى */
  onPlacementSkip?: () => void;
  onSeePlans?: () => void;
  /** قائمة إكمال البداية: فتح تاب الأسئلة أو الإعدادات الموجودين أصلاً */
  onOpenQuestions?: () => void;
  onOpenSettings?: () => void;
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
  highlightFocus = false,
  student,
  plan,
  today,
  isArabic,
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
  onSaveStudent,
  onSaveSessionSource,
  onSaveLessonNotes,
  onMarkDoneAt,
  onApplyRescue,
  canUndoRescue = false,
  onUndoRescue,
  onApplyDiagnostic,
  canUndoDiagnostic = false,
  onUndoDiagnostic,
  onApplyFinalRevision,
  canUndoFinalRevision = false,
  onUndoFinalRevision,
  hiddenByLesson,
  onPlacementBegin,
  onPlacementRecord,
  onPlacementSkip,
  onSeePlans,
  onOpenQuestions,
  onOpenSettings
}) => {
  // قائمة أيام راحة واحدة ثابتة لكل الكروت: مصفوفة جديدة كل render
  // كانت بتكسر memo الكروت الكسولة وبتعيد حسابها على الفاضي
  const daysOff = useMemo(
    () => student.studyProfile?.daysOff ?? student.reminder?.restDays ?? [],
    [student.studyProfile?.daysOff, student.reminder?.restDays]
  );
  const cairoToday = cairoTodayIso();
  // إنذار مبكر للطالب نفسه بس لما متابعة ولي الأمر مش مشمولة في باقته.
  // لو مشمولة، الكارت بيظهر لولي الأمر في لوحته ومش هنا. المعاينات
  // التقيلة memoized: إعادة رسم اللوحة (قائمة/رسالة) ما تعيدش حسابها
  const earlyWarning = useMemo(() => computeEarlyWarning({
    sessions: plan?.sessions,
    today,
    daysOff,
    planStartDate: plan?.startDate,
    activityDates: (student.quizResults || []).map(q => q.at)
  }), [plan?.sessions, plan?.startDate, today, daysOff, student.quizResults]);
  const showStudentWarning =
    earlyWarningAudience(student) === 'student' && earlyWarning.status !== 'ok';

  // خطة إنقاذ ٧ أيام: معاينة بس هنا، والتطبيق لما الطالب يأكّد من الكارت.
  // تفاصيل الضعف/التوقف بتظهر للطالب بس لو ولي الأمر مش مشمول في باقته.
  const rescuePreview = useMemo(() => buildRescuePlan({
    plan,
    today,
    daysOff,
    quizResults: student.quizResults,
    warning: earlyWarning
  }), [plan, today, daysOff, student.quizResults, earlyWarning]);

  // تشخيص المواد واقتراح مراجعة الأسبوع: تفاصيل الضعف للطالب بس
  // لما ولي الأمر مش مشمول في باقته، وإلا الاقتراح بكلام عام.
  const diagnostic = useMemo(() => buildDiagnosticPlan({
    plan,
    today,
    daysOff,
    quizResults: student.quizResults
  }), [plan, today, daysOff, student.quizResults]);

  // العد التنازلي ومرحلة المراجعة الأخيرة: «النهارده» بتوقيت القاهرة
  // مش توقيت الجهاز، وتاريخ الامتحان من الخطة الأول وبعدها ملف الطالب.
  // أرقام خطة بس (جلسات ودقايق)، فمفيش قاعدة ولي أمر هنا.
  const examDate =
    [plan?.examDate, student.studyProfile?.examDate, student.revisionPlanner?.targetExamDate]
      .find(isIsoDate) ?? plan?.examDate ?? '';
  const examCountdown = useMemo(() => buildExamCountdown({
    today: cairoToday,
    examDate,
    sessions: plan?.sessions,
    daysOff,
    dailyMinutes: plan?.dailyMinutes,
    unscheduledLessons: plan?.unscheduledLessons
  }), [cairoToday, examDate, plan?.sessions, plan?.dailyMinutes, plan?.unscheduledLessons, daysOff]);

  // المراجعة الأخيرة لباقي الأيام: معاينة بس هنا، والتطبيق لما الطالب
  // يأكّد من الكارت. تفاصيل الضعف للطالب بس لما ولي الأمر مش مشمول
  // في باقته، وإلا الاقتراح بكلام عام.
  const finalRevision = useMemo(() => buildFinalRevision({
    plan,
    today: cairoToday,
    examDate,
    daysOff,
    quizResults: student.quizResults,
    mistakeNotebook: student.mistakeNotebook
  }), [plan, cairoToday, examDate, daysOff, student.quizResults, student.mistakeNotebook]);

  // الكارت الكسول ما بيترسمش (وما بيتنزّلش) إلا لو هيظهر فعلا:
  // نفس شروط اختفاء كل كارت من جوّه، من بيانات موجودة هنا أصلا.
  const showPlacement = useMemo(
    () =>
      placementPromptState({
        quizResults: student.quizResults,
        placement: student.placementDiagnostic,
        todayIso: cairoToday
      }) !== 'hidden',
    [student.quizResults, student.placementDiagnostic, cairoToday]
  );
  // كارت تحديد المستوى بيكمّل معروض بعد تسجيل النتيجة (وقتها شرط
  // الظهور بيقفل)، فأول ما يظهر في الزيارة دي بيفضل مركّب وكارته
  // نفسه بيخفيه وهو خامل بعد التأجيل.
  const [placementMounted, setPlacementMounted] = useState(showPlacement);
  if (showPlacement && !placementMounted) setPlacementMounted(true);
  const showRescue = rescuePreview.needed || canUndoRescue;
  const showFinalRevision =
    finalRevision.mode !== 'too-early' && finalRevision.mode !== 'done';
  const showDiagnostic =
    canUndoDiagnostic ||
    (diagnostic.subjects.length > 0 &&
      (weaknessAudience(student) === 'student' || diagnostic.proposal.length > 0));

  // مركز «أسبوعي»: كروت الأسبوع الخمسة في تابات، واللي بيتركب هو
  // كارت التاب المختار بس فملفات الكروت الكسولة ما بتتنزّلش على
  // الفاضي. الملخص تاب بس لما يكون من حق الطالب نفسه (قاعدة ولي
  // الأمر زي ما هي)، والإنذار المبكر ومهمة اليوم بره المركز.
  // اختيار الطالب بيكسب، ومن غيره الافتراضي حسب اليوم (todayHub.ts)
  const digestAvailable = Boolean(plan) && weaknessAudience(student) === 'student';
  // شارة الرفيق بتتشال أول ما تشيك-إن النهاردة يتعلم جوّه الكارت:
  // البداية من التخزين المحلي، وبعدها حدث الكارت نفسه (بيوصل حتى لو
  // التخزين مش متاح) وحدث storage لو اتغيّر من تاب تاني
  const [buddyCheckInDone, setBuddyCheckInDone] = useState(() =>
    readBuddyCheckInDone(student.id, today)
  );
  useEffect(() => {
    setBuddyCheckInDone(readBuddyCheckInDone(student.id, today));
    const onCheckIn = (event: Event) => {
      const detail = (event as CustomEvent<{ studentId?: string; today?: string; checked?: boolean }>).detail;
      if (detail?.studentId === student.id && detail?.today === today) {
        setBuddyCheckInDone(Boolean(detail.checked));
      }
    };
    const onStorage = () => setBuddyCheckInDone(readBuddyCheckInDone(student.id, today));
    window.addEventListener(BUDDY_CHECKIN_EVENT, onCheckIn);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(BUDDY_CHECKIN_EVENT, onCheckIn);
      window.removeEventListener('storage', onStorage);
    };
  }, [student.id, today]);
  const hubContext = {
    today,
    hasPlan: Boolean(plan),
    digestAvailable,
    buddyCheckInReady: todaySessions.some(s => s.isCompleted),
    buddyCheckInDone
  };
  const hubTabs = todayHubTabs(hubContext);
  const hubBadges = todayHubBadges(hubContext);
  const [hubChoice, setHubChoice] = useState<TodayHubTab | null>(null);
  const activeHubTab = resolveTodayHubTab(hubChoice, hubContext);

  const focusCardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!highlightFocus) return;
    const el = focusCardRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
  }, [highlightFocus]);

  const openToday = todaySessions.filter(s => !s.isCompleted);
  // المفتوح الأول: جلسة لسه ما خلصتش ما تتخفيش ورا أربع جلسات خلصوا
  const shownTasks = [...openToday, ...todaySessions.filter(s => s.isCompleted)].slice(0, 4);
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
            className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-current/20 bg-surface/70 px-3 py-2 text-[11px] font-bold"
          >
            <SlidersHorizontal aria-hidden="true" className="w-3.5 h-3.5" />
            {isArabic ? 'عدّل الساعات أو المواد' : 'Change hours or subjects'}
          </button>
        </div>
      </div>
    )
  ) : null;

  // رفيق المذاكرة: تشيك-إن يومي بيبعته الطالب بنفسه لصديق، وسلسلة
  // محلية من إتمامه وتشيك-إن رفيقه اليدوي. من غير باك إند ولا مزامنة،
  // ودرجة الاختبار بره النص لما تقارير ولي الأمر في باقته
  const studyBuddyCard = (
    <LazyCardBoundary isArabic={isArabic} labelAr="رفيق المذاكرة" labelEn="Your study buddy">
    <React.Suspense
      fallback={
        <LazyCardFallback isArabic={isArabic} labelAr="رفيق المذاكرة" labelEn="your study buddy" />
      }
    >
      <StudyBuddyCard
        studentId={student.id}
        sessions={plan?.sessions ?? null}
        quizResults={student.quizResults}
        today={today}
        isArabic={isArabic}
        daysOff={daysOff}
        guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
      />
    </React.Suspense>
    </LazyCardBoundary>
  );

  // قائمة إكمال البداية: كل زرار بيودي لمسار موجود أصلاً، والتمرير
  // لجلسات النهاردة أو كارت تحديد المستوى جوّه الشاشة نفسها
  const scrollToAnchor = (id: string): boolean => {
    const el = document.getElementById(id);
    if (!el) return false;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
    return true;
  };
  const handleOnboardingAction = (action: Exclude<OnboardingAction, 'install'>) => {
    // من غير خطة مفيش مراسي جلسات ولا تحديد مستوى في الشاشة:
    // الفعل بيروح لإعداد الخطة بدل زرار بيمرّر لعنصر مش موجود
    if (!plan) {
      if (action === 'questions') onOpenQuestions?.();
      else if (action === 'settings') onOpenSettings?.();
      else onRebuild();
      return;
    }
    if (action === 'setup') onRebuild();
    else if (action === 'today-tasks') {
      if (!scrollToAnchor('today-tasks-section')) onViewPlan();
    } else if (action === 'placement') {
      if (!scrollToAnchor('placement-checklist-anchor')) onOpenQuestions?.();
    } else if (action === 'questions') onOpenQuestions?.();
    else if (action === 'settings') onOpenSettings?.();
  };
  const onboardingChecklist = (
    <OnboardingChecklistCard
      student={student}
      plan={plan}
      today={today}
      isArabic={isArabic}
      guardianInPlan={weaknessAudience(student) === 'guardian'}
      onAction={handleOnboardingAction}
    />
  );

  // مراجعة الأسبوع: كل إجراء مقترح بيودي لكارت أو مسار موجود أصلًا،
  // والتمرير لمراسي الكروت جوّه الشاشة نفسها. التحدي والملخص تابات
  // في مركز أسبوعي ومش مركّبين ومراجعة الأسبوع مفتوحة، فبنفتح تابهم
  // الأول وبعدين نمرّر لمرساتهم بعد ما تتركب
  const handleWeeklyReviewAction = (target: WeeklyReviewActionTarget) => {
    if (target === 'setup') onRebuild();
    else if (target === 'printable-week' || target === 'plan') onViewPlan();
    else if (target === 'reschedule') onReschedule();
    else if (target === 'challenge') {
      setHubChoice('challenge');
      requestAnimationFrame(() => {
        if (!scrollToAnchor('weekly-challenge-anchor')) onViewPlan();
      });
    } else if (target === 'rescue') {
      if (!scrollToAnchor('rescue-plan-anchor')) onReschedule();
    } else if (target === 'digest') {
      setHubChoice('digest');
      requestAnimationFrame(() => {
        if (!scrollToAnchor('guardian-digest-anchor')) onViewPlan();
      });
    } else if (target === 'today-tasks') {
      if (!scrollToAnchor('today-tasks-section')) onViewPlan();
    }
  };
  const weeklyReviewCard = (
    <LazyCardBoundary isArabic={isArabic} labelAr="مراجعة الأسبوع" labelEn="Your weekly review">
    <React.Suspense
      fallback={
        <LazyCardFallback isArabic={isArabic} labelAr="مراجعة الأسبوع" labelEn="your weekly review" />
      }
    >
      <WeeklyReviewCard
        sessions={plan?.sessions ?? null}
        quizResults={student.quizResults}
        today={today}
        isArabic={isArabic}
        daysOff={daysOff}
        guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
        examDate={examDate}
        rescueNeeded={Boolean(plan) && showRescue && rescuePreview.needed}
        rescueTriggers={rescuePreview.triggers}
        digestAvailable={digestAvailable}
        onAction={handleWeeklyReviewAction}
      />
    </React.Suspense>
    </LazyCardBoundary>
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {!plan ? (
        <>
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
                  aria-pressed={task.isCompleted}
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
                    <span className={`block text-[11px] font-semibold break-words ${task.isCompleted ? 'text-slate-500 line-through' : 'text-slate-700'}`}>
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
        {onboardingChecklist}
        {/* مفيش خطة = مفيش مهمة، بس الشارات اللي اتكسبت فعلاً بتفضل ظاهرة */}
        <DailyQuestCard
          sessions={null}
          quizResults={student.quizResults}
          today={today}
          isArabic={isArabic}
          daysOff={daysOff}
        />
        {/* مفيش خطة: مركز أسبوعي بنفس الكروت اللي كانت ظاهرة بحالاتها
            الفاضية الصريحة (تحدي ومراجعة ورفيق)، من غير ما الملخص
            وبطاقة التقدم يخترعوا ظهور جديد */}
        <WeeklyHub
          tabs={hubTabs}
          activeTab={activeHubTab}
          onSelect={setHubChoice}
          badges={hubBadges}
          isArabic={isArabic}
        >
          {activeHubTab === 'challenge' && (
            <WeeklyChallengeCard
              sessions={null}
              quizResults={student.quizResults}
              today={today}
              isArabic={isArabic}
              daysOff={daysOff}
              guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
            />
          )}
          {activeHubTab === 'review' && <>{weeklyReviewCard}</>}
          {activeHubTab === 'buddy' && <>{studyBuddyCard}</>}
        </WeeklyHub>
        </>
      ) : (
        <>
          <h1 className="sr-only">{isArabic ? 'النهاردة' : 'Today'}</h1>
          <div
            ref={focusCardRef}
            tabIndex={highlightFocus ? -1 : undefined}
            className={`scroll-mt-24 rounded-3xl outline-none ${highlightFocus ? 'ring-2 ring-brand-blue ring-offset-2' : ''}`}
          >
          <FocusCard
            studentId={student.id}
            sessions={plan.sessions}
            today={today}
            name={(isArabic ? student.fullNameAr || student.fullName : student.fullName).split(' ')[0]}
            isArabic={isArabic}
            onComplete={session => {
              if (!session.isCompleted) onToggleSession(session);
            }}
            onFinished={session => onSessionFinished?.(session)}
          />
          </div>

          {/* ترتيب الشاشة: التركيز، بعدها العاجل ومهام النهاردة،
              بعدها إكمال البداية واقتراحات تعديل الخطة، ومهمة اليوم
              ومركز أسبوعي في الآخر عشان ما يزحموش الشغل الأساسي */}
          {noteLine}

          {showStudentWarning && (
            <EarlyWarningCard
              warning={earlyWarning}
              isArabic={isArabic}
              audience="student"
              onReschedule={onReschedule}
            />
          )}

          {/* بانر المتأجل العام بيختفي لما كارت الإنذار أو خطة الإنقاذ
              ظاهرين، عشان نفس المعلومة ما تتقالش مرتين */}
          {overdueCount > 0 && !showStudentWarning && !showRescue && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-50/30 px-3.5 py-3 flex items-center gap-3">
              <p className="flex-1 text-xs text-amber-900 leading-relaxed">
                {isArabic
                  ? `${overdueCount} جلسة اتأجلت. نرتّبها على الأيام الجاية؟`
                  : `${overdueCount} session(s) were postponed. Fit them into the coming days?`}
              </p>
              <button
                onClick={onReschedule}
                className="shrink-0 min-h-[44px] rounded-xl bg-amber-400 px-3.5 py-2.5 text-xs font-black text-amber-950"
              >
                {isArabic ? 'رتّب المتأجل' : 'Reschedule'}
              </button>
            </div>
          )}

          <section id="today-tasks-section" tabIndex={-1} className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3 scroll-mt-24 outline-none" aria-labelledby="today-tasks">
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
                  <li
                    key={session.id}
                    className={`p-3 rounded-2xl border ${
                      session.isCompleted ? 'bg-slate-50/40 border-emerald-300/30' : 'bg-slate-50/90 border-slate-200'
                    }`}
                  >
                    <button
                      onClick={() => onToggleSession(session)}
                      className="w-full min-h-[44px] text-start flex items-start gap-3"
                      aria-pressed={session.isCompleted}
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
                    <SessionSourceRow
                      session={session}
                      isArabic={isArabic}
                      onSaveSource={onSaveSessionSource}
                      onMarkDoneAt={onMarkDoneAt}
                    />
                    {/* ملاحظة الطالب نفسه على الدرس: مربوطة بالدرس
                        مش بالجلسة، ومفيهاش درجات ولا بتروح لحد */}
                    <SessionNoteRow
                      session={session}
                      notes={student.lessonNotes}
                      isArabic={isArabic}
                      onSaveNotes={onSaveLessonNotes}
                    />
                    {session.isCompleted && onSessionFinished && (
                      <button
                        onClick={() => onSessionFinished(session)}
                        className="mt-2.5 w-full min-h-[44px] rounded-xl border border-brand-blue/40 bg-brand-blue/10 px-3 py-2 text-xs font-bold text-brand-blue-dark hover:bg-brand-blue/15"
                      >
                        {isArabic
                          ? `فهمت؟ اختبار سريع · ${END_OF_SESSION_QUIZ_QUESTIONS} أسئلة`
                          : `Got it? Quick quiz · ${END_OF_SESSION_QUIZ_QUESTIONS} questions`}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <button
              onClick={onViewPlan}
              className="w-full min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold text-brand-blue-dark hover:bg-slate-100"
            >
              {restCount > 0
                ? (isArabic ? `وفيه ${restCount} جلسة كمان النهاردة في خطتي` : `${restCount} more session(s) today in my plan`)
                : (isArabic ? 'شوف خطتي كاملة' : 'See my full plan')}
              <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          </section>

          {onboardingChecklist}

          {/* اختبار تحديد المستوى لطالب لسه مفيش عنده نتائج، وإعادة
              بعد شهر للي عمله. نتيجته بتتسجل نتائج دروس عادية فتشخيص
              المواد تحت بيشتغل عليها على طول */}
          {placementMounted && onPlacementBegin && onPlacementRecord && onPlacementSkip && (
            <div id="placement-checklist-anchor" tabIndex={-1} className="scroll-mt-24 rounded-3xl outline-none">
            <LazyCardBoundary isArabic={isArabic} labelAr="اختبار تحديد المستوى" labelEn="The placement check">
            <React.Suspense
              fallback={
                <LazyCardFallback isArabic={isArabic} labelAr="اختبار تحديد المستوى" labelEn="the placement check" reserve={false} />
              }
            >
            <PlacementDiagnosticCard
              student={student}
              sessions={plan.sessions}
              hiddenByLesson={hiddenByLesson}
              isArabic={isArabic}
              onBegin={onPlacementBegin}
              onRecord={onPlacementRecord}
              onSkip={onPlacementSkip}
              onSeePlans={onSeePlans}
              onNextStep={onViewPlan}
            />
            </React.Suspense>
            </LazyCardBoundary>
            </div>
          )}

          <ExamCountdownCard
            countdown={examCountdown}
            isArabic={isArabic}
            onSetExamDate={onRebuild}
            onViewPlan={onViewPlan}
          />

          {showRescue && onApplyRescue && onUndoRescue && (
            <div id="rescue-plan-anchor" tabIndex={-1} className="scroll-mt-24 rounded-3xl outline-none">
            <LazyCardBoundary isArabic={isArabic} labelAr="خطة الإنقاذ" labelEn="The rescue plan">
            <React.Suspense
              fallback={
                <LazyCardFallback isArabic={isArabic} labelAr="خطة الإنقاذ" labelEn="the rescue plan" reserve={false} />
              }
            >
            <RescuePlanCard
              preview={rescuePreview}
              isArabic={isArabic}
              showDetail={earlyWarningAudience(student) === 'student'}
              onApply={() => onApplyRescue(rescuePreview.plan)}
              canUndo={canUndoRescue}
              onUndo={onUndoRescue}
            />
            </React.Suspense>
            </LazyCardBoundary>
            </div>
          )}

          {showFinalRevision && onApplyFinalRevision && onUndoFinalRevision && (
            <LazyCardBoundary isArabic={isArabic} labelAr="المراجعة الأخيرة" labelEn="The final revision">
            <React.Suspense
              fallback={
                <LazyCardFallback isArabic={isArabic} labelAr="المراجعة الأخيرة" labelEn="the final revision" reserve={false} />
              }
            >
            <FinalRevisionCard
              proposal={finalRevision}
              isArabic={isArabic}
              showDetail={weaknessAudience(student) === 'student'}
              onApply={() => onApplyFinalRevision(finalRevision.plan)}
              canUndo={canUndoFinalRevision}
              onUndo={onUndoFinalRevision}
            />
            </React.Suspense>
            </LazyCardBoundary>
          )}

          {showDiagnostic && onApplyDiagnostic && onUndoDiagnostic && (
            <LazyCardBoundary isArabic={isArabic} labelAr="تشخيص المواد" labelEn="The subject check">
            <React.Suspense
              fallback={
                <LazyCardFallback isArabic={isArabic} labelAr="تشخيص المواد" labelEn="the subject check" reserve={false} />
              }
            >
            <DiagnosticPlanCard
              diagnostic={diagnostic}
              isArabic={isArabic}
              showDetail={weaknessAudience(student) === 'student'}
              onApply={() => onApplyDiagnostic(diagnostic.plan)}
              canUndo={canUndoDiagnostic}
              onUndo={onUndoDiagnostic}
            />
            </React.Suspense>
            </LazyCardBoundary>
          )}

          {/* مهمة اليوم والشارات: إتمام بس، من غير درجات اختبار،
              فآمنة للطالب سواء تقارير ولي الأمر في باقته أو لا */}
          <DailyQuestCard
            sessions={plan.sessions}
            quizResults={student.quizResults}
            today={today}
            isArabic={isArabic}
            daysOff={daysOff}
          />

          {/* مركز أسبوعي: تحدي ومراجعة وملخص وتقدم ورفيق في تابات
              بدل خمسة كروت ورا بعض، وكل كارت بنفس إجراءاته وحجبه.
              اللي بيتركب هو تاب المختار بس، فالكروت الكسولة ما
              بتتنزّلش إلا لما تابها يتفتح. مهمة اليوم فوق بره المركز
              لأنها يومية، والإنذار المبكر فوق برضه عشان ما يستخباش */}
          <WeeklyHub
            tabs={hubTabs}
            activeTab={activeHubTab}
            onSelect={setHubChoice}
            badges={hubBadges}
            isArabic={isArabic}
          >
            {/* تحدي الأسبوع (السبت للجمعة): أهداف من الخطة وتقدم من
                الإتمام بس، من غير درجات، والمشاركة بضغطة الطالب وحده */}
            {activeHubTab === 'challenge' && (
              <div id="weekly-challenge-anchor" tabIndex={-1} className="scroll-mt-24 rounded-3xl outline-none">
              <WeeklyChallengeCard
                sessions={plan.sessions}
                quizResults={student.quizResults}
                today={today}
                isArabic={isArabic}
                daysOff={daysOff}
                guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
              />
              </div>
            )}

            {/* مراجعة الأسبوع: قفل الجمعة وفتح السبت، وقابلة للطي في
                نص الأسبوع. الدقة للطالب بس لما ولي الأمر مش في باقته */}
            {activeHubTab === 'review' && <>{weeklyReviewCard}</>}

            {/* ملخص الأسبوع للطالب نفسه بس لما تقارير ولي الأمر مش
                مشمولة في باقته. لو مشمولة، الملخص بيظهر لولي الأمر
                في لوحته ومش هنا (guardianDigest.ts)، وتابه مش موجود */}
            {activeHubTab === 'digest' && digestAvailable && (
              <div id="guardian-digest-anchor" tabIndex={-1} className="scroll-mt-24 rounded-3xl outline-none">
              <LazyCardBoundary isArabic={isArabic} labelAr="ملخص الأسبوع" labelEn="The week summary">
              <React.Suspense
                fallback={
                  <LazyCardFallback isArabic={isArabic} labelAr="ملخص الأسبوع" labelEn="the week summary" />
                }
              >
              <GuardianDigestCard
                sessions={plan.sessions}
                quizResults={student.quizResults}
                mistakeNotebook={student.mistakeNotebook}
                today={today}
                isArabic={isArabic}
                daysOff={daysOff}
                planStartDate={plan.startDate}
                audience="student"
                guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
                studentName={isArabic ? student.fullNameAr || student.fullName : student.fullName}
                stageLabel={isArabic ? student.academicYearAr || student.academicYear : student.academicYear}
              />
              </React.Suspense>
              </LazyCardBoundary>
              </div>
            )}

            {/* بطاقة تقدم الأسبوع للمشاركة: بطاقة الطالب من غير درجات
                لما تقارير ولي الأمر مشمولة في باقته (progressCard.ts) */}
            {activeHubTab === 'progress' && (
              <LazyCardBoundary isArabic={isArabic} labelAr="بطاقة تقدمك" labelEn="Your progress card">
              <React.Suspense
                fallback={
                  <LazyCardFallback isArabic={isArabic} labelAr="بطاقة تقدمك" labelEn="your progress card" />
                }
              >
              <ProgressCardPanel
                sessions={plan.sessions}
                quizResults={student.quizResults}
                today={today}
                isArabic={isArabic}
                daysOff={daysOff}
                examDate={examDate}
                audience="student"
                guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
                studentName={isArabic ? student.fullNameAr || student.fullName : student.fullName}
                stageLabel={isArabic ? student.academicYearAr || student.academicYear : student.academicYear}
              />
              </React.Suspense>
              </LazyCardBoundary>
            )}

            {activeHubTab === 'buddy' && <>{studyBuddyCard}</>}
          </WeeklyHub>

          {/* نقاط الضعف للطالب نفسه بس لما ولي الأمر مش مشمول في باقته.
              لو مشمول، الكارت بيظهر لولي الأمر في لوحته ومش هنا. */}
          {weaknessAudience(student) === 'student' && (
            <LessonWeaknessCard quizResults={student.quizResults} isArabic={isArabic} audience="student" />
          )}

          {onSaveStudent && completedSessions > 0 && (
            <ReminderPrompt student={student} isArabic={isArabic} onSave={onSaveStudent} />
          )}

          <WeekRhythm sessions={plan.sessions} today={today} isArabic={isArabic} daysOff={daysOff} />


          <p className="text-[11px] text-slate-500 text-center leading-relaxed">
            {isArabic
              ? `${overallPlanProgress}% من الخطة · ${completedSessions} جلسة خلصتها`
              : `${overallPlanProgress}% of the plan · ${completedSessions} session(s) done`}
          </p>
        </>
      )}
    </div>
  );
};

import { useModalEscape } from '../../lib/useModalEscape';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GeneratedPlan, LessonNote, SessionDoneSource, Student, StudyProfile, StudySession } from '../../types';
import { Logo } from '../brand/Logo';
import { buildPathCurriculum } from '../../data/pathCurriculum';
import { TodayScreen } from './TodayScreen';
import { buildTodayNote } from '../../lib/todayNote';
import { appendQuizResult } from '../../lib/quizHistory';
import { markMistakeOutcome, recordQuizMistakes, type QuizQuestionOutcome } from '../../lib/mistakeNotebook';
import { applyFlashcardVerdict, type FlashcardVerdict } from '../../lib/flashcards';
import { track } from '../../lib/analytics';
import { subscribeHidden } from '../../lib/questionOverrides';
import type { HiddenByLesson } from '../../lib/questionIndex';
import { sanitizePlacementState, type PlacementMode } from '../../lib/placementDiagnostic';
import { commitUsage, readUsage } from '../../lib/studentUsage';
import { withExam, withQuestions } from '../../lib/tierGates';
// صفحة الأسئلة معاها فهرس البنوك (٤٤٠ كيلو)، فبتتحمّل لما الطالب يفتح التبويب
// مش مع لوحة الطالب نفسها.
const StudentQuestions = React.lazy(() =>
  import('./StudentQuestions').then(m => ({ default: m.StudentQuestions }))
);
// تبويبات مش هي الافتراضية (النهاردة بس اللي بتتحمّل مع اللوحة):
// خطتي/منهجي/الإعدادات ومعالج الإعداد ونافذة الباقات عند فتحها بس.
const PlanScreen = React.lazy(() =>
  import('./PlanScreen').then(m => ({ default: m.PlanScreen }))
);
const CurriculumScreen = React.lazy(() =>
  import('./CurriculumScreen').then(m => ({ default: m.CurriculumScreen }))
);
const StudentSettings = React.lazy(() =>
  import('./StudentSettings').then(m => ({ default: m.StudentSettings }))
);
const StudySetupWizard = React.lazy(() =>
  import('./StudySetupWizard').then(m => ({ default: m.StudySetupWizard }))
);
const PlansModal = React.lazy(() =>
  import('../plans/PlansModal').then(m => ({ default: m.PlansModal }))
);
import { Button } from '../ui/button';
import { Tab, TabList, bottomTabClass } from '../ui/tabs';
import { overdueSessions, rescheduleOverdue } from '../../lib/reschedule';
import { toggleSessionCompletion } from '../../lib/spacedReview';
import { doneAtSourceLabel, withSessionDoneSource, withSessionSourceUrl } from '../../lib/sessionSource';
import { undoRescuePlan } from '../../lib/rescuePlan';
import { undoDiagnosticPlan } from '../../lib/diagnosticPlan';
import { undoFinalRevision } from '../../lib/finalRevision';
import { formatDateAr, planProgressPercent } from '../../lib/planEngine';
import { buildExamCountdown, cairoTodayIso } from '../../lib/examCountdown';
import { deepLinkSubTab, type StudentDeepLink } from '../../lib/deepLinks';
import { AlertTriangle, Award, BookOpen, Calendar, CheckCircle, CheckCircle2, Clock, FileText, Flame, Globe, GraduationCap, Home, KeyRound, Laptop, Library, ListChecks, ListTodo, LogOut, MoreHorizontal, Package, Play, PlusCircle, RefreshCw, Settings, Shield, ShieldCheck, Smartphone, Tablet, Target, Trash2, TrendingUp, X } from 'lucide-react';

interface StudentDashboardViewProps {
  /** قسم مطلوب من رابط عميق/اختصار تطبيق، بيتنفّذ مرة عند الفتح */
  initialDeepLink?: StudentDeepLink | null;
  onDeepLinkConsumed?: () => void;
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

/** «النهارده» في اللوحة = «النهارده» في القاهرة، زي العدّاد والكويست والسلسلة.
 *  قبل كده كانت بتتحسب من ساعة الجهاز، فجهاز مش على توقيت القاهرة كان بياخد
 *  يوم الخطة من حتة ويوم الكويست من حتة تانية. */
const todayIso = (): string => cairoTodayIso();

export const StudentDashboardView: React.FC<StudentDashboardViewProps> = ({
  initialDeepLink = null,
  onDeepLinkConsumed,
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
  const [activeSubTab, setActiveSubTab] = useState<SubTab>(
    () => deepLinkSubTab(initialDeepLink) ?? 'home'
  );
  // تعليم كارت التركيز لما الفتح جاي من اختصار «تركيز»؛ بيروح أول ما
  // الطالب يسيب شاشة النهاردة، ومش بيرجع لو رجعلها بنفسه
  const [highlightFocus, setHighlightFocus] = useState(initialDeepLink === 'focus');
  useEffect(() => {
    if (activeSubTab !== 'home') setHighlightFocus(false);
  }, [activeSubTab]);
  const deepLinkConsumed = useRef(false);
  useEffect(() => {
    if (!initialDeepLink || deepLinkConsumed.current) return;
    deepLinkConsumed.current = true;
    onDeepLinkConsumed?.();
  }, [initialDeepLink, onDeepLinkConsumed]);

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
  // الجلسة اللي الطالب قال عليها «فهمت»: بعد تسجيلها بنفتح اختبار سريع لدرسها فورًا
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

  // أيام الامتحان بتوقيت القاهرة وبفرق تواريخ UTC، مش بتوقيت الجهاز
  // ولا برقم revisionPlanner القديم اللي بيتحسب وقت حفظ الخطة بس.
  const examDaysLeft = Math.max(
    0,
    buildExamCountdown({
      today: cairoTodayIso(),
      examDate: plan?.examDate || student.studyProfile?.examDate || student.revisionPlanner?.targetExamDate
    }).daysLeft ?? 0
  );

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

  const handleToggleSession = (session: StudySession, doneAtSource?: SessionDoneSource) => {
    if (!plan || !onUpdateStudent) return;
    // الإتمام بيجدول مراجعة سريعة بعد 3 و7 و21 يوم، والإلغاء بيشيل اللي لسه منها
    // اليوم واللحظة من نفس الضغطة: completedAt تاريخ اليوم زي ما هو،
    // وcompletedAtTime لحظتها بساعة عشان توقيت التذكير يبقى أدق
    const now = new Date();
    const r = toggleSessionCompletion(
      plan, session.id, todayIso(), activeStudent.studyProfile?.daysOff, now.toISOString()
    );
    // مكان الإنجاز بيتسجل مع نفس كتابة الإتمام، مش كتابة تانية لوحده
    const nextPlan = r.nowCompleted && doneAtSource
      ? withSessionDoneSource(r.plan, session.id, doneAtSource)
      : r.plan;
    onUpdateStudent({ ...activeStudent, generatedPlan: nextPlan });
    if (r.reviewsAdded > 0) {
      flash(
        isArabic
          ? `تمام، خلّصت الدرس. جدولنا لك ${r.reviewsAdded} مراجعة سريعة عليه على الأيام الجاية.`
          : `Lesson done. We scheduled ${r.reviewsAdded} quick review(s) for it in the coming days.`
      );
    }
    if (!session.isCompleted) {
      void track('session_done', {
        chapter: (isArabic ? session.titleAr : session.title).slice(0, 60),
        minutes: session.durationMinutes,
        completed: true
      });
    }
  };

  /** رابط مصدر الطالب للدرس: بيتحفظ على الجلسة نفسها جوه خطته في مستنده */
  const handleSaveSessionSource = (session: StudySession, url: string | null) => {
    if (!plan || !onUpdateStudent) return;
    onUpdateStudent({
      ...activeStudent,
      generatedPlan: withSessionSourceUrl(plan, session.id, url)
    });
    flash(
      url
        ? (isArabic ? 'اتربط رابط الدرس بالجلسة.' : 'Lesson link attached to the session.')
        : (isArabic ? 'اتشال رابط الدرس من الجلسة.' : 'Lesson link removed from the session.')
    );
  };

  /**
   * «خلصتها فين؟»: لو الجلسة لسه ما خلصتش، الدوسة بتعلّمها خلصت
   * (بمراجعاتها المتباعدة) وبتسجّل المكان. لو خلصت أصلاً، الدوسة
   * بتغيّر المكان، ودوسة تانية على نفس المكان بتشيله وبتفضل مخلّصة.
   */
  const handleMarkDoneAt = (session: StudySession, source: SessionDoneSource) => {
    if (!plan || !onUpdateStudent) return;
    if (!session.isCompleted) {
      handleToggleSession(session, source);
      return;
    }
    const clearing = session.doneAtSource === source;
    onUpdateStudent({
      ...activeStudent,
      generatedPlan: withSessionDoneSource(plan, session.id, clearing ? null : source)
    });
    if (!clearing) {
      flash(
        isArabic
          ? `اتسجّل: خلصتها ${doneAtSourceLabel(source, true)}.`
          : `Recorded: done ${doneAtSourceLabel(source, false)}.`
      );
    }
  };

  /**
   * نتيجة اختبار درس: بتتضاف لملف الطالب (آخر ٢٠٠ نتيجة بس — الملف مش سجل دائم).
   * دي البيانات الوحيدة اللي بتخلي «نتائج الاختبارات» في تقرير ولي الأمر حقيقية.
   * وفي نفس التحديث، الغلط بيروح دفتر الأخطاء والصح بيخرج منه اللي كان فيه.
   */
  type QuizResultInput = {
    lessonId: string;
    curriculumLessonId?: string;
    lessonTitle: string;
    correct: number;
    total: number;
    subject?: string;
    outcomes?: QuizQuestionOutcome[];
  };

  /**
   * تسجيل نتائج اختبار واحد أو محاكاة مختلطة في تحديث واحد: كل نتيجة
   * بتتطبق على اللي قبلها، فمفيش درس بيمسح درس ومفيش سؤال بيتحسب
   * مرتين. الاختبار نفسه خلص وعرض نتيجته قبل السطر ده، والحفظ هنا
   * مش شرط لعرضها، ولو فشل (شبكة/قواعد) مابنكسرش حاجة في وش الطالب.
   */
  const handleQuizResults = (
    results: QuizResultInput[],
    placementAttemptAt?: string,
    source: 'lesson' | 'simulation' | 'placement' = 'simulation'
  ) => {
    // معاينة الأدمن ما بتسجّلش نتيجة باسم الطالب، زي تحديد المستوى بالظبط
    if (!onUpdateStudent || isAdmin || results.length === 0) return;
    try {
      let quizResults = activeStudent.quizResults;
      let mistakeNotebook = activeStudent.mistakeNotebook;
      // محاولة واحدة مختلطة بتتسجل نتيجة لكل درس: كلهم بنفس الهوية
      // والوقت، فعدّادات الاختبارات تعدّها مرة واحدة مش بعدد الدروس
      const at = placementAttemptAt || new Date().toISOString();
      const attemptId = `${source}-${at}-${results.length}`;
      for (const result of results) {
        quizResults = appendQuizResult(quizResults, { ...result, at, source, attemptId });
        if (result.outcomes) {
          mistakeNotebook = recordQuizMistakes(mistakeNotebook, {
            lessonId: result.lessonId,
            lessonTitle: result.lessonTitle,
            subject: result.subject,
            outcomes: result.outcomes
          });
        }
      }
      onUpdateStudent({
        ...activeStudent,
        quizResults,
        // الدفتر الفاضي ما بيتكتبش: الحقل يفضل غايب لحد أول غلطة
        ...(mistakeNotebook && mistakeNotebook.length > 0 ? { mistakeNotebook } : {}),
        // محاولة تحديد المستوى بتتعلّم في نفس التحديث، فمفيش كتابة
        // تانية ممكن تضيع وتخلي الكارت يرجع يلاحق الطالب
        ...(placementAttemptAt
          ? {
              placementDiagnostic: {
                ...sanitizePlacementState(activeStudent.placementDiagnostic),
                lastAttemptAt: placementAttemptAt
              }
            }
          : {})
      });
    } catch (error) {
      console.warn('[quiz] could not record result', error);
    }
  };

  // اختبار درس واحد مصدره «درس» صراحة، مش الافتراضي بتاع المحاكاة
  const handleQuizResult = (result: QuizResultInput) =>
    handleQuizResults([result], undefined, 'lesson');

  /**
   * اختبار تحديد المستوى بدأ والأسئلة ظهرت: امتحان واحد وأسئلته
   * بيتحسبوا على الباقة مرة واحدة في وضع الامتحان، والأسئلة بس في
   * وضع المراجعة، نفس حساب امتحان الدرس بالظبط.
   */
  const handlePlacementBegin = (count: number, mode: PlacementMode) => {
    if (!activeStudent.id) return;
    const now = new Date();
    const base = readUsage(activeStudent.id, activeStudent.usage, now);
    const next =
      mode === 'exam' ? withExam(withQuestions(base, count, now), now) : withQuestions(base, count, now);
    void commitUsage(activeStudent.id, next, now);
  };

  /** نتيجة تحديد المستوى: نتائج دروس ودفتر أخطاء وتاريخ المحاولة في تحديث واحد */
  const handlePlacementRecord = (perLesson: QuizResultInput[]) =>
    handleQuizResults(perLesson, new Date().toISOString(), 'placement');

  /** تأجيل اختبار تحديد المستوى: التذكير بعد شهر تقريبا */
  const handlePlacementSkip = () => {
    if (!onUpdateStudent) return;
    onUpdateStudent({
      ...activeStudent,
      placementDiagnostic: {
        ...sanitizePlacementState(activeStudent.placementDiagnostic),
        skippedAt: new Date().toISOString()
      }
    });
  };

  /** إعادة محاولة من دفتر الأخطاء: صح بيخرج السؤال، وغلط بيأجل معاده أسبوع */
  const handleMistakeOutcome = (questionId: string, correct: boolean) => {
    if (!onUpdateStudent) return;
    try {
      onUpdateStudent({
        ...activeStudent,
        mistakeNotebook: markMistakeOutcome(activeStudent.mistakeNotebook, questionId, correct)
      });
    } catch (error) {
      console.warn('[mistakes] could not record retry', error);
    }
  };

  /**
   * حكم بطاقة مراجعة: «عارفها» بعد قلب الكارت مراجعة ومش بتغيّر
   * الدفتر، و«لسه بتعلّمها» بتقرّب المعاد لبكرة لو كان أبعد. الحفظ
   * بيحصل بس لو المعاد اتغيّر فعلًا، وبنفس حقل دفتر الأخطاء.
   */
  const handleFlashcardVerdict = (questionId: string, verdict: FlashcardVerdict) => {
    if (!onUpdateStudent) return;
    try {
      const result = applyFlashcardVerdict(activeStudent.mistakeNotebook, questionId, verdict);
      if (!result.rescheduledTo) return;
      onUpdateStudent({ ...activeStudent, mistakeNotebook: result.mistakes });
    } catch (error) {
      console.warn('[flashcards] could not record verdict', error);
    }
  };

  /**
   * ملاحظات الطالب على الدروس: القائمة الجديدة جاية جاهزة من
   * lessonNotes.ts (منضّفة ومسقوفة). الحقل بيظهر أول مرة مع أول
   * ملاحظة، ومسح آخر ملاحظة بيكتب مصفوفة فاضية عشان الحفظ بـmerge
   * يمسحها من المستند فعلًا. مفيش درجات هنا ومش بتروح لحد.
   */
  const handleSaveLessonNotes = (notes: LessonNote[]) => {
    if (!onUpdateStudent) return;
    const before = activeStudent.lessonNotes?.length ?? 0;
    onUpdateStudent({ ...activeStudent, lessonNotes: notes });
    flash(
      notes.length < before
        ? (isArabic ? 'اتمسحت الملاحظة.' : 'Note deleted.')
        : (isArabic ? 'اتحفظت ملاحظتك على الدرس.' : 'Your lesson note is saved.')
    );
  };

  const handleReschedule = () => {
    if (!plan || !onUpdateStudent) return;
    const r = rescheduleOverdue(plan, today, { daysOff: activeStudent.studyProfile?.daysOff });
    if (r.moved > 0 || plan.lastReplanNotice !== today) {
      onUpdateStudent({ ...activeStudent, generatedPlan: { ...r.plan, lastReplanNotice: today } });
    }
    flash(
      r.unplaced > 0
        ? (isArabic
            ? `رتّبنا الخطة واتحركت ${r.moved} جلسة. و${r.unplaced} ملقيناش لها مكان قبل الامتحان، زوّد وقت المذاكرة اليومي.`
            : `Plan rearranged, ${r.moved} session(s) moved. ${r.unplaced} did not fit before the exam, increase daily study time.`)
        : (isArabic ? `رتّبنا الخطة، واتحركت ${r.moved} جلسة لأيام جاية.` : `Plan rearranged, ${r.moved} session(s) moved to coming days.`)
    );
  };

  // إعادة تخطيط تلقائية: أول ما الطالب يفتح وفيه جلسات فاتته، بنرتّبها
  // على الأيام الجاية من غير ما يستنى يضغط زرار. مرة واحدة لكل مجموعة
  // متأجلة، ومش في وضع معاينة الأدمن.
  const autoReplanned = useRef<string | null>(null);
  useEffect(() => {
    if (!plan || !onUpdateStudent || isAdmin) return;
    const overdue = overdueSessions(plan, today);
    if (overdue.length === 0) return;
    const key = `${plan.id}:${today}:${overdue.map(s => s.id).join(',')}`;
    if (autoReplanned.current === key) return;
    autoReplanned.current = key;
    const r = rescheduleOverdue(plan, today, { daysOff: activeStudent.studyProfile?.daysOff });
    // الرسالة مرة واحدة في اليوم: الجلسات اللي ملقيتش لها مكان بتفضل متأخرة،
    // فمن غير العلامة دي كانت الرسالة بترجع مع كل فتح للصفحة.
    const noticeShown = plan.lastReplanNotice === today;
    const nextPlan: GeneratedPlan =
      r.moved > 0 || !noticeShown ? { ...r.plan, lastReplanNotice: today } : r.plan;
    if (nextPlan !== plan) onUpdateStudent({ ...activeStudent, generatedPlan: nextPlan });
    if ((r.moved > 0 || r.unplaced > 0) && !noticeShown) {
      flash(
        r.unplaced > 0
          ? (isArabic
              ? `رتّبنا اللي فاتك على الأيام الجاية. و${r.unplaced} جلسة ملقيناش لها مكان قبل الامتحان، زوّد وقت المذاكرة اليومي.`
              : `We rearranged what you missed into the coming days. ${r.unplaced} session(s) did not fit before the exam, increase daily study time.`)
          : (isArabic
              ? 'رتّبنا اللي فاتك على الأيام الجاية، الخطة لسه ماشية.'
              : 'We rearranged what you missed into the coming days. Your plan is still on track.')
      );
    }
    // activeStudent/flash بيتغيروا كل رندر، والحارس اللي فوق بيمنع التكرار
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, today, onUpdateStudent, isAdmin, isArabic]);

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

  // خطة الإنقاذ: بنحتفظ بالخطة اللي قبلها طول ما الصفحة مفتوحة عشان
  // التراجع يرجّعها زي ما كانت بالظبط، من غير ما نمسح أي حاجة.
  const [rescueUndoPlan, setRescueUndoPlan] = useState<GeneratedPlan | null>(null);
  const handleApplyRescue = (nextPlan: GeneratedPlan) => {
    if (!plan || !onUpdateStudent || isAdmin) return;
    setRescueUndoPlan(plan);
    // لقطة تراجع أقدم بقت باطلة: التراجع ليها كان هيرجّع تواريخ
    // التحويل ده كمان، فالتراجع المتاح هو آخر تحويل اتطبق بس
    setDiagnosticUndoPlan(null);
    setFinalRevisionUndoPlan(null);
    onUpdateStudent({ ...activeStudent, generatedPlan: nextPlan });
    flash(
      isArabic
        ? 'طبّقنا خطة الإنقاذ على أسبوعك. تقدر ترجع لخطتك قبلها من نفس الكارت.'
        : 'Rescue plan applied to your week. You can undo it from the same card.'
    );
  };
  const handleUndoRescue = () => {
    if (!rescueUndoPlan || !plan || !onUpdateStudent || isAdmin) return;
    // التراجع بيرجّع التواريخ بس، وبيحافظ على أي إتمام/رابط حصل بعد التطبيق
    onUpdateStudent({ ...activeStudent, generatedPlan: undoRescuePlan(plan, rescueUndoPlan) });
    setRescueUndoPlan(null);
    flash(isArabic ? 'رجعنا لخطتك قبل الإنقاذ.' : 'Back to your plan before the rescue.');
  };

  // اقتراح مراجعة الأسبوع من تشخيص المواد: نفس نمط الإنقاذ، الخطة
  // اللي قبل التطبيق محفوظة طول ما الصفحة مفتوحة للتراجع.
  const [diagnosticUndoPlan, setDiagnosticUndoPlan] = useState<GeneratedPlan | null>(null);
  const handleApplyDiagnostic = (nextPlan: GeneratedPlan) => {
    if (!plan || !onUpdateStudent || isAdmin) return;
    setDiagnosticUndoPlan(plan);
    setRescueUndoPlan(null);
    setFinalRevisionUndoPlan(null);
    onUpdateStudent({ ...activeStudent, generatedPlan: nextPlan });
    flash(
      isArabic
        ? 'طبّقنا مراجعة الأسبوع المقترحة. تقدر ترجع لخطتك قبلها من نفس الكارت.'
        : 'The suggested weekly review is applied. You can undo it from the same card.'
    );
  };
  const handleUndoDiagnostic = () => {
    if (!diagnosticUndoPlan || !plan || !onUpdateStudent || isAdmin) return;
    // التراجع بيرجّع التواريخ وبيشيل المراجعات المضافة اللي لسه ما
    // اتعملتش، وبيحافظ على أي إتمام حصل بعد التطبيق
    onUpdateStudent({ ...activeStudent, generatedPlan: undoDiagnosticPlan(plan, diagnosticUndoPlan) });
    setDiagnosticUndoPlan(null);
    flash(isArabic ? 'رجعنا لخطتك قبل الاقتراح.' : 'Back to your plan before the suggestion.');
  };

  // ترتيب المراجعة الأخيرة لباقي الأيام: نفس نمط الإنقاذ والتشخيص،
  // الخطة اللي قبل التطبيق محفوظة طول ما الصفحة مفتوحة للتراجع.
  const [finalRevisionUndoPlan, setFinalRevisionUndoPlan] = useState<GeneratedPlan | null>(null);
  const handleApplyFinalRevision = (nextPlan: GeneratedPlan) => {
    if (!plan || !onUpdateStudent || isAdmin) return;
    setFinalRevisionUndoPlan(plan);
    setRescueUndoPlan(null);
    setDiagnosticUndoPlan(null);
    onUpdateStudent({ ...activeStudent, generatedPlan: nextPlan });
    flash(
      isArabic
        ? 'طبّقنا ترتيب المراجعة الأخيرة على باقي أيامك. تقدر ترجع لخطتك قبلها من نفس الكارت.'
        : 'Final revision arrangement applied to your remaining days. You can undo it from the same card.'
    );
  };
  const handleUndoFinalRevision = () => {
    if (!finalRevisionUndoPlan || !plan || !onUpdateStudent || isAdmin) return;
    onUpdateStudent({ ...activeStudent, generatedPlan: undoFinalRevision(plan, finalRevisionUndoPlan) });
    setFinalRevisionUndoPlan(null);
    flash(isArabic ? 'رجعنا لخطتك قبل ترتيب المراجعة الأخيرة.' : 'Back to your plan before the final revision arrangement.');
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

          <button
            onClick={() => setActiveSubTab('home')}
            aria-label={isArabic ? 'الرئيسية' : 'Home'}
            aria-current={activeSubTab === 'home' ? 'page' : undefined}
            className="flex min-h-[44px] items-center gap-2 min-w-0"
          >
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
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={isArabic ? 'قائمة الحساب' : 'Account menu'}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 p-1 pl-2 rtl:pl-1 rtl:pr-2 rounded-xl bg-slate-100 hover:bg-slate-300"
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
                  <div role="menu" aria-label={isArabic ? 'قائمة الحساب' : 'Account menu'} className="absolute z-50 mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-slate-50 border border-slate-200 shadow-md p-1.5 end-0">
                    <div className="px-3 py-2 border-b border-slate-200 mb-1">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {isArabic ? student.fullNameAr || student.fullName : student.fullName}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono truncate">{student.studentId}</div>
                    </div>

                    <button
                      onClick={() => { setMenuOpen(false); setActiveSubTab('settings'); }}
                      role="menuitem"
                      className="w-full min-h-[44px] flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <Settings aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                      {isArabic ? 'إعدادات الحساب' : 'Account settings'}
                    </button>

                    <button
                      onClick={() => { setMenuOpen(false); onGoToActivation(); }}
                      role="menuitem"
                      className="w-full min-h-[44px] flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <KeyRound aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                      {isArabic ? 'تفعيل كود' : 'Redeem code'}
                    </button>

                    {isAdmin && (
                      <button
                        onClick={() => { setMenuOpen(false); onSwitchToAdmin(); }}
                        role="menuitem"
                      className="w-full min-h-[44px] flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-blue-800 hover:bg-blue-100/50"
                      >
                        <Shield aria-hidden="true" className="w-4 h-4 text-blue-700" />
                        {isArabic ? 'لوحة الإدارة' : 'Admin dashboard'}
                      </button>
                    )}

                    <button
                      onClick={() => { setMenuOpen(false); onLogout(); }}
                      role="menuitem"
                      className="w-full min-h-[44px] flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-red-700 hover:bg-red-100/50"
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
        {activeSubTab !== 'home' && (
          <h1 className="sr-only">
            {isArabic
              ? desktopTabs.find(t => t.key === activeSubTab)?.labelAr
              : desktopTabs.find(t => t.key === activeSubTab)?.labelEn}
          </h1>
        )}

        {saveNote && (
          <div role="status" className="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-300/40 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
            {saveNote}
          </div>
        )}

        {/* ---------- HOME ---------- */}
        {activeSubTab === 'home' && (
          <TodayScreen
            highlightFocus={highlightFocus}
            student={activeStudent}
            plan={plan}
            today={today}
            isArabic={isArabic}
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
            onSaveSessionSource={onUpdateStudent ? handleSaveSessionSource : undefined}
            onSaveLessonNotes={onUpdateStudent && !isAdmin ? handleSaveLessonNotes : undefined}
            onMarkDoneAt={onUpdateStudent ? handleMarkDoneAt : undefined}
            onApplyRescue={onUpdateStudent && !isAdmin ? handleApplyRescue : undefined}
            canUndoRescue={rescueUndoPlan !== null}
            onUndoRescue={handleUndoRescue}
            onApplyDiagnostic={onUpdateStudent && !isAdmin ? handleApplyDiagnostic : undefined}
            canUndoDiagnostic={diagnosticUndoPlan !== null}
            onUndoDiagnostic={handleUndoDiagnostic}
            onApplyFinalRevision={onUpdateStudent && !isAdmin ? handleApplyFinalRevision : undefined}
            canUndoFinalRevision={finalRevisionUndoPlan !== null}
            onUndoFinalRevision={handleUndoFinalRevision}
            hiddenByLesson={hiddenByLesson}
            onPlacementBegin={onUpdateStudent && !isAdmin ? handlePlacementBegin : undefined}
            onPlacementRecord={onUpdateStudent && !isAdmin ? handlePlacementRecord : undefined}
            onPlacementSkip={onUpdateStudent && !isAdmin ? handlePlacementSkip : undefined}
            onSeePlans={openPlans}
            onOpenQuestions={() => setActiveSubTab('questions')}
            onOpenSettings={() => setActiveSubTab('settings')}
          />
        )}

        {/* ---------- PLAN ---------- */}
        {activeSubTab === 'plan' && (
          <React.Suspense
            fallback={
              <p role="status" className="text-xs text-slate-500 px-1">
                {isArabic ? 'بنجهّز خطتك…' : 'Loading your plan…'}
              </p>
            }
          >
          <PlanScreen
            plan={plan}
            isArabic={isArabic}
            progress={overallPlanProgress}
            today={today}
            studentName={isArabic ? student.fullNameAr || student.fullName : student.fullName}
            stageLabel={isArabic
              ? activeStudent.studyProfile?.academicYearAr || student.academicYearAr
              : activeStudent.studyProfile?.academicYear || student.academicYear}
            daysOff={activeStudent.studyProfile?.daysOff ?? activeStudent.reminder?.restDays}
            estimatedSubjects={estimatedSubjects}
            onDelete={handleDeletePlan}
            onToggleSession={handleToggleSession}
            onRebuild={() => setShowBuilder(true)}
          />
          </React.Suspense>
        )}

        {/* ---------- CURRICULUM (منهج سنتي) ---------- */}
        {activeSubTab === 'questions' && (
          <React.Suspense
            fallback={
              <p role="status" className="text-xs text-slate-500 px-1">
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
              onChooseSubjects={() => setShowBuilder(true)}
              onChooseReligiousEducation={choice => {
                if (!onUpdateStudent || isAdmin) return;
                const base = activeStudent.academicPath || { languageTrack: 'arabic' as const, system: 'general' as const };
                onUpdateStudent({ ...activeStudent, academicPath: { ...base, religiousEducation: choice } });
              }}
              onChooseStudyLanguage={choice => {
                if (!onUpdateStudent || isAdmin) return;
                const base = activeStudent.academicPath || { languageTrack: 'arabic' as const, system: 'general' as const };
                onUpdateStudent({ ...activeStudent, academicPath: { ...base, studyLanguage: choice } });
              }}
              readOnly={isAdmin}
              onQuizResult={onUpdateStudent && !isAdmin ? handleQuizResult : undefined}
              onQuizResults={onUpdateStudent && !isAdmin ? handleQuizResults : undefined}
              onMistakeOutcome={onUpdateStudent && !isAdmin ? handleMistakeOutcome : undefined}
              onFlashcardVerdict={onUpdateStudent && !isAdmin ? handleFlashcardVerdict : undefined}
              curriculum={curriculum}
              planSessions={plan?.sessions ?? []}
              today={today}
            />
          </React.Suspense>
        )}

        {activeSubTab === 'curriculum' && (
          <React.Suspense
            fallback={
              <p role="status" className="text-xs text-slate-500 px-1">
                {isArabic ? 'بنجهّز منهجك…' : 'Loading your curriculum…'}
              </p>
            }
          >
          <CurriculumScreen
            curriculum={curriculum}
            student={activeStudent}
            plan={plan}
            isArabic={isArabic}
            today={today}
            onRebuild={() => setShowBuilder(true)}
            onSaveLessonNotes={onUpdateStudent && !isAdmin ? handleSaveLessonNotes : undefined}
            onOpenLesson={session => {
              setExamSession(session);
              setActiveSubTab('questions');
            }}
          />
          </React.Suspense>
        )}

        {/* ---------- EXAM ---------- */}
        {activeSubTab === 'exam' && (
          <div className="space-y-4 flex flex-col min-h-[calc(100dvh-14rem)]">
            <div className="panel rounded-3xl border border-slate-200 p-5 space-y-4 flex-1">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Target aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
                {isArabic ? 'خطة الامتحان' : 'Exam plan'}
              </h2>

              {!plan ? (
                <div className="text-center py-6 space-y-3">
                  <p className="text-xs text-slate-500">{isArabic ? 'حدد امتحانك ووقتك اليومي عشان نحسب لك العد التنازلي والمراجعات.' : 'Set your exam and daily time to see the countdown and revisions.'}</p>
                  <button
                    onClick={() => setShowBuilder(true)}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold"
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
                          <div className="text-[11px] font-bold text-slate-900 break-words">{isArabic ? r.titleAr : r.title}</div>
                          <div className="text-[10px] text-slate-500 font-mono">{r.startDate} {isArabic ? '←' : '→'} {r.targetDate}</div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                          {isArabic
                            ? (r.status === 'Completed' ? 'خلصت' : r.status === 'In Progress' ? 'شغالة' : 'لسه')
                            : r.status}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setShowBuilder(true)}
                      className="min-h-[44px] py-2.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold"
                    >
                      {isArabic ? 'تعديل الجدول' : 'Adjust schedule'}
                    </button>
                    <button
                      onClick={() => setActiveSubTab('plan')}
                      className="min-h-[44px] py-2.5 rounded-xl bg-brand-blue text-white text-[11px] font-bold"
                    >
                      {isArabic ? 'جدول المذاكرة' : 'Study schedule'}
                    </button>
                  </div>

                  <div className="mt-auto pt-2 space-y-2 border-t border-slate-100">
                    <div className="text-[11px] font-bold text-slate-600">{isArabic ? 'الخطوة الجاية' : 'Next step'}</div>
                    <button
                      onClick={() => setActiveSubTab('questions')}
                      className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                    >
                      {isArabic ? 'روح للاختبار' : 'Go to the check'}
                    </button>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span className="min-w-0 truncate">
                        {isArabic ? 'آخر جولة مراجعة' : 'Last review round'}:{' '}
                        {plan.rounds.length === 0
                          ? (isArabic ? 'بدون' : 'None')
                          : (isArabic ? plan.rounds[plan.rounds.length - 1].titleAr : plan.rounds[plan.rounds.length - 1].title)}
                      </span>
                      <span className="shrink-0 font-bold text-slate-700">
                        {examDaysLeft} {isArabic ? 'يوم متبقي' : 'days left'}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ---------- SETTINGS ---------- */}
        {activeSubTab === 'settings' && onUpdateStudent && (
          <React.Suspense
            fallback={
              <p role="status" className="text-xs text-slate-500 px-1">
                {isArabic ? 'بنجهّز الإعدادات…' : 'Loading settings…'}
              </p>
            }
          >
          <StudentSettings
            student={student}
            isArabic={isArabic}
            onSave={(updated) => {
              onUpdateStudent(updated);
              flash(isArabic ? 'تم تحديث بياناتك.' : 'Profile updated.');
            }}
            onBack={() => setActiveSubTab('home')}
          />
          </React.Suspense>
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
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-50 hover:bg-slate-200 text-brand-blue-dark border border-brand-blue/40 text-[11px] font-bold flex items-center justify-center gap-1.5"
              >
                <KeyRound aria-hidden="true" className="w-3.5 h-3.5" />
                {isArabic ? 'تفعيل كود تجديد' : 'Redeem renewal code'}
              </button>
              <button
                onClick={openPlans}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-brand-blue/20 text-slate-900 border border-brand-blue/40 text-[11px] font-bold flex items-center justify-center gap-1.5"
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
        <React.Suspense fallback={null}>
          <PlansModal isArabic={isArabic} student={student} onClose={() => setShowPlans(false)} onGoToActivation={onGoToActivation} />
        </React.Suspense>
      )}

      {/* ============ First-run setup / rebuild schedule ============ */}
      {showBuilder && (
        <React.Suspense
          fallback={
            <p role="status" className="text-xs text-slate-500 px-4 py-6 text-center">
              {isArabic ? 'بنجهّز إعداد جدولك…' : 'Loading the setup…'}
            </p>
          }
        >
        <StudySetupWizard
          student={student}
          isArabic={isArabic}
          onRestart={plan ? () => setShowBuilder(false) : undefined}
          onFinish={handleSetupFinish}
          onGoToActivation={onGoToActivation}
        />
        </React.Suspense>
      )}

      <footer className="max-w-7xl mx-auto w-full text-center text-[11px] text-slate-500 py-4 border-t border-slate-200/60 mb-16 md:mb-0">
        © 2026 SSP • {isArabic ? 'جدولك مبني على منهج سنتك' : 'Your schedule is built on your year’s curriculum'}
      </footer>

    </div>
  );
};

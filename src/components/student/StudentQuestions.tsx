import React, { useEffect, useMemo, useState } from 'react';
import { FileText, GraduationCap, ListChecks, Lock, Printer, Search, Sparkles, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { loadBank, loadManifest } from '../../data/questions';
import { BANK_STALE_MS, MANIFEST_STALE_MS } from '../../lib/queryClient';
import { lessonForPagesIn, lessonsWithQuestions, lessonViews, visibleCounts, type BankMeta, type HiddenByLesson, type LessonView, type Manifest } from '../../lib/questionIndex';
import { isNonLessonLessonId } from '../../data/ministry/nonLessons';
import { banksForStudent, effectiveSubjectIds } from '../../lib/studentBanks';
import {
  bankBookName,
  isExternalBank,
  readSourceChoice,
  sourceChoiceLabel,
  writeSourceChoice,
  type SourceChoice
} from '../../lib/questionSource';
import { bookParts, subjectLabel, languageLabel } from '../../lib/subjects';
import { firstMissingQuestion, QUESTION_ERRORS, RELIGIOUS_EDUCATION_SUBJECT, STUDY_LANGUAGES } from '../../data/academicPath';
import type { AcademicPath, ReligiousEducation, Student, StudyLanguage, StudySession } from '../../types';
import { dirProps } from '../../lib/bidi';
import { useModalEscape } from '../../lib/useModalEscape';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { effectivePlan, isUnlimited, planDisplayName, planLimits } from '../../lib/plans';
import { examAllowance, lessonAttemptMode, limitNotice, questionAllowance, questionsAr, withExam, withQuestions, withQuizAttempt, type UsageCounters } from '../../lib/tierGates';
import { commitUsage, readUsage } from '../../lib/studentUsage';
import { LessonQuiz, type QuizMode } from './LessonQuiz';
import { PrintQuestionsSheet } from './PrintQuestionsSheet';
import { buildQuestionSheet, type QuestionSheet } from '../../lib/printableQuestions';
import { buildPrintSections } from '../../lib/printLessons';
import { loadPaperMap, paperStatus, papersFor, type PaperCoverage } from '../../lib/paperRevision';
import { ScopePracticeCard } from './ScopePracticeCard';
import { LazyCardBoundary, LazyCardFallback } from '../LazyCardFallback';
// كروت تقيلة في شاشة الأسئلة: chunks لوحدها بعد ما الشاشة ترسم،
// مش جوّه chunk الأسئلة نفسه. البحث وقائمة الدروس فضلوا ثابتين.
const MistakesPage = React.lazy(() =>
  import('./MistakesPage').then(m => ({ default: m.MistakesPage }))
);
const MistakeNotebookCard = React.lazy(() =>
  import('./MistakeNotebookCard').then(m => ({ default: m.MistakeNotebookCard }))
);
const FlashcardsCard = React.lazy(() =>
  import('./FlashcardsCard').then(m => ({ default: m.FlashcardsCard }))
);
const OfflinePackCard = React.lazy(() =>
  import('./OfflinePackCard').then(m => ({ default: m.OfflinePackCard }))
);
const ExamSimulationCard = React.lazy(() =>
  import('./ExamSimulationCard').then(m => ({ default: m.ExamSimulationCard }))
);
import type { SimulationLessonResult } from '../../lib/examSimulation';
import { END_OF_SESSION_QUIZ_QUESTIONS, weakLessons, weaknessAudience } from '../../lib/lessonWeakness';
import type { FlashcardVerdict } from '../../lib/flashcards';
import { cairoTodayIso } from '../../lib/examCountdown';
import { fetchBookReviews } from '../../lib/questionReviews';
import { applyReviews } from '../../lib/reviewMerge';
import { LimitNotice } from './LimitNotice';
import type { StageCurriculum } from '../../data/curriculum';
import {
  buildLessonSearchIndex,
  searchLessonIndex,
  MIN_LESSON_SEARCH_LENGTH,
  type LessonSearchResult
} from '../../lib/lessonSearch';
import { formatDateAr } from '../../lib/planEngine';
const BookAssistantPanel = React.lazy(() =>
  import('./BookAssistantPanel').then(m => ({ default: m.BookAssistantPanel }))
);

interface Props {
  isArabic: boolean;
  stageId?: string;
  /** الأسئلة المشالة مجمّعة لكل درس — العداد بيتقرا من المانيفست من غير تحميل بنك */
  hiddenByLesson?: HiddenByLesson;
  /** جلسات النهاردة: بنستخدمها نطلّع الدرس من نطاق الصفحات، مش بجدول ربط ثابت */
  todaySessions?: StudySession[];
  /** جلسة الطالب قال عليها «فهمت»: بنفتح اختبار سريع لدرسها (٥ أسئلة) على طول */
  openSession?: StudySession | null;
  /** بعد ما نفتح الامتحان مرة، بنبلّغ الأب عشان ما يتفتحش تاني لوحده */
  onSessionOpened?: () => void;
  /** مادة التربية الدينية اللي الطالب اختارها — بنوك الدين بتتفلتر عليها */
  religiousEducation?: ReligiousEducation | null;
  /** مسار الطالب (نظام/لغة تانية/بكالوريا/دين) — بيتفلتر بيه مع المواد */
  academicPath?: AcademicPath | null;
  /** المواد اللي الطالب اختار يذاكرها (`studyProfile.subjectIds`). فاضية = كل مواد المرحلة */
  subjectIds?: string[];
  /** يفتح صفحة المسار لما الطالب يكمّله (الحساب القديم اللي من غير مسار) */
  onCompletePath?: () => void;
  /** الحفظ لما الطالب يختار التربية الدينية أول مرة (من غير ما يروح للإعدادات) */
  onChooseReligiousEducation?: (choice: ReligiousEducation) => void;
  /**
   * طالب «لغات» اللي لسه ما حددش لغة دراسته: بنسأله هنا مرة واحدة ونحفظ
   * اختياره على طول (آدم ٢٣/١٢: «لو مختار لغات يختار اللغة الأولى»).
   */
  onChooseStudyLanguage?: (choice: StudyLanguage) => void;
  /** نتيجة اختبار درس بعد التصحيح: بتترفع لملف الطالب وتتقري منها تقارير ولي الأمر ودفتر الأخطاء */
  onQuizResult?: (result: {
    lessonId: string;
    /** هوية درس المنهج لو الاختبار اتفتح من جلسة في الخطة */
    curriculumLessonId?: string;
    lessonTitle: string;
    correct: number;
    total: number;
    /** مفتاح مادة الكتاب اللي جه منه الاختبار، لدفتر الأخطاء */
    subject?: string;
    /** نتيجة كل سؤال اتصحح، عشان الغلط يدخل دفتر الأخطاء */
    outcomes?: Array<{
      questionId: string;
      prompt: string;
      format: 'mcq' | 'blank';
      options?: string[];
      answer: string;
      correct: boolean;
    }>;
  }) => void;
  /**
   * نتائج محاكاة الامتحان: نتيجة لكل درس في تحديث واحد، عشان الضعف
   * ودفتر الأخطاء ياخدوا كل درس بحقه من غير ما نتيجة تمسح التانية.
   */
  onQuizResults?: (results: SimulationLessonResult[]) => void;
  /** نتيجة إعادة محاولة سؤال من دفتر الأخطاء */
  onMistakeOutcome?: (questionId: string, correct: boolean) => void;
  /** حكم بطاقة مراجعة بعد قلبها: «لسه بتعلّمها» بتقرّب معاد السؤال في الدفتر */
  onFlashcardVerdict?: (questionId: string, verdict: FlashcardVerdict) => void;
  /** الطالب نفسه: منه بتتجاب الباقة وعدّاداتها (حد الأسئلة وحد الامتحانات) */
  student?: Student | null;
  /** فتح قائمة الباقات من رسالة الحد. لو مش موجود مفيش زرار */
  onSeePlans?: () => void;
  /** يفتح معالج الخطة على خطوة المواد لما الطالب مااختارش مواده بعد */
  onChooseSubjects?: () => void;
  /** منهج مرحلة الطالب لبحث الدروس؛ غيابه بيخلي البحث في البنك بس */
  curriculum?: StageCurriculum | null;
  /** جلسات الخطة كلها لحالة كل نتيجة بحث (خلص/النهاردة/جاي/فات) */
  planSessions?: StudySession[];
  /** النهاردة YYYY-MM-DD بتوقيت الطالب لحالة نتائج البحث */
  today?: string;
  /** معاينة أدمن: الشاشة للعرض بس، عدّادات الباقة ما بتتحسبش على الطالب */
  readOnly?: boolean;
}

/** اختيارات فتح درس: اختبار سريع بعد جلسة، وهوية درس منهج الجلسة لو معروفة */
interface OpenOpts {
  sessionQuiz?: boolean;
  curriculumLessonId?: string;
}

/** محاولة مفتوحة: الدرس + وضعها + حد الأسئلة اللي اتحدد وقت الفتح */
interface OpenAttempt {
  meta: BankMeta;
  lesson: LessonView;
  /** هوية درس المنهج للجلسة اللي جه منها الاختبار — بترجع مع النتيجة */
  curriculumLessonId?: string;
  mode: QuizMode;
  maxQuestions: number;
  notice: string | null;
  /**
   * سطر «بتشوف أول N من M عشان حد الباقة» بيظهر بس لما حد الباقة هو اللي قصّ
   * فعلًا. في الاختبار السريع القصّ من عندنا (٥ أسئلة)، فالسطر ده بيبقى كذب.
   */
  showPlanCapNote: boolean;
}

/**
 * صفحة «أسئلتي» للطالب: الدروس اللي عندها أسئلة، والدرس اللي جاي من جلسة
 * النهاردة بيتحدد بتقاطع الصفحات مع الكتاب.
 *
 * القايمة والعدادات بتتقري من فهرس البنوك (٢٦٠ كيلو). البنك نفسه (ممكن يوصل
 * ٢.٨ ميجا) بيتحمّل لما الطالب يفتح درس، وبنك واحد بس.
 */
/** جمع عربي مبسّط للعدّاد: سؤال / سؤالان / أسئلة */
const qWord = (n: number): string => (n === 1 ? 'سؤال' : n === 2 ? 'سؤالان' : 'أسئلة');

/** ترتيب بار المصادر: «الكل» الأول عشان الشاشة تفضل زي الأول لمن مش عايز يختار */
const SOURCE_CHOICES: SourceChoice[] = ['all', 'ministry', 'external', 'generated'];

export const StudentQuestions: React.FC<Props> = ({
  isArabic,
  stageId,
  hiddenByLesson,
  todaySessions = [],
  openSession = null,
  onSessionOpened,
  religiousEducation = null,
  onChooseReligiousEducation,
  onChooseStudyLanguage,
  academicPath = null,
  subjectIds = [],
  onCompletePath,
  onQuizResult,
  onQuizResults,
  onMistakeOutcome,
  onFlashcardVerdict,
  student = null,
  onSeePlans,
  onChooseSubjects,
  curriculum = null,
  planSessions = [],
  today,
  readOnly = false
}) => {
  // فهرس البنوك: استعلام واحد بيتشارك، وملف ثابت فمش محتاج يتجاب تاني كل مرة
  const manifestQuery = useQuery({
    queryKey: ['question-manifest'],
    queryFn: loadManifest,
    staleTime: MANIFEST_STALE_MS
  });
  const manifest: Manifest | null = manifestQuery.data ?? null;

  // خريطة الأوراق: صف الورقة في البنك مش درس، فبيتقفل بسبب لحد ما دروسه تخلص
  // (شوف paperRevision.ts). المرحلة اللي مش في الخريطة ما بتتأثرش بحاجة.
  const paperMapQuery = useQuery({
    queryKey: ['paper-map'],
    queryFn: loadPaperMap,
    staleTime: MANIFEST_STALE_MS
  });
  const paperByLesson = useMemo(() => {
    const out = new Map<string, PaperCoverage>();
    const map = paperMapQuery.data;
    if (!map) return out;
    for (const paper of papersFor(map, { stageId })) out.set(paper.paperId, paper);
    return out;
  }, [paperMapQuery.data, stageId]);
  const completedLessonIds = useMemo(
    () => new Set(planSessions.filter(session => session.isCompleted && session.lessonId).map(session => session.lessonId!)),
    [planSessions]
  );

  // الباقة الفعلية وحدودها: بيتحسبوا قبل فلتر المواد، لأن حد المواد في الباقة
  // هو اللي بيقصّ المواد اللي الطالب اختارها (مجاني مادتين، شاطر ٤، دحيح وبطل
  // من غير حد). اشتراك خلص أو تجربة انتهت بيرجّعوا لـ«مجاني» بنفس القص ده.
  const plan = effectivePlan(student ?? {}, Date.now());
  const limits = planLimits(student ?? {}, Date.now());
  // مواد الطالب: اختياره بس، مقصوص على حد باقته. ترتيب الاختيار هو اللي بيحدد
  // مين يفضل، زي `clampSubjects` في معالج الخطة بالظبط.
  const chosenSubjectIds = useMemo(
    () => effectiveSubjectIds(subjectIds, limits.maxSubjects),
    [subjectIds, limits.maxSubjects]
  );
  const clampedSubjects = chosenSubjectIds.length < subjectIds.length;

  // الفلترة كلها في مكان واحد (`banksForStudent`): المرحلة + المسار + المواد اللي
  // الطالب اختارها. الشاشة ما بتفلترش لوحدها عشان الريأكت والنيكست ما يختلفوش.
  const metas = useMemo(
    () =>
      manifest
        ? banksForStudent(manifest.banks, {
            stageId,
            system: academicPath?.system ?? null,
            languageTrack: academicPath?.languageTrack ?? null,
            studyLanguage: academicPath?.studyLanguage ?? null,
            secondLanguage: academicPath?.secondLanguage ?? null,
            bacTrack: academicPath?.bacTrack ?? null,
            religiousEducation: academicPath?.religiousEducation ?? religiousEducation,
            subjectIds: chosenSubjectIds,
            maxSubjects: limits.maxSubjects
          })
        : [],
    [manifest, stageId, academicPath, religiousEducation, chosenSubjectIds, limits.maxSubjects]
  );
  // المسار الناقص: من غيره الفلتر بيقع على «عام» (شوف banksForStudent)، فالطالب
  // لازم يعرف إنه بيشوف مواد النظام العام لحد ما يكمّل مساره.
  const missingPath = useMemo(() => firstMissingQuestion(stageId, academicPath ?? {}), [stageId, academicPath]);

  // بحث الدرس: الفهرس بيتبني بس لما الطالب يكتب حرفين فعلًا، وبيفضل
  // متخزن طول ما المنهج والبنوك ما اتغيروش، فكل حرف بعد كده بحث في
  // الذاكرة بس. مصدره المنهج ومانيفست البنوك، مش البنوك نفسها.
  const [searchQuery, setSearchQuery] = useState('');
  const searchActive = searchQuery.trim().length >= MIN_LESSON_SEARCH_LENGTH;
  // مساعد الكتاب بيشارك نفس فهرس بحث الدروس، وبيتبني بس لما الطالب
  // يلمس المساعد أو يكتب في البحث، مش مع فتح الشاشة
  const [assistantActive, setAssistantActive] = useState(false);
  const [mistakesPageOpen, setMistakesPageOpen] = useState(false);
  const subjectIdsKey = chosenSubjectIds.join('|');
  const searchIndex = useMemo(
    () =>
      searchActive || assistantActive
        ? buildLessonSearchIndex({
            curriculum,
            metas,
            hiddenByLesson,
            filter: {
              stageId,
              system: academicPath?.system ?? null,
              languageTrack: academicPath?.languageTrack ?? null,
              studyLanguage: academicPath?.studyLanguage ?? null,
              secondLanguage: academicPath?.secondLanguage ?? null,
              bacTrack: academicPath?.bacTrack ?? null,
              religiousEducation: academicPath?.religiousEducation ?? religiousEducation,
              subjectIds: chosenSubjectIds
            }
          })
        : null,
    // subjectIdsKey بدل المصفوفة: هويتها بتتغير كل رندر لو فاضية
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searchActive, assistantActive, curriculum, metas, hiddenByLesson, stageId, academicPath, religiousEducation, subjectIdsKey]
  );
  const searchResults = useMemo(
    () =>
      searchIndex
        ? searchLessonIndex(searchIndex, searchQuery, { sessions: planSessions, today })
        : [],
    [searchIndex, searchQuery, planSessions, today]
  );
  // نتيجة البحث شايلة هوية درس البنك بس؛ الدرس نفسه بيتجاب من المانيفست
  // وقت العرض عشان الفتح يمشي بنفس بوابات الكويز الموجودة
  const bankLessonById = useMemo(() => {
    const map = new Map<string, { meta: BankMeta; lesson: LessonView }>();
    if (!searchResults.some(result => result.bankLessonId)) return map;
    for (const meta of metas) {
      for (const lesson of lessonViews(meta)) {
        // صف مسجّل «مش درس» مابيتفتحش ولا من البحث
        if (isNonLessonLessonId(lesson.lessonId)) continue;
        map.set(lesson.lessonId, { meta, lesson });
      }
    }
    return map;
  }, [metas, searchResults]);

  const [open, setOpen] = useState<OpenAttempt | null>(null);
  // مصدر الأسئلة اللي الطالب اختاره من البار: آدم ٢٤/١٢ عايزه يختار يحل منين،
  // و٢٦/١٢ عايز الاختيار يفضل محفوظ، فبيتقرا من التخزين أول ما الشاشة تفتح
  // وبيتكتب عليه كل ما يتغيّر.
  const [sourceChoice, setSourceChoice] = useState<SourceChoice>(readSourceChoice);
  React.useEffect(() => {
    writeSourceChoice(sourceChoice);
  }, [sourceChoice]);
  // كل اختيار في البار بياخد بنوكه ودروسه: «كتاب الوزارة» بنوك الوزارة،
  // «كتب خارجية» بنوك `ext`/`ext-<كتاب>`، «مولدة» الدروس اللي فيها أسئلة مولّدة
  // في أي بنك، و«الكل» زي الشاشة الأول بالظبط.
  const sourceMetas = useMemo(() => {
    if (sourceChoice === 'ministry') return metas.filter(meta => !isExternalBank(meta.bookKey));
    if (sourceChoice === 'external') return metas.filter(meta => isExternalBank(meta.bookKey));
    return metas;
  }, [metas, sourceChoice]);
  const lessonInSource = React.useCallback(
    (lesson: LessonView): boolean => {
      if (sourceChoice === 'generated') return lesson.authored > 0;
      if (sourceChoice === 'ministry' || sourceChoice === 'external') return lesson.printed > 0;
      return true;
    },
    [sourceChoice]
  );
  /** عدّاد الدروس لكل اختيار: أرقام المانيفست، عشان الطالب يعرف فيه إيه قبل ما يدوس */
  const sourceCounts = useMemo(() => {
    const out: Record<SourceChoice, number> = { all: 0, ministry: 0, external: 0, generated: 0 };
    for (const meta of metas) {
      const external = isExternalBank(meta.bookKey);
      for (const lesson of lessonViews(meta)) {
        if (lesson.total === 0 || isNonLessonLessonId(lesson.lessonId)) continue;
        out.all += 1;
        if (external) out.external += 1;
        else out.ministry += 1;
        if (lesson.authored > 0) out.generated += 1;
      }
    }
    return out;
  }, [metas]);
  // طباعة من القايمة: الطلب بيستنى البنك يتحمّل (نفس البنك المدموج بتعديلات المدرسين
  // اللي الكويز بيفتحه)، وبعدين الورقة بتتبني وبتتفتح نافذة الطباعة
  const [printReq, setPrintReq] = useState<{ meta: BankMeta; lessons: LessonView[]; title: string } | null>(null);
  const [printJob, setPrintJob] = useState<{ id: number; sheet: QuestionSheet; title: string } | null>(null);
  const printSeq = React.useRef(0);
  const openKey = open?.meta.bookKey ?? printReq?.meta.bookKey ?? null;
  const close = React.useCallback(() => setOpen(null), []);
  useModalEscape(open !== null, close);

  // عدّادات الباقة: اللي على السيرفر + اللي على الجهاز، بعد تصفير اللي فاتح فترته.
  // الحالة محلية عشان السطر يتحدّث على طول بعد ما الأسئلة تتقدّم، والسيرفر بيفضل المصدر.
  const [usage, setUsage] = useState<UsageCounters>(() => readUsage(student?.id, student?.usage, new Date()));
  useEffect(() => {
    setUsage(readUsage(student?.id, student?.usage, new Date()));
  }, [student?.id, student?.usage]);
  /** رسالة الحد اللي منعت فتح الدرس (بدل ما الدرس يتفتح من غير أي تفسير) */
  const [blocked, setBlocked] = useState<string | null>(null);
  /**
   * الطالب قال «فهمت» بس درس جلسته مالوش أسئلة جاهزة: بنقوله صراحة بدل ما
   * نسيبه في صفحة الأسئلة من غير تفسير، ومش بنخترع أسئلة من عندنا.
   */
  const [sessionQuizMiss, setSessionQuizMiss] = useState<string | null>(null);

  /**
   * سطر صغير بيقول للطالب الباقي من حدوده قبل ما يخبط فيها. بيظهر بس للباقة اللي
   * عندها حد فعلاً، وأرقامه من نفس العدّادات اللي البوابة بتقرا منها.
   */
  const allowanceLine = useMemo(() => {
    const parts: string[] = [];
    if (Number.isFinite(limits.maxQuestionsPerDay)) {
      const left = Math.max(0, limits.maxQuestionsPerDay - usage.qCount);
      parts.push(
        left === 0
          ? (isArabic ? 'مفيش أسئلة فاضلة النهاردة' : 'no questions left today')
          : (isArabic ? `باقي ${questionsAr(left)} النهاردة` : `${left} questions left today`)
      );
    }
    const noExams = limits.maxExamsPerMonth === 0 && limits.maxExamsPerWeek === 0;
    const perWeek = Number.isFinite(limits.maxExamsPerWeek);
    if (!noExams && perWeek) {
      const left = Math.max(0, limits.maxExamsPerWeek - usage.examWeekCount);
      parts.push(
        left === 0
          ? (isArabic ? 'مفيش امتحانات فاضلة الأسبوع ده' : 'no exams left this week')
          : (isArabic ? `باقي ${left} امتحان الأسبوع ده` : `${left} exams left this week`)
      );
    } else if (!noExams && Number.isFinite(limits.maxExamsPerMonth)) {
      const left = Math.max(0, limits.maxExamsPerMonth - usage.examMonthCount);
      parts.push(
        left === 0
          ? (isArabic ? 'مفيش امتحانات فاضلة الشهر ده' : 'no exams left this month')
          : (isArabic ? `باقي ${left} امتحان الشهر ده` : `${left} exams left this month`)
      );
    }
    return parts.join(' · ');
  }, [limits, usage, isArabic]);

  /**
   * فتح درس: بوابة الأسئلة الأول (كام سؤال ينفع يتقدّم)، وبعدها بوابة الامتحان.
   * البوابتين بيتفحصوا هنا مرة واحدة وقت الفتح، ومفيش أي فحص بعد كده جوه الكويز:
   * المحاولة اللي بدأت في الحدود بتخلص مهما حصل.
   */
  const requestOpen = (meta: BankMeta, lesson: LessonView, opts?: OpenOpts) => {
    // حارس الصفوف اللي مش دروس: رابط قديم، أو جلسة محفوظة في خطة قديمة، أو
    // نتيجة بحث لصفحة فهرس/أهداف/جدول متابعة. مابنفتحش صفحة درس فاضية —
    // بنقول للطالب إن الصفحة دي مش درس ونرجّعه لقايمة دروسه.
    if (isNonLessonLessonId(lesson.lessonId)) {
      setOpen(null);
      setBlocked(
        isArabic
          ? `«${lesson.title}» مش درس: دي صفحة فهرس أو أهداف أو جدول متابعة أو نموذج إجابة في الكتاب، فمفيش عليها أسئلة. اختار درس من قايمة دروسك.`
          : `“${lesson.title}” is not a lesson: it is a contents, objectives, tracking or answer-key page in the book, so it has no questions. Pick a lesson from your lesson list.`
      );
      return;
    }
    const now = new Date();
    const current = readUsage(student?.id, student?.usage, now);
    const counts = visibleCounts(lesson, hiddenByLesson);
    const total = counts.graded + counts.reviewed;
    const questions = questionAllowance(limits, current, total, now);
    if (questions.allowed === 0) {
      setOpen(null);
      setBlocked(limitNotice(plan, questions.reason, isArabic, now));
      return;
    }
    const exams = examAllowance(limits, current, now);
    const attemptMode = lessonAttemptMode(exams);
    // الاختبار السريع بعد الجلسة: نفس بوابات الباقة بالظبط، وفوقها سقف ٥ أسئلة
    const sessionCap = opts?.sessionQuiz ? END_OF_SESSION_QUIZ_QUESTIONS : Infinity;
    const sessionNote = opts?.sessionQuiz
      ? isArabic
        ? `اختبار سريع بعد الجلسة: لحد ${END_OF_SESSION_QUIZ_QUESTIONS} أسئلة بس، عشان نعرف فهمت الدرس ولا لسه محتاج شغل.`
        : `Quick end-of-session quiz: up to ${END_OF_SESSION_QUIZ_QUESTIONS} questions, to see whether the lesson landed.`
      : null;
    // الباقة اللي مفيهاش امتحانات: التدريب مصحّح، فنقولها صراحة بدل رسالة
    // «من غير امتحانات» اللي بتتكلم عن المراجعة
    const practiceNote =
      attemptMode === 'practice'
        ? isArabic
          ? 'تدريب الدرس بيتصحح: كل إجابة بتتعرف صح ولا غلط، والغلط بيتحفظ في دفتر الأخطاء. الامتحانات الكاملة في الباقات المدفوعة.'
          : 'Lesson practice is marked: every answer is checked, and mistakes go to your mistake notebook. Full exams come with the paid plans.'
        : null;
    setBlocked(null);
    setSessionQuizMiss(null);
    setOpen({
      meta,
      lesson,
      ...(opts?.curriculumLessonId ? { curriculumLessonId: opts.curriculumLessonId } : {}),
      mode: attemptMode,
      maxQuestions: Math.min(questions.allowed, sessionCap),
      notice:
        [
          sessionNote,
          practiceNote,
          attemptMode === 'review' ? limitNotice(plan, exams.reason, isArabic, now) : null
        ]
          .filter(Boolean)
          .join(' ') || null,
      showPlanCapNote: questions.allowed <= sessionCap
    });
  };

  /**
   * الأسئلة اتقدّمت فعلاً: العدّاد بيزيد مرة واحدة للمحاولة (مش مع كل سؤال)،
   * والامتحان بيتحسب مرة واحدة وقت البدء. الكتابة فاشلة ما بتوقفش الكويز.
   */
  const handleServed = (count: number) => {
    if (!open || !student?.id) return;
    const now = new Date();
    const base = readUsage(student.id, student.usage, now);
    const next = withQuizAttempt(base, count, open.mode, now);
    setUsage(next);
    if (!readOnly) void commitUsage(student.id, next, now);
  };

  /**
   * «تدريب شامل» بدأ: نفس حساب كويز الدرس بالظبط. امتحان واحد على حد
   * الامتحانات، وأسئلته على حد اليوم. وضع المراجعة (الباقة اللي من غير
   * امتحانات) بيحسب الأسئلة بس، زي محاكاة الامتحان بالحرف.
   */
  const handleScopeBegin = (count: number, mode: 'exam' | 'practice' | 'review') => {
    if (!student?.id) return;
    const now = new Date();
    const base = readUsage(student.id, student.usage, now);
    const next = withQuizAttempt(base, count, mode, now);
    setUsage(next);
    if (!readOnly) void commitUsage(student.id, next, now);
  };

  /**
   * محاكاة الامتحان بدأت والأسئلة اتعرضت: امتحان واحد وأسئلتها
   * بيتحسبوا على الباقة مرة واحدة، نفس حساب امتحان الدرس بالظبط.
   */
  const handleSimulationBegin = (count: number) => {
    if (!student?.id) return;
    const now = new Date();
    const base = readUsage(student.id, student.usage, now);
    const next = withExam(withQuestions(base, count, now), now);
    setUsage(next);
    if (!readOnly) void commitUsage(student.id, next, now);
  };

  // التربية الدينية: لو الطالب مااختارش، أول ما يفتح درس دين بنسأله يختار
  // (من غير ما نستنتج حاجة من الاسم، ومن غير ما نخزّن افتراضي).
  const [askReligion, setAskReligion] = useState<{ meta: BankMeta; lesson: LessonView; sessionQuiz?: boolean; curriculumLessonId?: string } | null>(null);
  const askRef = useDialogFocus<HTMLDivElement>(askReligion !== null);
  const closeAsk = React.useCallback(() => setAskReligion(null), []);
  useModalEscape(askReligion !== null, closeAsk);
  const openLesson = (meta: BankMeta, lesson: LessonView, opts?: OpenOpts) => {
    const subject = meta.bookKey.split('|')[2] || '';
    if (!religiousEducation && subject.startsWith('religion-') && onChooseReligiousEducation) {
      setAskReligion({ meta, lesson, sessionQuiz: opts?.sessionQuiz, curriculumLessonId: opts?.curriculumLessonId });
      return;
    }
    requestOpen(meta, lesson, opts);
  };

  // بنك الدرس: مفتاحه الـbookKey، والرجوع لدرس مقروء بيرجع من الكاش على طول
  const bankQuery = useQuery({
    queryKey: ['question-bank', openKey],
    queryFn: () => loadBank(openKey as string),
    enabled: openKey !== null,
    staleTime: BANK_STALE_MS
  });
  // تعديلات المدرسين على نفس الكتاب: بتتقرا مع البنك وبتتطبّق عليه قبل العرض
  const reviewsQuery = useQuery({
    queryKey: ['book-reviews', openKey],
    queryFn: () => fetchBookReviews(openKey as string),
    enabled: openKey !== null,
    staleTime: BANK_STALE_MS
  });
  const rawBank = openKey ? bankQuery.data ?? null : null;
  const bank = useMemo(
    () => (rawBank ? applyReviews(rawBank, reviewsQuery.data ?? []) : null),
    [rawBank, reviewsQuery.data]
  );
  const loadingRef = useDialogFocus<HTMLDivElement>(open !== null && !bank);

  /**
   * طلب طباعة درس أو مادة. الطباعة بتتحسب «أسئلة اتقدّمت» على حد اليوم زي فتح
   * الكويز، فمفيش باقة بتطبع أكتر من حدها. حد اليوم الخالص بيوقف الطلب هنا.
   */
  const requestPrint = (meta: BankMeta, lessons: LessonView[], title: string) => {
    const now = new Date();
    const current = readUsage(student?.id, student?.usage, now);
    const allowance = questionAllowance(limits, current, Number.MAX_SAFE_INTEGER, now);
    if (allowance.dailyLeft <= 0) {
      setBlocked(limitNotice(plan, 'daily-cap', isArabic, now));
      return;
    }
    setBlocked(null);
    setPrintReq({ meta, lessons, title });
  };

  React.useEffect(() => {
    if (!printReq || !bank || bank.bookKey !== printReq.meta.bookKey) return;
    const now = new Date();
    const base = readUsage(student?.id, student?.usage, now);
    const dailyLeft = questionAllowance(limits, base, Number.MAX_SAFE_INTEGER, now).dailyLeft;
    const built = buildPrintSections(
      bank,
      printReq.lessons.map(l => ({ lessonId: l.lessonId, title: l.title })),
      {
        isArabic,
        onlySource: sourceChoice === 'generated' ? 'authored' : sourceChoice === 'all' ? undefined : 'printed',
        seedBase: `${student?.id ?? 'guest'}|${today ?? cairoTodayIso()}`,
        perLessonCap: limits.maxQuestionsPerLesson,
        dailyLeft
      }
    );
    const title = printReq.title;
    setPrintReq(null);
    if (built.served === 0) {
      setBlocked(
        isArabic
          ? 'مفيش أسئلة تتطبع هنا دلوقتي: إما المصدر المختار فاضي أو حد اليوم خلص.'
          : 'Nothing to print here right now: the chosen source is empty or today’s limit is used up.'
      );
      return;
    }
    // الطباعة بتتحسب على حد اليوم بالعدد اللي دخل الورقة فعلاً
    if (student?.id) {
      const next = withQuestions(base, built.served, now);
      setUsage(next);
      if (!readOnly) void commitUsage(student.id, next, now);
    }
    printSeq.current += 1;
    setPrintJob({ id: printSeq.current, sheet: buildQuestionSheet(built.sections, built.lessonTotal), title });
    // البنك بيتحمّل بالـprintReq بس، فباقي القيم دي ثابتة جوه الدورة
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printReq, bank]);

  const fromSessions = useMemo(() => {
    const found: Array<{ lesson: LessonView; meta: BankMeta; curriculumLessonId?: string }> = [];
    for (const meta of metas) {
      for (const session of todaySessions) {
        const lesson = lessonForPagesIn(meta, session.pageFrom, session.pageTo);
        if (!lesson) continue;
        if (visibleCounts(lesson, hiddenByLesson).total === 0) continue;
        if (!found.some(f => f.lesson.lessonId === lesson.lessonId)) {
          found.push({ lesson, meta, curriculumLessonId: session.lessonId });
        }
      }
    }
    return found;
  }, [metas, todaySessions, hiddenByLesson]);

  // «فهمت» في كارت التركيز أو من مهام النهاردة: بنفتح اختبار سريع لدرس الجلسة
  // على طول. لو الدرس مالوش أسئلة جاهزة بنقول كده صراحة، مش بنسكت.
  const openedFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!openSession || !manifest) return;
    if (openedFor.current === openSession.id) return;
    for (const meta of metas) {
      const lesson = lessonForPagesIn(meta, openSession.pageFrom, openSession.pageTo);
      if (!lesson) continue;
      if (visibleCounts(lesson, hiddenByLesson).total === 0) continue;
      openedFor.current = openSession.id;
      openLesson(meta, lesson, { sessionQuiz: true, curriculumLessonId: openSession.lessonId });
      onSessionOpened?.();
      return;
    }
    openedFor.current = openSession.id;
    setSessionQuizMiss(isArabic ? openSession.titleAr : openSession.title);
    onSessionOpened?.();
    // openLesson بتتغيّر كل رندر، والحارس اللي فوق بيمنع التكرار
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSession, manifest, metas, hiddenByLesson, onSessionOpened, isArabic]);

  const sessionQuizMissBanner = sessionQuizMiss ? (
    <div className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
      <span role="status" className="flex-1 min-w-0 break-words">
        {isArabic
          ? `جلستك اتسجلت. بس لسه مفيش أسئلة جاهزة لدرس «${sessionQuizMiss}»، فمش هنعمل اختبار من عندنا. أول ما أسئلته تجهز هتظهر هنا.`
          : `Your session is recorded. There are no ready questions for “${sessionQuizMiss}” yet, so we will not invent a quiz. They will show here once ready.`}
      </span>
      <button
        type="button"
        onClick={() => setSessionQuizMiss(null)}
        aria-label={isArabic ? 'اقفل' : 'Close'}
        className="min-h-[44px] min-w-[44px] -my-1 inline-flex items-center justify-center rounded-xl text-amber-800"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  // دفتر الأخطاء ما بيحتاجش فهرس الأسئلة: بيبان حتى لو الفهرس ما نزلش
  const mistakeNotebook = (
    <React.Suspense
      fallback={
        <LazyCardFallback isArabic={isArabic} labelAr="دفتر أخطائك" labelEn="your mistake notebook" />
      }
    >
    <MistakeNotebookCard
      mistakes={student?.mistakeNotebook}
      isArabic={isArabic}
      today={cairoTodayIso()}
      guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
      hasPastQuizzes={(student?.quizResults?.length ?? 0) > 0}
      onOutcome={onMistakeOutcome}
      onOpenAll={() => setMistakesPageOpen(true)}
    />
    </React.Suspense>
  );

  // بطاقات المراجعة من نفس دفتر الأخطاء، فبتظهر معاه في كل الحالات.
  // دروس الضعف بتتبعت بس لما تفاصيلها من حق الطالب نفسه (نفس بوابة
  // حزمة الأوفلاين)، والمكتبة بتحجبها تاني لو وصلت في حالة ولي الأمر.
  const flashcards = (
    <LazyCardBoundary isArabic={isArabic} labelAr="بطاقات مراجعتك" labelEn="Your review flashcards">
    <React.Suspense
      fallback={
        <LazyCardFallback isArabic={isArabic} labelAr="بطاقات مراجعتك" labelEn="your review flashcards" />
      }
    >
    <FlashcardsCard
      mistakes={student?.mistakeNotebook}
      isArabic={isArabic}
      today={cairoTodayIso()}
      guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
      weakLessonIds={
        weaknessAudience(student) === 'student'
          ? weakLessons(student?.quizResults).map(lesson => lesson.lessonId)
          : undefined
      }
      onVerdict={onFlashcardVerdict}
    />
    </React.Suspense>
    </LazyCardBoundary>
  );

  // بحث الدرس بيظهر في كل حالات الشاشة: حتى لو فهرس الأسئلة لسه
  // بيتحمّل أو ما نزلش، دروس المنهج وحالتها في الخطة قابلة للبحث،
  // وعدّادات الأسئلة بتظهر لما المانيفست يوصل. مفيش درجات في النتائج.
  const planStatusLabel = (result: LessonSearchResult): string => {
    const date = result.planDate
      ? isArabic
        ? formatDateAr(result.planDate)
        : result.planDate
      : '';
    switch (result.planStatus) {
      case 'done':
        return isArabic ? `خلصته${date ? ` · ${date}` : ''}` : `Done${date ? ` · ${date}` : ''}`;
      case 'today':
        return isArabic ? 'النهاردة في خطتك' : 'In your plan today';
      case 'overdue':
        return isArabic ? `فات معاده في الخطة${date ? ` · ${date}` : ''}` : `Overdue in your plan${date ? ` · ${date}` : ''}`;
      case 'upcoming':
        return isArabic ? `جاي في خطتك${date ? ` · ${date}` : ''}` : `Coming in your plan${date ? ` · ${date}` : ''}`;
      default:
        return isArabic ? 'مش في خطتك' : 'Not in your plan';
    }
  };
  const planStatusClass = (result: LessonSearchResult): string =>
    result.planStatus === 'done'
      ? 'border-emerald-300/50 bg-emerald-50 text-emerald-800'
      : result.planStatus === 'today'
        ? 'border-brand-blue/40 bg-brand-blue/10 text-brand-blue-dark'
        : result.planStatus === 'overdue'
          ? 'border-amber-300/60 bg-amber-50 text-amber-900'
          : 'border-slate-200 bg-slate-50 text-slate-600';
  const searchStatusText = !searchQuery.trim()
    ? isArabic
      ? 'دوّر باسم الدرس أو الباب، وهنقولك مكانه في خطتك وعنده أسئلة ولا لسه.'
      : 'Search by lesson or topic name to see its place in your plan and whether it has questions yet.'
    : !searchActive
      ? isArabic
        ? 'اكتب حرفين على الأقل عشان ندوّر.'
        : 'Type at least two characters to search.'
      : searchResults.length > 0
        ? isArabic
          ? `لقينا ${searchResults.length} ${searchResults.length === 1 ? 'نتيجة' : searchResults.length === 2 ? 'نتيجتين' : 'نتائج'}${searchResults.length >= 20 ? '، ودي أول 20 بس، ضيّق البحث لو درسك مش فيهم' : ''}.`
          : `Found ${searchResults.length} ${searchResults.length === 1 ? 'result' : 'results'}${searchResults.length >= 20 ? ', showing the first 20 only, narrow the search if your lesson is not here' : ''}.`
        : isArabic
          ? 'مفيش درس مطابق في منهجك وبنك أسئلتك. جرّب كلمة من اسم الدرس أو الباب.'
          : 'No matching lesson in your curriculum or question bank. Try a word from the lesson or topic name.';
  const lessonSearch = (
    <section aria-label={isArabic ? 'بحث عن درس' : 'Lesson search'} className="space-y-2">
      <div className="relative">
        <Search
          aria-hidden="true"
          className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3"
        />
        <input
          id="lesson-search"
          type="search"
          value={searchQuery}
          onChange={event => setSearchQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Escape' && searchQuery) setSearchQuery('');
          }}
          placeholder={isArabic ? 'دوّر على درس' : 'Find a lesson'}
          aria-label={isArabic ? 'بحث عن درس في منهجك وبنك الأسئلة' : 'Search your curriculum and question bank for a lesson'}
          aria-describedby="lesson-search-status"
          className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised ps-9 pe-11 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={isArabic ? 'امسح البحث' : 'Clear search'}
            className="absolute end-0 top-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <p id="lesson-search-status" role="status" aria-live="polite" className="text-[11px] text-slate-500 px-1">
        {searchStatusText}
      </p>
      {searchActive && searchResults.length > 0 && (
        <ul
          aria-label={isArabic ? 'نتائج بحث الدروس' : 'Lesson search results'}
          className="divide-y divide-line rounded-xl border border-line bg-surface-raised"
        >
          {searchResults.map(result => {
            const bankHit = result.bankLessonId ? bankLessonById.get(result.bankLessonId) : undefined;
            const canOpen = Boolean(bankHit) && (result.questionCount ?? 0) > 0;
            const chapter = isArabic
              ? result.chapterTitleAr || result.chapterTitleEn
              : result.chapterTitleEn || result.chapterTitleAr;
            const metaParts = [
              isArabic ? result.subjectNameAr : result.subjectNameEn,
              ...(chapter && chapter !== result.title ? [chapter] : []),
              ...(result.pageFrom
                ? [
                    isArabic
                      ? `ص ${result.pageFrom}${result.pageTo ? `–${result.pageTo}` : ''} من كتاب الوزارة`
                      : `p. ${result.pageFrom}${result.pageTo ? `–${result.pageTo}` : ''} in the ministry book`
                  ]
                : []),
              result.questionCount === undefined
                ? isArabic
                  ? 'لسه مش في بنك الأسئلة'
                  : 'Not in the question bank yet'
                : result.questionCount === 0
                  ? isArabic
                    ? 'لسه مفيش أسئلة للدرس ده'
                    : 'No questions for this lesson yet'
                  : isArabic
                    ? `${result.questionCount} ${qWord(result.questionCount)}${result.reviewCount ? `، منهم ${result.reviewCount} للمراجعة` : ''}`
                    : `${result.questionCount} questions${result.reviewCount ? `, ${result.reviewCount} to review` : ''}`
            ];
            const row = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-slate-800 break-words" {...dirProps(result.title)}>
                    {result.title}
                  </span>
                  <span className="block text-[11px] text-slate-500 break-words">
                    {metaParts.join(' · ')}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${planStatusClass(result)}`}
                >
                  {planStatusLabel(result)}
                </span>
              </>
            );
            return (
              <li key={result.id}>
                {canOpen && bankHit ? (
                  <button
                    type="button"
                    onClick={() =>
                      openLesson(bankHit.meta, bankHit.lesson, {
                        curriculumLessonId: result.curriculumLessonId
                      })
                    }
                    aria-label={
                      isArabic
                        ? `افتح أسئلة درس ${result.title}`
                        : `Open questions for ${result.title}`
                    }
                    className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 text-start"
                  >
                    {row}
                  </button>
                ) : (
                  <div className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2">
                    {row}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  // مساعد الكتاب: نفس الفهرس، وفتح الدرس من إجابته بيعدي على openLesson
  // ببواباته زي نتيجة البحث بالظبط. الدرس بيتجاب من المانيفست وقت الضغط.
  const openAssistantLesson = (result: LessonSearchResult) => {
    if (!result.bankLessonId) return;
    for (const meta of metas) {
      const lesson = lessonViews(meta).find(view => view.lessonId === result.bankLessonId);
      if (lesson) {
        openLesson(meta, lesson, { curriculumLessonId: result.curriculumLessonId });
        return;
      }
    }
  };
  const bookAssistant = (
    <React.Suspense
      fallback={
        <LazyCardFallback isArabic={isArabic} labelAr="مساعد الكتاب" labelEn="the book assistant" />
      }
    >
    <BookAssistantPanel
      isArabic={isArabic}
      index={searchIndex}
      onActivate={() => setAssistantActive(true)}
      onOpenLesson={openAssistantLesson}
      sessions={planSessions}
      today={today}
    />
    </React.Suspense>
  );

  // صفحة «غلطت فيها» مش محتاجة الفهرس، فبتفتح حتى لو المانيفست ما نزلش
  if (mistakesPageOpen) {
    return (
      <React.Suspense
        fallback={
          <LazyCardFallback isArabic={isArabic} labelAr="أسئلتك الغلط" labelEn="your missed questions" />
        }
      >
        <MistakesPage
          mistakes={student?.mistakeNotebook}
          isArabic={isArabic}
          today={cairoTodayIso()}
          guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
          hasPastQuizzes={(student?.quizResults?.length ?? 0) > 0}
          onBack={() => setMistakesPageOpen(false)}
        />
      </React.Suspense>
    );
  }

  if (!manifest) {
    return manifestQuery.isError ? (
      <div className="space-y-4">
        {mistakeNotebook}
        {flashcards}
        {bookAssistant}
        {lessonSearch}
        <div className="space-y-2 px-1">
        <p role="alert" className="text-xs text-rose-700">
          {typeof navigator !== 'undefined' && !navigator.onLine
            ? isArabic
              ? 'إنت أوفلاين وفهرس الأسئلة مش على جهازك. أول ما النت يرجع، نزّل «أسئلة الأسبوع من غير نت» من الشاشة دي وهنفتح معاك بعدها من غير نت.'
              : 'You are offline and the question index is not on your device. When you are back online, download “This week’s questions, offline” from this screen and it will open offline after that.'
            : isArabic
              ? 'فهرس الأسئلة ما نزلش.'
              : 'The question index did not load.'}
        </p>
        <button
          type="button"
          onClick={() => void manifestQuery.refetch()}
          className="min-h-[44px] px-3 rounded-xl bg-brand-blue text-white text-xs font-bold"
        >
          {isArabic ? 'حاول تاني' : 'Try again'}
        </button>
        </div>
      </div>
    ) : (
      <div className="space-y-4">
        {mistakeNotebook}
        {flashcards}
        {bookAssistant}
        {lessonSearch}
        <p role="status" className="text-xs text-slate-500 px-1 flex items-center gap-2">
          <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-slate-300 border-t-brand-blue animate-spin" aria-hidden="true" />
          {isArabic ? 'بنجهّز الأسئلة…' : 'Loading the questions…'}
        </p>
      </div>
    );
  }

  /**
   * طالب «لغات» من غير لغة دراسة مسجّلة: بنسأله يختار قبل ما يشوف أي أسئلة.
   * من غير كده كان بيشوف نسخ المادة كلها (عربي/إنجليزي/فرنساوي) — «مهرجان»،
   * وده اللي آدم رفضه ٢٣/١٢. الحسابات القديمة بتعدّي من هنا مرة واحدة بس.
   */
  const needsStudyLanguage =
    academicPath?.languageTrack === 'languages' && !academicPath.studyLanguage;
  if (needsStudyLanguage) {
    return (
      <div className="space-y-4">
        {mistakeNotebook}
        {flashcards}
        {sessionQuizMissBanner}
        <div className="rounded-2xl border border-brand-blue/30 bg-brand-blue/10 px-3 py-3 space-y-2">
          <p className="text-xs font-black text-slate-900">
            {isArabic ? 'اختار لغة دراستك الأول' : 'Pick your study language first'}
          </p>
          <p className="text-[11px] leading-relaxed text-slate-600">
            {isArabic
              ? 'إنت في قسم «لغات»، فبتذاكر كتبك بإنجليزي ولا فرنساوي؟ اختار مرة واحدة عشان يظهرلك سؤال كل درس بنسخته بس.'
              : 'You are in the Languages track. Do you study your books in English or French? Pick once so each lesson shows in that copy only.'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {STUDY_LANGUAGES.map(option => (
              <button
                key={option.v}
                type="button"
                onClick={() => onChooseStudyLanguage?.(option.v as StudyLanguage)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-surface text-xs font-bold text-slate-700"
              >
                {isArabic ? option.ar : option.en}
              </button>
            ))}
          </div>
        </div>
        {bookAssistant}
        {lessonSearch}
      </div>
    );
  }

  const noSubjectsYet = subjectIds.length === 0;
  const subjectCapText = isUnlimited(limits.maxSubjects)
    ? isArabic
      ? 'كل المواد'
      : 'every subject'
    : isArabic
      ? `${limits.maxSubjects} مواد`
      : `${limits.maxSubjects} subjects`;

  // ما اختارش مواده بعد: الصفحة ما بتعرضش كل مواد سنته، بتسأله يختار الأول
  // (آدم ٢٣/١٢: «المواد اللي هو اختارها بس. متحطش كل المواد»).
  if (noSubjectsYet) {
    return (
      <div className="space-y-4">
        {mistakeNotebook}
        {flashcards}
        {sessionQuizMissBanner}
        <div className="rounded-2xl border border-brand-blue/30 bg-brand-blue/10 px-3 py-3 space-y-2">
          <p className="text-xs font-black text-slate-900">
            {isArabic ? 'اختار موادك الأول' : 'Pick your subjects first'}
          </p>
          <p className="text-[11px] leading-relaxed text-slate-600">
            {isArabic
              ? `«أسئلتي» بتعرض أسئلة المواد اللي تختارها بس، مش كل مواد سنتك. باقتك (${planDisplayName(plan, true)}) بتغطي ${subjectCapText}.`
              : `“My questions” only shows the subjects you pick, not every subject of your year. Your ${planDisplayName(plan, false)} plan covers ${subjectCapText}.`}
          </p>
          {onChooseSubjects && (
            <button
              type="button"
              onClick={onChooseSubjects}
              className="min-h-[44px] rounded-xl bg-brand-blue px-3 text-xs font-bold text-white"
            >
              {isArabic ? 'اختار موادك' : 'Choose your subjects'}
            </button>
          )}
        </div>
        {bookAssistant}
        {lessonSearch}
      </div>
    );
  }

  if (metas.length === 0) {
    const chosen = subjectIds.length > 0;
    return (
      <div className="space-y-3">
        {mistakeNotebook}
        {flashcards}
        {bookAssistant}
        {lessonSearch}
        {sessionQuizMissBanner}
        <p className="text-xs text-slate-500 px-1">
          {chosen
            ? isArabic
              ? 'مفيش أسئلة للمواد اللي اخترتها لسه. بنجهّزها كتاب كتاب.'
              : 'No questions for the subjects you picked yet.'
            : isArabic
              ? 'لسه مفيش أسئلة لسنتك. بنجهّزها كتاب كتاب.'
              : 'No questions for your year yet.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {mistakeNotebook}
      {flashcards}
      <ScopePracticeCard
        isArabic={isArabic}
        metas={metas}
        hiddenByLesson={hiddenByLesson}
        curriculum={curriculum}
        stageId={stageId}
        plan={plan}
        limits={limits}
        usage={usage}
        studentId={student?.id}
        today={today ?? cairoTodayIso()}
        readOnly={readOnly}
        onBegin={handleScopeBegin}
        onFinish={perLesson => onQuizResults?.(perLesson)}
        onSeePlans={onSeePlans}
      />
      <React.Suspense
        fallback={
          <LazyCardFallback isArabic={isArabic} labelAr="محاكاة الامتحان" labelEn="the exam simulation" />
        }
      >
      <ExamSimulationCard
        isArabic={isArabic}
        metas={metas}
        hiddenByLesson={hiddenByLesson}
        sessions={planSessions}
        quizResults={student?.quizResults}
        studentId={student?.id}
        plan={plan}
        limits={limits}
        usage={usage}
        guardianReportingInPlan={weaknessAudience(student) === 'guardian'}
        onBegin={handleSimulationBegin}
        onFinish={perLesson => onQuizResults?.(perLesson)}
        onSeePlans={onSeePlans}
      />
      </React.Suspense>
      {sessionQuizMissBanner}
      {blocked && <LimitNotice text={blocked} isArabic={isArabic} onSeePlans={onSeePlans} />}

      {allowanceLine && (
        <p className="text-[11px] text-slate-500 px-1">
          {allowanceLine}
        </p>
      )}

      {clampedSubjects && (
        <div className="flex items-start gap-2 rounded-xl border border-brand-blue/30 bg-brand-blue/10 px-3 py-2 text-[11px] text-brand-blue-dark">
          <span className="flex-1 leading-relaxed">
            {isArabic
              ? `باقتك (${planDisplayName(plan, true)}) بتغطي ${subjectCapText}، فبتشوف أول ${chosenSubjectIds.length} من موادك. باقي موادك هتفضل في خطتك، وأسئلتها بتفتح مع باقة أعلى.`
              : `Your ${planDisplayName(plan, false)} plan covers ${subjectCapText}, so you see the first ${chosenSubjectIds.length} of your subjects. The rest stay in your plan; their questions open with a higher plan.`}
          </span>
          {onSeePlans && (
            <button
              type="button"
              onClick={onSeePlans}
              className="min-h-[44px] shrink-0 rounded-lg bg-brand-blue px-2.5 text-[11px] font-bold text-white"
            >
              {isArabic ? 'شوف الباقات' : 'See plans'}
            </button>
          )}
        </div>
      )}

      <React.Suspense
        fallback={
          <LazyCardFallback isArabic={isArabic} labelAr="حزمة أسئلة الأسبوع" labelEn="the offline pack" />
        }
      >
      <OfflinePackCard
        isArabic={isArabic}
        metas={metas}
        sessions={planSessions}
        today={today ?? cairoTodayIso()}
        stageId={stageId}
        hiddenByLesson={hiddenByLesson}
        studentId={student?.id}
        mistakes={student?.mistakeNotebook}
        quizResults={student?.quizResults}
        includeWeakLessons={weaknessAudience(student) === 'student'}
        perLessonCap={limits.maxQuestionsPerLesson}
      />
      </React.Suspense>

      {bookAssistant}

      {lessonSearch}

      {missingPath && (
        <div className="flex items-start gap-2 rounded-xl border border-brand-blue/30 bg-brand-blue/10 px-3 py-2 text-[11px] text-brand-blue-dark">
          <GraduationCap className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="flex-1 leading-relaxed">
            {isArabic
              ? `مسارك ناقص: ${QUESTION_ERRORS[missingPath].ar} لحد ما تكمّله بنعرض لك مواد النظام العام بس.`
              : `Your path is incomplete: ${QUESTION_ERRORS[missingPath].en} Until you complete it you see general subjects only.`}
          </span>
          {onCompletePath && (
            <button
              type="button"
              onClick={onCompletePath}
              className="min-h-[44px] shrink-0 rounded-lg bg-brand-blue px-2.5 text-[11px] font-bold text-white"
            >
              {isArabic ? 'كمّل مسارك' : 'Complete it'}
            </button>
          )}
        </div>
      )}

      <div
        role="group"
        aria-label={isArabic ? 'مصدر الأسئلة' : 'Question source'}
        className="grid grid-cols-4 gap-1 rounded-2xl border border-line bg-surface-raised p-1"
      >
        {SOURCE_CHOICES.map(choice => {
          const active = sourceChoice === choice;
          const lessonsHere = sourceCounts[choice];
          return (
            <button
              key={choice}
              type="button"
              aria-pressed={active}
              onClick={() => setSourceChoice(choice)}
              className={`min-h-[44px] rounded-xl px-1 py-1 text-[11px] font-bold leading-tight transition-colors ${
                active ? 'bg-brand-blue text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className="block">{sourceChoiceLabel(choice, isArabic)}</span>
              <span className={`block text-[10px] font-normal ${active ? 'text-white' : 'text-slate-500'}`}>
                {lessonsHere > 0
                  ? isArabic
                    ? `${lessonsHere} درس`
                    : `${lessonsHere} ${lessonsHere === 1 ? 'lesson' : 'lessons'}`
                  : isArabic
                    ? 'مفيش'
                    : 'none'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
        <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{isArabic
          ? 'كل سؤال مكتوب تحته مصدره: كتاب الوزارة، أو اسم الكتاب الخارجي اللي جه منه، أو «مولّد من نص الدرس».'
          : 'Every question says where it came from: the Ministry book, the other book it was copied from, or generated from the lesson text.'}</span>
      </div>

      {fromSessions.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-black text-slate-800">{isArabic ? 'من جلسة النهاردة' : 'From today’s session'}</h2>
          {fromSessions.map(({ lesson, meta, curriculumLessonId }) => (
            <button
              key={lesson.lessonId}
              onClick={() => openLesson(meta, lesson, { sessionQuiz: true, curriculumLessonId })}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-brand-blue/40 bg-brand-blue/10 px-3 py-2 text-start"
            >
              <span className="text-xs font-bold text-slate-800 min-w-0 break-words">{lesson.title}</span>
              <span className="text-[11px] text-brand-blue-dark font-bold shrink-0 text-end">
                {isArabic ? `اختبار سريع · ${END_OF_SESSION_QUIZ_QUESTIONS} أسئلة` : `Quick quiz · ${END_OF_SESSION_QUIZ_QUESTIONS} questions`}
              </span>
            </button>
          ))}
        </div>
      )}

      {sourceMetas.length === 0 || sourceMetas.every(meta => lessonsWithQuestions(meta, hiddenByLesson).filter(lessonInSource).length === 0) ? (
        <p className="text-xs text-slate-500 px-1">
          {sourceChoice === 'external'
            ? isArabic
              ? 'مفيش كتب خارجية لموادك لسه. اختار «الكل» أو «كتاب الوزارة».'
              : 'No other books for your subjects yet. Pick “All” or “Ministry book”.'
            : sourceChoice === 'generated'
              ? isArabic
                ? 'مفيش أسئلة مولّدة لموادك لسه. اختار «الكل» أو «كتاب الوزارة».'
                : 'No generated questions for your subjects yet. Pick “All” or “Ministry book”.'
              : isArabic
                ? 'مفيش أسئلة في المصدر ده لموادك.'
                : 'No questions in this source for your subjects.'}
        </p>
      ) : null}

      {sourceMetas.map(meta => {
        // الصفوف المسجّلة «مش درس» (فهرس/أهداف/جدول متابعة/نموذج إجابة) مش
        // دروس، فمابتدخلش قايمة الطالب حتى لو عليها أسئلة في البنك
        const lessons = lessonsWithQuestions(meta, hiddenByLesson)
          .filter(lessonInSource)
          .filter(lesson => !isNonLessonLessonId(lesson.lessonId));
        if (lessons.length === 0) return null;
        const external = isExternalBank(meta.bookKey);
        const bookName = external ? bankBookName(meta) : '';
        // عنوان المادة بالعربي (مش السلَج الخام) + شارة لغة النسخة لما البنك
        // ليه نسخ ar/en/fr — من غيرها نسختي الكيمياء بتبنوا بنفس العنوان
        const parts = bookParts(meta.bookKey);
        const lang = languageLabel(parts.language, isArabic);
        return (
          <div key={meta.bookKey} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="min-w-0 text-xs font-black text-slate-800 flex items-center gap-1.5 break-words">
                <ListChecks className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                {subjectLabel(parts.subject, isArabic)}
                {lang && ` · ${lang}`}
              </h2>
              <button
                type="button"
                onClick={() =>
                  requestPrint(meta, lessons, `${subjectLabel(parts.subject, isArabic)}${lang ? ` · ${lang}` : ''}`)
                }
                className="min-h-[44px] shrink-0 px-3 rounded-xl border border-slate-300 bg-white text-[11px] font-bold text-slate-800 inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                {isArabic ? 'اطبع المادة' : 'Print subject'}
              </button>
            </div>
            {external && (
              <p className="text-[11px] text-slate-500 -mt-1 break-words" {...dirProps(bookName || '')}>
                {isArabic ? 'كتاب خارجي' : 'Other book'}
                {bookName ? ` · ${bookName}` : ''}
              </p>
            )}
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface-raised">
              {lessons.map(lesson => {
                const counts = visibleCounts(lesson, hiddenByLesson);
                // العدّاد بيقول اللي الطالب هياخده فعلًا، مش حجم البنك: مجاني
                // بيدخل الدرس وبياخد أول ١٠، فاللي جنب الدرس ١٠ من ١٢٢ مش ١٢٢.
                // ولما الطالب يختار مصدر، العدّاد بيعدّ أسئلة المصدر ده بس
                // (المانيفست بيحمل عدّاد المطبوع والمولّد لكل درس).
                const perLesson = limits.maxQuestionsPerLesson;
                const sourceTotal =
                  sourceChoice === 'generated'
                    ? lesson.authored
                    : sourceChoice === 'all'
                      ? counts.total
                      : lesson.printed;
                const servedHere = Number.isFinite(perLesson)
                  ? Math.min(sourceTotal, Math.max(0, perLesson))
                  : sourceTotal;
                const cappedHere = servedHere < sourceTotal;
                const paper = paperByLesson.get(lesson.lessonId);
                if (paper) {
                  // الورقة: مقفولة بسبب لحد ما دروسها تخلص، ومفتوحة بعدها.
                  const status = paperStatus(
                    paper,
                    completedLessonIds,
                    Object.fromEntries(paper.lessonEvidence.map(item => [item.lessonId, item.title]))
                  );
                  if (status.state !== 'available') {
                    return (
                      <li key={lesson.lessonId} className="flex items-stretch bg-amber-50/40">
                        <div className="flex-1 min-w-0 min-h-[44px] flex items-start justify-between gap-2 px-3 py-2">
                          <span className="min-w-0">
                            <span className="flex items-start gap-1.5 text-xs font-bold text-slate-800">
                              <Lock aria-hidden="true" className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
                              <span className="break-words" {...dirProps(lesson.title)}>{lesson.title}</span>
                            </span>
                            <span className="block text-[11px] text-amber-900 mt-0.5 break-words">
                              {isArabic ? status.reasonAr : status.reasonEn}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-full border border-amber-300/60 bg-amber-100/60 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            {isArabic ? 'ورقة' : 'Paper'}
                          </span>
                        </div>
                      </li>
                    );
                  }
                  return (
                    <li key={lesson.lessonId} className="flex items-stretch">
                      <button
                        onClick={() => openLesson(meta, lesson)}
                        className="flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 text-start"
                      >
                        <span className="min-w-0 flex items-center gap-1.5">
                          <FileText aria-hidden="true" className="w-3.5 h-3.5 shrink-0 text-brand-blue-dark" />
                          <span className="text-xs font-semibold text-slate-800 break-words" {...dirProps(lesson.title)}>{lesson.title}</span>
                        </span>
                        <span className="text-[11px] text-brand-blue-dark font-bold text-end leading-tight whitespace-nowrap shrink-0">
                          {isArabic ? 'ورقة مراجعة' : 'Revision paper'}
                        </span>
                      </button>
                    </li>
                  );
                }
                return (
                  <li key={lesson.lessonId} className="flex items-stretch">
                    <button
                      onClick={() => openLesson(meta, lesson)}
                      className="flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 text-start"
                    >
                      <span className="text-xs text-slate-700 min-w-0 break-words" {...dirProps(lesson.title)}>{lesson.title}</span>
                      <span className="text-[11px] text-slate-500 text-end leading-tight whitespace-nowrap shrink-0">
                        {cappedHere
                          ? isArabic
                            ? `${servedHere} من ${sourceTotal}`
                            : `${servedHere} of ${sourceTotal}`
                          : sourceChoice === 'generated'
                          ? isArabic
                            ? `${servedHere} ${qWord(servedHere)} مولّدة`
                            : `${servedHere} generated`
                          : sourceChoice === 'ministry' || sourceChoice === 'external'
                          ? isArabic
                            ? `${servedHere} ${qWord(servedHere)}`
                            : `${servedHere} q`
                          : [
                              counts.graded > 0 && (isArabic ? `${counts.graded} ${qWord(counts.graded)}` : `${counts.graded} q`),
                              counts.reviewed > 0 &&
                                (isArabic
                                  ? counts.graded > 0
                                    ? `${counts.reviewed} للمراجعة`
                                    : `${counts.reviewed === 1 ? 'سؤال' : counts.reviewed + ' أسئلة'} للمراجعة`
                                  : `${counts.reviewed} to review`)
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => requestPrint(meta, [lesson], lesson.title)}
                      aria-label={isArabic ? `اطبع أسئلة ${lesson.title}` : `Print questions: ${lesson.title}`}
                      className="min-h-[44px] min-w-[44px] shrink-0 inline-flex items-center justify-center border-s border-line text-slate-500 hover:text-brand-blue-dark"
                    >
                      <Printer className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {printReq && (
        <p role="status" className="text-[11px] text-slate-500">
          {isArabic ? 'بجهّز ورقة الأسئلة…' : 'Preparing your question sheet…'}
        </p>
      )}
      {printJob && (
        <PrintQuestionsSheet
          key={printJob.id}
          sheet={printJob.sheet}
          title={printJob.title}
          isArabic={isArabic}
          withAnswers
          onDone={() => setPrintJob(null)}
        />
      )}

      {open && bank && (
        <LessonQuiz
          isArabic={isArabic}
          bank={bank}
          lessonId={open.lesson.lessonId}
          lessonTitle={open.lesson.title}
          onlySource={sourceChoice === 'generated' ? 'authored' : sourceChoice === 'all' ? undefined : 'printed'}
          onClose={close}
          onResult={
            onQuizResult
              ? result =>
                  onQuizResult({
                    ...result,
                    subject: open.meta.bookKey.split('|')[2] || '',
                    ...(open.curriculumLessonId
                      ? { curriculumLessonId: open.curriculumLessonId }
                      : {})
                  })
              : undefined
          }
          mode={open.mode}
          maxQuestions={open.maxQuestions}
          seed={`${student?.id ?? 'guest'}|${today ?? cairoTodayIso()}|${open.lesson.lessonId}`}
          notice={open.notice}
          plan={open.showPlanCapNote ? plan : undefined}
          onServed={handleServed}
        />
      )}

      {askReligion && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3">
          <div ref={askRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="ask-religion-title" className="w-full max-w-lg rounded-2xl bg-surface-raised border border-line shadow-lg">
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <h2 id="ask-religion-title" className="text-sm font-black text-slate-900">{isArabic ? 'التربية الدينية' : 'Religious education'}</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isArabic ? 'بتدرس إيه؟ عشان يظهرلك بنك أسئلته بس.' : 'Which one do you study? Only its questions will show.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeAsk}
                aria-label={isArabic ? 'اقفل' : 'Close'}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="px-4 py-4 grid grid-cols-2 gap-2">
              {(['islamic', 'christian'] as ReligiousEducation[]).map(choice => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => {
                    const tapped = askReligion;
                    setAskReligion(null);
                    onChooseReligiousEducation?.(choice);
                    if (tapped.meta.bookKey.split('|')[2] === RELIGIOUS_EDUCATION_SUBJECT[choice]) {
                      requestOpen(tapped.meta, tapped.lesson, { sessionQuiz: tapped.sessionQuiz, curriculumLessonId: tapped.curriculumLessonId });
                    }
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700"
                >
                  {choice === 'islamic' ? (isArabic ? 'إسلامية' : 'Islamic') : isArabic ? 'مسيحية' : 'Christian'}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {open && !bank && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3">
          <div ref={loadingRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="quiz-loading-title" className="w-full max-w-lg rounded-2xl bg-surface-raised border border-line shadow-lg">
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <h2 id="quiz-loading-title" className="text-sm font-black text-slate-900">{isArabic ? 'اختبر نفسك' : 'Check yourself'}</h2>
                <p className="text-[11px] text-slate-500 mt-0.5" {...dirProps(open.lesson.title)}>{open.lesson.title}</p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label={isArabic ? 'اقفل' : 'Close'}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="px-4 py-6 space-y-3">
              {bankQuery.isError ? (
                <>
                  <p className="text-xs text-rose-700">
                    {typeof navigator !== 'undefined' && !navigator.onLine
                      ? isArabic
                        ? 'إنت أوفلاين والدرس ده مش في حزمة «أسئلة الأسبوع من غير نت» اللي على جهازك. اقفل وافتح درس من الحزمة، أو نزّل الحزمة أول ما النت يرجع.'
                        : 'You are offline and this lesson is not in the offline pack on your device. Close this and open a lesson from the pack, or download the pack when you are back online.'
                      : isArabic
                        ? 'أسئلة الدرس ما نزلتش. جرّب تاني.'
                        : 'The lesson questions did not load. Try again.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void bankQuery.refetch()}
                    className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                  >
                    {isArabic ? 'حاول تاني' : 'Try again'}
                  </button>
                </>
              ) : (
                <p role="status" className="text-xs text-slate-600 flex items-center justify-center gap-2">
                  <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-slate-300 border-t-brand-blue animate-spin" aria-hidden="true" />
                  {isArabic ? 'بنجهّز أسئلة الدرس…' : 'Loading the lesson questions…'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

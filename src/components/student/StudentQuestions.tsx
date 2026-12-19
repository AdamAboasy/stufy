import React, { useEffect, useMemo, useState } from 'react';
import { GraduationCap, ListChecks, Sparkles, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { loadBank, loadManifest } from '../../data/questions';
import { BANK_STALE_MS, MANIFEST_STALE_MS } from '../../lib/queryClient';
import { lessonForPagesIn, lessonsWithQuestions, visibleCounts, type BankMeta, type HiddenByLesson, type LessonView, type Manifest } from '../../lib/questionIndex';
import { banksForStudent } from '../../lib/studentBanks';
import { firstMissingQuestion, QUESTION_ERRORS, RELIGIOUS_EDUCATION_SUBJECT } from '../../data/academicPath';
import type { AcademicPath, ReligiousEducation, Student, StudySession } from '../../types';
import { dirProps } from '../../lib/bidi';
import { useModalEscape } from '../../lib/useModalEscape';
import { effectivePlan, planLimits } from '../../lib/plans';
import { examAllowance, limitNotice, questionAllowance, questionsAr, withExam, withQuestions, type UsageCounters } from '../../lib/tierGates';
import { commitUsage, readUsage } from '../../lib/studentUsage';
import { LessonQuiz, type QuizMode } from './LessonQuiz';
import { fetchBookReviews } from '../../lib/questionReviews';
import { applyReviews } from '../../lib/reviewMerge';
import { LimitNotice } from './LimitNotice';

interface Props {
  isArabic: boolean;
  stageId?: string;
  /** الأسئلة المشالة مجمّعة لكل درس — العداد بيتقرا من المانيفست من غير تحميل بنك */
  hiddenByLesson?: HiddenByLesson;
  /** جلسات النهاردة: بنستخدمها نطلّع الدرس من نطاق الصفحات، مش بجدول ربط ثابت */
  todaySessions?: StudySession[];
  /** جلسة لسه خلصت من كارت التركيز: بنفتح امتحان درسها على طول */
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
  /** نتيجة اختبار درس بعد التصحيح — بتترفع لملف الطالب وتتقري منها تقارير ولي الأمر */
  onQuizResult?: (result: { lessonId: string; lessonTitle: string; correct: number; total: number }) => void;
  /** الطالب نفسه: منه بتتجاب الباقة وعدّاداتها (حد الأسئلة وحد الامتحانات) */
  student?: Student | null;
  /** فتح قائمة الباقات من رسالة الحد. لو مش موجود مفيش زرار */
  onSeePlans?: () => void;
}

/** محاولة مفتوحة: الدرس + وضعها + حد الأسئلة اللي اتحدد وقت الفتح */
interface OpenAttempt {
  meta: BankMeta;
  lesson: LessonView;
  mode: QuizMode;
  maxQuestions: number;
  notice: string | null;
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

export const StudentQuestions: React.FC<Props> = ({
  isArabic,
  stageId,
  hiddenByLesson,
  todaySessions = [],
  openSession = null,
  onSessionOpened,
  religiousEducation = null,
  onChooseReligiousEducation,
  academicPath = null,
  subjectIds = [],
  onCompletePath,
  onQuizResult,
  student = null,
  onSeePlans
}) => {
  // فهرس البنوك: استعلام واحد بيتشارك، وملف ثابت فمش محتاج يتجاب تاني كل مرة
  const manifestQuery = useQuery({
    queryKey: ['question-manifest'],
    queryFn: loadManifest,
    staleTime: MANIFEST_STALE_MS
  });
  const manifest: Manifest | null = manifestQuery.data ?? null;

  // الفلترة كلها في مكان واحد (`banksForStudent`): المرحلة + المسار + المواد اللي
  // الطالب اختارها. الشاشة ما بتفلترش لوحدها عشان الريأكت والنيكست ما يختلفوش.
  const metas = useMemo(
    () =>
      manifest
        ? banksForStudent(manifest.banks, {
            stageId,
            system: academicPath?.system ?? null,
            secondLanguage: academicPath?.secondLanguage ?? null,
            bacTrack: academicPath?.bacTrack ?? null,
            religiousEducation: academicPath?.religiousEducation ?? religiousEducation,
            subjectIds
          })
        : [],
    [manifest, stageId, academicPath, religiousEducation, subjectIds]
  );
  // المسار الناقص: من غيره الفلتر بيقع على «عام» (شوف banksForStudent)، فالطالب
  // لازم يعرف إنه بيشوف مواد النظام العام لحد ما يكمّل مساره.
  const missingPath = useMemo(() => firstMissingQuestion(stageId, academicPath ?? {}), [stageId, academicPath]);

  const [open, setOpen] = useState<OpenAttempt | null>(null);
  const openKey = open?.meta.bookKey ?? null;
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

  const plan = effectivePlan(student ?? {}, Date.now());
  const limits = planLimits(student ?? {}, Date.now());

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
  const requestOpen = (meta: BankMeta, lesson: LessonView) => {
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
    setBlocked(null);
    setOpen({
      meta,
      lesson,
      mode: exams.allowed ? 'exam' : 'review',
      maxQuestions: questions.allowed,
      notice: exams.allowed ? null : limitNotice(plan, exams.reason, isArabic, now)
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
    const next = open.mode === 'exam' ? withExam(withQuestions(base, count, now), now) : withQuestions(base, count, now);
    setUsage(next);
    void commitUsage(student.id, next, now);
  };

  // التربية الدينية: لو الطالب مااختارش، أول ما يفتح درس دين بنسأله يختار
  // (من غير ما نستنتج حاجة من الاسم، ومن غير ما نخزّن افتراضي).
  const [askReligion, setAskReligion] = useState<{ meta: BankMeta; lesson: LessonView } | null>(null);
  const closeAsk = React.useCallback(() => setAskReligion(null), []);
  useModalEscape(askReligion !== null, closeAsk);
  const openLesson = (meta: BankMeta, lesson: LessonView) => {
    const subject = meta.bookKey.split('|')[2] || '';
    if (!religiousEducation && subject.startsWith('religion-') && onChooseReligiousEducation) {
      setAskReligion({ meta, lesson });
      return;
    }
    requestOpen(meta, lesson);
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

  const fromSessions = useMemo(() => {
    const found: Array<{ lesson: LessonView; meta: BankMeta }> = [];
    for (const meta of metas) {
      for (const session of todaySessions) {
        const lesson = lessonForPagesIn(meta, session.pageFrom, session.pageTo);
        if (!lesson) continue;
        if (visibleCounts(lesson, hiddenByLesson).total === 0) continue;
        if (!found.some(f => f.lesson.lessonId === lesson.lessonId)) found.push({ lesson, meta });
      }
    }
    return found;
  }, [metas, todaySessions, hiddenByLesson]);

  // «خلصت» في كارت التركيز: بنفتح امتحان الدرس اللي الطالب خلّصه على طول
  const openedFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!openSession || !manifest || metas.length === 0) return;
    if (openedFor.current === openSession.id) return;
    for (const meta of metas) {
      const lesson = lessonForPagesIn(meta, openSession.pageFrom, openSession.pageTo);
      if (!lesson) continue;
      if (visibleCounts(lesson, hiddenByLesson).total === 0) continue;
      openedFor.current = openSession.id;
      requestOpen(meta, lesson);
      onSessionOpened?.();
      return;
    }
  }, [openSession, manifest, metas, hiddenByLesson, onSessionOpened]);

  if (!manifest) {
    return manifestQuery.isError ? (
      <div className="space-y-2 px-1">
        <p className="text-xs text-rose-700">
          {isArabic ? 'فهرس الأسئلة ما نزلش.' : 'The question index did not load.'}
        </p>
        <button
          type="button"
          onClick={() => void manifestQuery.refetch()}
          className="min-h-[44px] px-3 rounded-xl bg-brand-blue text-white text-xs font-bold"
        >
          {isArabic ? 'حاول تاني' : 'Try again'}
        </button>
      </div>
    ) : (
      <p className="text-xs text-slate-500 px-1 flex items-center gap-2">
        <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-slate-300 border-t-brand-blue animate-spin" aria-hidden="true" />
        {isArabic ? 'بنجهّز الأسئلة…' : 'Loading the questions…'}
      </p>
    );
  }

  if (metas.length === 0) {
    const chosen = subjectIds.length > 0;
    return (
      <p className="text-xs text-slate-500 px-1">
        {chosen
          ? isArabic
            ? 'مفيش أسئلة للمواد اللي اخترتها لسه. بنجهّزها كتاب كتاب.'
            : 'No questions for the subjects you picked yet.'
          : isArabic
            ? 'لسه مفيش أسئلة لسنتك. بنجهّزها كتاب كتاب.'
            : 'No questions for your year yet.'}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {blocked && <LimitNotice text={blocked} isArabic={isArabic} onSeePlans={onSeePlans} />}

      {allowanceLine && (
        <p className="text-[11px] text-slate-500 px-1">
          {allowanceLine}
        </p>
      )}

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
              className="min-h-[32px] shrink-0 rounded-lg bg-brand-blue px-2.5 text-[11px] font-bold text-white"
            >
              {isArabic ? 'كمّل مسارك' : 'Complete it'}
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
        <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{isArabic
          ? 'كل سؤال مكتوب فوقه مصدره: منقول من كتاب الوزارة كما هو، أو مولّد من نص الدرس.'
          : 'Every question says where it came from: taken from the Ministry book as it is, or generated from the lesson text.'}</span>
      </div>

      {fromSessions.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-black text-slate-800">{isArabic ? 'من جلسة النهاردة' : 'From today’s session'}</h3>
          {fromSessions.map(({ lesson, meta }) => (
            <button
              key={lesson.lessonId}
              onClick={() => openLesson(meta, lesson)}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-brand-blue/40 bg-brand-blue/10 px-3 py-2 text-start"
            >
              <span className="text-xs font-bold text-slate-800">{lesson.title}</span>
              <span className="text-[11px] text-brand-blue-dark font-bold">{isArabic ? 'اختبر نفسك' : 'Quiz me'}</span>
            </button>
          ))}
        </div>
      )}

      {metas.map(meta => {
        const lessons = lessonsWithQuestions(meta, hiddenByLesson);
        if (lessons.length === 0) return null;
        return (
          <div key={meta.bookKey} className="space-y-2">
            <h3 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <ListChecks className="w-4 h-4 text-slate-500" aria-hidden="true" />
              {meta.bookKey.split('|')[2]}
            </h3>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface-raised">
              {lessons.map(lesson => {
                const counts = visibleCounts(lesson, hiddenByLesson);
                return (
                  <li key={lesson.lessonId}>
                    <button
                      onClick={() => openLesson(meta, lesson)}
                      className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 text-start"
                    >
                      <span className="text-xs text-slate-700" {...dirProps(lesson.title)}>{lesson.title}</span>
                      <span className="text-[11px] text-slate-500 text-end leading-tight whitespace-nowrap">
                        {counts.graded > 0 && (isArabic ? `${counts.graded} ${qWord(counts.graded)}` : `${counts.graded} q`)}
                        {counts.graded > 0 && counts.reviewed > 0 && ' · '}
                        {counts.reviewed > 0 &&
                          (isArabic
                            ? counts.graded > 0
                              ? `${counts.reviewed} للمراجعة`
                              : `${counts.reviewed === 1 ? 'سؤال' : counts.reviewed + ' أسئلة'} للمراجعة`
                            : `${counts.reviewed} to review`)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {open && bank && (
        <LessonQuiz
          isArabic={isArabic}
          bank={bank}
          lessonId={open.lesson.lessonId}
          lessonTitle={open.lesson.title}
          onClose={close}
          onResult={onQuizResult}
          mode={open.mode}
          maxQuestions={open.maxQuestions}
          notice={open.notice}
          plan={plan}
          onServed={handleServed}
        />
      )}

      {askReligion && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl bg-surface-raised border border-line shadow-lg">
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div>
                <h2 className="text-sm font-black text-slate-900">{isArabic ? 'التربية الدينية' : 'Religious education'}</h2>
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
                    if (tapped.meta.bookKey.split('|')[2] === RELIGIOUS_EDUCATION_SUBJECT[choice]) requestOpen(tapped.meta, tapped.lesson);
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
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl bg-surface-raised border border-line shadow-lg">
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div>
                <h2 className="text-sm font-black text-slate-900">{isArabic ? 'اختبر نفسك' : 'Check yourself'}</h2>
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
                    {isArabic ? 'أسئلة الدرس ما نزلتش. جرّب تاني.' : 'The lesson questions did not load. Try again.'}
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
                <p className="text-xs text-slate-600 flex items-center justify-center gap-2">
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

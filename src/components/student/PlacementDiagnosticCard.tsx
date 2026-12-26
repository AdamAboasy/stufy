import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Check, Compass, X } from 'lucide-react';
import { loadBank, loadManifest } from '../../data/questions';
import { dirProps } from '../../lib/bidi';
import { cairoTodayIso } from '../../lib/examCountdown';
import { weaknessAudience } from '../../lib/lessonWeakness';
import { effectivePlan, planLimits } from '../../lib/plans';
import {
  buildPlacementSpec,
  gradePlacement,
  placementPromptState,
  placementResultView,
  selectPlacementQuestions,
  MIN_PLACEMENT_QUESTIONS,
  type PlacementMode,
  type SimulationLessonResult
} from '../../lib/placementDiagnostic';
import type { HiddenByLesson } from '../../lib/questionIndex';
import { fetchBookReviews } from '../../lib/questionReviews';
import { isPrintedQuestion, startsWithNumber, type GeneratedQuestion } from '../../lib/questions';
import { MANIFEST_STALE_MS } from '../../lib/queryClient';
import { applyReviews } from '../../lib/reviewMerge';
import { banksForStudent } from '../../lib/studentBanks';
import { readUsage } from '../../lib/studentUsage';
import { subjectLabel } from '../../lib/subjects';
import { limitNotice, questionsAr } from '../../lib/tierGates';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { useModalEscape } from '../../lib/useModalEscape';
import type { SelectedSimulationQuestion, SimulationResults } from '../../lib/examSimulation';
import type { Student, StudySession } from '../../types';
import { LimitNotice } from './LimitNotice';

interface Props {
  student: Student;
  sessions: StudySession[];
  hiddenByLesson?: HiddenByLesson;
  isArabic: boolean;
  /** الأسئلة اتعرضت فعلا: بتتحسب على الباقة مرة واحدة هنا */
  onBegin: (servedCount: number, mode: PlacementMode) => void;
  /** نتيجة كل درس لوحده بعد التسليم، مرة واحدة بس */
  onRecord: (perLesson: SimulationLessonResult[]) => void;
  /** الطالب أجّل الاختبار، والتذكير بعد شهر تقريبا */
  onSkip: () => void;
  onSeePlans?: () => void;
  /** الخطوة الجاية بعد النتيجة: الخطة اللي التشخيص هيشتغل عليها */
  onNextStep?: () => void;
}

type Phase = 'idle' | 'loading' | 'running' | 'done';

/**
 * اختبار تحديد مستوى قصير على شاشة النهاردة لطالب لسه مفيش عنده
 * نتائج اختبارات، وإعادة بعد شهر للي عمله قبل كده.
 *
 * من غير مؤقت عن قصد: اللي بنقيسه المستوى عشان نعرف نبدأ منين،
 * مش سرعة الحل. القفل في النص إلغاء للمحاولة من غير تسجيل، بس
 * الأسئلة بتكون اتحسبت على الباقة من لحظة ما ظهرت، وده بيتقال
 * للطالب قبل ما يقفل. وضع المراجعة لما الباقة مانعة الامتحان:
 * إجابات بتنكشف عند الطلب ومفيش تسجيل، وبيتقال كده قبل البدء.
 */
export const PlacementDiagnosticCard: React.FC<Props> = ({
  student,
  sessions,
  hiddenByLesson,
  isArabic,
  onBegin,
  onRecord,
  onSkip,
  onSeePlans,
  onNextStep
}) => {
  const prompt = placementPromptState({
    quizResults: student.quizResults,
    placement: student.placementDiagnostic,
    todayIso: cairoTodayIso()
  });
  const [phase, setPhase] = useState<Phase>('idle');
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState<SelectedSimulationQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [results, setResults] = useState<SimulationResults | null>(null);
  const [confirm, setConfirm] = useState<'close' | 'submit' | null>(null);
  const runId = useRef(0);
  const submitted = useRef(false);
  const dialogRef = useDialogFocus<HTMLDivElement>(phase !== 'idle');

  // فهرس البنوك بيتنزل بس لما الكارت هيظهر فعلا، وبيتشارك مع صفحة الأسئلة
  const manifestQuery = useQuery({
    queryKey: ['question-manifest'],
    queryFn: loadManifest,
    staleTime: MANIFEST_STALE_MS,
    enabled: prompt !== 'hidden' || phase !== 'idle'
  });
  const metas = useMemo(
    () =>
      manifestQuery.data
        ? banksForStudent(manifestQuery.data.banks, {
            stageId: student.curriculumStageId,
            system: student.academicPath?.system ?? null,
            languageTrack: student.academicPath?.languageTrack ?? null,
            studyLanguage: student.academicPath?.studyLanguage ?? null,
            secondLanguage: student.academicPath?.secondLanguage ?? null,
            bacTrack: student.academicPath?.bacTrack ?? null,
            religiousEducation: student.academicPath?.religiousEducation ?? null,
            subjectIds: student.studyProfile?.subjectIds ?? [],
            // حد المواد في الباقة الحالية: طالب اختار ٤ مواد وباقته مجاني بيشوف
            // أول مادتين بس، زي «أسئلتي» بالحرف. من غير السطر ده كان الاختبار
            // بياخد من مواد فوق باقته.
            maxSubjects: planLimits(student, Date.now()).maxSubjects
          })
        : [],
    [manifestQuery.data, student]
  );
  const plan = effectivePlan(student, Date.now());
  const limits = planLimits(student, Date.now());
  const usage = useMemo(
    () => readUsage(student.id, student.usage, new Date()),
    [student.id, student.usage]
  );
  const spec = useMemo(
    () =>
      buildPlacementSpec({
        metas,
        hiddenByLesson,
        sessions,
        quizResults: student.quizResults,
        limits,
        usage,
        now: new Date(),
        // بذرة المحاولة: نفس أسئلة النهارده لو الصفحة اتحدثت أو المحاولة اتعادت
        seed: `${student.id}|${cairoTodayIso()}`
      }),
    [metas, hiddenByLesson, sessions, student.quizResults, student.id, limits, usage]
  );

  const answeredCount = selected.filter(item => (answers[item.question.id] || '').trim()).length;
  const unansweredCount = selected.length - answeredCount;

  const closeRun = useCallback(() => {
    runId.current += 1;
    setPhase('idle');
    setSelected([]);
    setAnswers({});
    setRevealed({});
    setResults(null);
    setConfirm(null);
    submitted.current = false;
  }, []);

  const requestClose = useCallback(() => {
    if (phase === 'running' && answeredCount > 0) setConfirm('close');
    else closeRun();
  }, [phase, answeredCount, closeRun]);
  useModalEscape(phase !== 'idle', requestClose);

  const submit = useCallback(() => {
    if (submitted.current || selected.length === 0) return;
    submitted.current = true;
    const graded = gradePlacement(selected, answers);
    setResults(graded);
    setPhase('done');
    setConfirm(null);
    onRecord(graded.perLesson);
  }, [selected, answers, onRecord]);

  const start = async () => {
    if (spec.status !== 'ready' || phase === 'loading' || phase === 'running') return;
    const run = runId.current + 1;
    runId.current = run;
    setLoadError(false);
    setPhase('loading');
    try {
      const bookKeys = [
        ...new Set(spec.allocations.flatMap(subject => subject.lessons.map(lesson => lesson.bookKey)))
      ];
      const banks = await Promise.all(
        bookKeys.map(async bookKey => {
          const [bank, reviews] = await Promise.all([loadBank(bookKey), fetchBookReviews(bookKey)]);
          return applyReviews(bank, reviews);
        })
      );
      if (runId.current !== run) return;
      const pools = new Map<string, GeneratedQuestion[]>();
      for (const bank of banks) {
        for (const question of bank.questions) {
          const pool = pools.get(question.lessonId) ?? [];
          pool.push(question);
          pools.set(question.lessonId, pool);
        }
      }
      const picked = selectPlacementQuestions(spec, pools);
      if (picked.length < MIN_PLACEMENT_QUESTIONS) {
        setPhase('idle');
        setLoadError(true);
        return;
      }
      submitted.current = false;
      setSelected(picked);
      setAnswers({});
      setRevealed({});
      setResults(null);
      setConfirm(null);
      setPhase('running');
      // الأسئلة اتعرضت: بتتحسب على الباقة من اللحظة دي
      onBegin(picked.length, spec.mode);
    } catch {
      if (runId.current !== run) return;
      setPhase('idle');
      setLoadError(true);
    }
  };

  // بعد التسجيل الكارت بيختفي من نفسه، بس نافذة النتيجة بتفضل لحد ما يقفلها
  if (prompt === 'hidden' && phase === 'idle') return null;

  const review = spec.mode === 'review';
  const resultView = results
    ? placementResultView({
        results,
        guardianReportingInPlan: weaknessAudience(student) === 'guardian'
      })
    : null;
  const wrongIds = results
    ? new Set(
        results.perLesson.flatMap(lesson =>
          lesson.outcomes.filter(outcome => !outcome.correct).map(outcome => outcome.questionId)
        )
      )
    : new Set<string>();

  return (
    <section
      aria-label={isArabic ? 'اختبار تحديد مستوى' : 'Placement check'}
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-start gap-2">
        <Compass className="w-4 h-4 text-brand-blue-dark shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900">
            {prompt === 'retake'
              ? isArabic
                ? 'إعادة اختبار تحديد المستوى'
                : 'Placement check again'
              : isArabic
                ? 'اختبار تحديد مستوى'
                : 'Placement check'}
          </h2>
          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
            {prompt === 'retake'
              ? isArabic
                ? 'عدى شهر تقريبا على آخر اختبار تحديد مستوى. إعادته هتحدث صورة مستواك، والخطة هتتوزن على النتيجة الجديدة.'
                : 'About a month has passed since your last placement check. Retaking it refreshes the picture, and your plan will lean on the new result.'
              : isArabic
                ? 'أسئلة قصيرة من موادك عشان نعرف نبدأ منين، ونوزن خطتك على اللي محتاج شغل فعلا. من غير مؤقت، جاوب على مهلك.'
                : 'A few questions from your subjects so we know where to start, and your plan leans on what needs work. No timer, take your time.'}
          </p>
        </div>
      </div>

      {manifestQuery.isPending && (
        <p role="status" className="text-xs text-slate-500">
          {isArabic ? 'بنجهز أسئلة موادك…' : 'Preparing your subjects…'}
        </p>
      )}

      {manifestQuery.isError && (
        <div className="space-y-2">
          <p role="alert" className="text-xs text-rose-700">
            {isArabic
              ? 'أسئلة تحديد المستوى ما نزلتش. مفيش حاجة اتحسبت على باقتك.'
              : 'The placement questions did not load. Nothing was counted against your plan.'}
          </p>
          <button
            type="button"
            onClick={() => void manifestQuery.refetch()}
            className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700"
          >
            {isArabic ? 'حاول تاني' : 'Try again'}
          </button>
        </div>
      )}

      {manifestQuery.isSuccess && spec.status === 'empty' && (
        <p className="text-xs text-slate-600 leading-relaxed">
          {isArabic
            ? 'لسه مفيش أسئلة جاهزة لموادك في بنك الأسئلة، فمش هنعمل اختبار من فراغ. أول ما الأسئلة تجهز الكارت هيشتغل.'
            : 'No ready questions for your subjects in the question bank yet, so we will not invent a check. This card will work once questions are ready.'}
        </p>
      )}

      {manifestQuery.isSuccess && spec.status === 'insufficient' && (
        <p className="text-xs text-slate-600 leading-relaxed">
          {isArabic
            ? 'الأسئلة الجاهزة من موادك أقل من اختبار يبني صورة حقيقية دلوقتي. كمّل مذاكرة، واختبارات الدروس هتبني الصورة دي.'
            : 'Too few ready questions from your subjects for a check that means anything right now. Keep studying, and lesson quizzes will build the picture.'}
        </p>
      )}

      {manifestQuery.isSuccess && spec.status === 'daily-blocked' && spec.limitReason && (
        <LimitNotice
          text={limitNotice(plan, spec.limitReason, isArabic)}
          isArabic={isArabic}
          onSeePlans={onSeePlans}
        />
      )}

      {manifestQuery.isSuccess && spec.status === 'ready' && (
        <>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            {isArabic
              ? `${questionsAr(spec.totalQuestions)} من ${spec.allocations.length} مواد: `
              : `${spec.totalQuestions} questions across ${spec.allocations.length} subjects: `}
            {spec.allocations
              .map(subject => `${subjectLabel(subject.subject, isArabic)} ${subject.count}`)
              .join(' · ')}
          </p>
          {spec.cappedBy.includes('total') && (
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {isArabic
                ? 'موادك كتير على سقف الاختبار، فبعض المواد واخدة سؤال واحد المرة دي عشان الاختبار يفضل قصير ويغطي موادك كلها.'
                : 'You have many subjects for one short check, so some subjects get one question this time and every subject is covered.'}
            </p>
          )}
          {spec.cappedBy.includes('daily') && (
            <p className="text-[11px] text-amber-800 leading-relaxed">
              {isArabic
                ? `باقي لك ${questionsAr(Math.max(0, Math.floor(spec.dailyLeft)))} من حد أسئلة اليوم، فالاختبار هيبقى ${questionsAr(spec.totalQuestions)} بس.`
                : `You have ${Math.max(0, Math.floor(spec.dailyLeft))} questions left today, so this check will have ${spec.totalQuestions}.`}
            </p>
          )}
          {review && spec.limitReason && (
            <div className="space-y-2">
              <LimitNotice
                text={limitNotice(plan, spec.limitReason, isArabic)}
                isArabic={isArabic}
                onSeePlans={onSeePlans}
              />
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {isArabic
                  ? 'عشان كده الأسئلة دي للمراجعة بس: هتشوف الإجابة الصح لما تطلبها، ومفيش نتيجة هتتسجل ولا هتوزن خطتك.'
                  : 'So these questions are for review only: you can reveal each answer, and no result will be recorded or shape your plan.'}
              </p>
            </div>
          )}
          {loadError && (
            <p role="alert" className="text-xs text-rose-700">
              {isArabic
                ? 'أسئلة الاختبار ما نزلتش. مفيش حاجة اتحسبت على باقتك، جرب تاني.'
                : 'The check questions did not load. Nothing was counted against your plan, try again.'}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void start()}
              disabled={phase === 'loading'}
              className="min-h-[44px] flex-1 rounded-xl bg-brand-blue px-4 text-xs font-bold text-white hover:bg-brand-blue-dark disabled:opacity-50"
            >
              {phase === 'loading'
                ? isArabic
                  ? 'بنجهز الاختبار…'
                  : 'Preparing the check…'
                : review
                  ? isArabic
                    ? 'راجع الأسئلة'
                    : 'Review the questions'
                  : isArabic
                    ? 'ابدأ اختبار تحديد المستوى'
                    : 'Start the placement check'}
            </button>
            <button
              type="button"
              onClick={onSkip}
              className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-600"
            >
              {isArabic ? 'مش دلوقتي' : 'Not now'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {isArabic
              ? 'لو أجلته هنفكرك بعد شهر تقريبا، وخطتك شغالة عادي من غيره.'
              : 'If you put it off we will remind you in about a month, and your plan works fine without it.'}
          </p>
        </>
      )}

      {manifestQuery.isSuccess && spec.status !== 'ready' && (
        <button
          type="button"
          onClick={onSkip}
          className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-600"
        >
          {isArabic ? 'مش دلوقتي' : 'Not now'}
        </button>
      )}

      {phase !== 'idle' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3">
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="placement-diagnostic-title"
            className="w-full max-w-lg max-h-[92svh] overflow-y-auto rounded-2xl bg-surface-raised border border-line shadow-lg"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface-raised px-4 py-3">
              <div className="min-w-0">
                <h2 id="placement-diagnostic-title" className="text-sm font-black text-slate-900">
                  {isArabic ? 'اختبار تحديد مستوى' : 'Placement check'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {phase === 'done'
                    ? isArabic
                      ? 'خلص الاختبار، راجع إجاباتك تحت'
                      : 'Check done, review your answers below'
                    : review
                      ? isArabic
                        ? 'مراجعة بس، الإجابة الصح بتظهر لما تطلبها ومفيش نتيجة بتتسجل'
                        : 'Review only. Reveal each answer when ready, nothing is recorded'
                      : isArabic
                        ? `جاوبت على ${answeredCount} من ${selected.length}، ومن غير مؤقت`
                        : `Answered ${answeredCount} of ${selected.length}, with no timer`}
                </p>
              </div>
              <button
                type="button"
                onClick={requestClose}
                aria-label={isArabic ? 'إغلاق' : 'Close'}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {phase === 'loading' ? (
              <p
                role="status"
                className="px-4 py-8 text-xs text-slate-600 flex items-center justify-center gap-2"
              >
                <span
                  className="inline-block w-3.5 h-3.5 rounded-full border-2 border-slate-300 border-t-brand-blue animate-spin"
                  aria-hidden="true"
                />
                {isArabic ? 'بنجهز أسئلة الاختبار…' : 'Preparing the check questions…'}
              </p>
            ) : (
              <div className="px-4 py-3 space-y-5">
                {selected.map((item, index) => {
                  const question = item.question;
                  const wrong = results ? wrongIds.has(question.id) : false;
                  return (
                    <div key={question.id} className="space-y-2">
                      <p className="text-[10px] font-bold text-slate-500">
                        {subjectLabel(item.subject, isArabic)}
                        {' · '}
                        <span {...dirProps(item.lessonTitle)}>{item.lessonTitle}</span>
                        {' · '}
                        {isPrintedQuestion(question)
                          ? isArabic
                            ? 'من كتاب الوزارة'
                            : 'From the Ministry book'
                          : isArabic
                            ? 'تدريب مولد من نص الدرس'
                            : 'Practice generated from the lesson text'}
                      </p>
                      {question.image && (
                        <img
                          src={question.image}
                          alt={isArabic ? 'شكل من صفحة الكتاب' : 'Figure from the book page'}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-auto max-h-[60svh] object-contain rounded-xl border border-line bg-white"
                        />
                      )}
                      <p
                        className="text-xs font-semibold text-slate-800 leading-relaxed"
                        {...dirProps(question.prompt)}
                      >
                        {startsWithNumber(question.prompt)
                          ? question.prompt
                          : `${index + 1}. ${question.prompt}`}
                      </p>
                      {review && phase === 'running' ? (
                        <>
                          {question.format === 'mcq' && question.options && (
                            <ul className="grid grid-cols-1 gap-1.5">
                              {question.options.map(option => (
                                <li
                                  key={option}
                                  className="min-h-[44px] flex items-center px-3 py-2 rounded-xl border border-line bg-surface text-xs text-slate-700"
                                  {...dirProps(option)}
                                >
                                  {option}
                                </li>
                              ))}
                            </ul>
                          )}
                          {revealed[question.id] ? (
                            <p
                              className="rounded-xl border border-line bg-surface px-3 py-2 text-[11px] text-slate-700 leading-relaxed"
                              {...dirProps(question.answer)}
                            >
                              {isArabic ? `الصح: ${question.answer}` : `Answer: ${question.answer}`}
                            </p>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealed(current => ({ ...current, [question.id]: true }))
                              }
                              className="min-h-[44px] px-3 rounded-xl border border-line text-[11px] font-bold text-brand-blue-dark"
                            >
                              {isArabic ? 'اعرض الإجابة' : 'Show the answer'}
                            </button>
                          )}
                        </>
                      ) : question.format === 'mcq' && question.options ? (
                        <div
                          className="grid grid-cols-1 gap-1.5"
                          role="radiogroup"
                          aria-label={question.prompt}
                        >
                          {question.options.map(option => {
                            const picked = answers[question.id] === option;
                            return (
                              <button
                                key={option}
                                type="button"
                                role="radio"
                                aria-checked={picked}
                                disabled={phase === 'done'}
                                onClick={() =>
                                  setAnswers(current => ({ ...current, [question.id]: option }))
                                }
                                className={`text-start min-h-[44px] px-3 py-2 rounded-xl border text-xs ${
                                  picked
                                    ? 'border-brand-blue bg-blue-50 text-slate-900 font-bold'
                                    : 'border-line bg-surface text-slate-700'
                                }`}
                                {...dirProps(option)}
                              >
                                {option}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <input
                          aria-label={question.prompt}
                          value={answers[question.id] || ''}
                          onChange={event =>
                            setAnswers(current => ({
                              ...current,
                              [question.id]: event.target.value
                            }))
                          }
                          disabled={phase === 'done'}
                          placeholder={isArabic ? 'اكتب الكلمة الناقصة' : 'Type the missing word'}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line bg-surface text-xs text-slate-900"
                        />
                      )}
                      {results && (
                        <p
                          className={`text-[11px] flex items-center gap-1.5 ${
                            wrong ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {wrong ? (
                            <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {wrong
                            ? isArabic
                              ? `الصح: ${question.answer}`
                              : `Answer: ${question.answer}`
                            : isArabic
                              ? 'صح'
                              : 'Correct'}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="sticky bottom-0 border-t border-line bg-surface-raised px-4 py-3 space-y-2">
              {confirm === 'close' && phase === 'running' && (
                <div className="space-y-2">
                  <p role="alert" className="text-xs text-slate-700 leading-relaxed">
                    {isArabic
                      ? 'لو قفلت دلوقتي المحاولة هتتلغي ومش هتتسجل، والأسئلة اتحسبت على باقتك من لحظة ما ظهرت.'
                      : 'Closing now cancels this attempt and nothing is recorded. The questions already counted against your plan when they appeared.'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirm(null)}
                      className="min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                    >
                      {isArabic ? 'كمل الاختبار' : 'Keep going'}
                    </button>
                    <button
                      type="button"
                      onClick={closeRun}
                      className="min-h-[44px] rounded-xl border border-line text-xs font-bold text-slate-700"
                    >
                      {isArabic ? 'اقفل والغي المحاولة' : 'Close and cancel'}
                    </button>
                  </div>
                </div>
              )}
              {confirm === 'submit' && phase === 'running' && (
                <div className="space-y-2">
                  <p role="alert" className="text-xs text-slate-700 leading-relaxed">
                    {isArabic
                      ? `لسه فيه ${questionsAr(unansweredCount)} من غير إجابة، ودي هتتحسب غلط. تسلم دلوقتي؟`
                      : `${unansweredCount} questions are still unanswered and will count as wrong. Submit now?`}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirm(null)}
                      className="min-h-[44px] rounded-xl border border-line text-xs font-bold text-slate-700"
                    >
                      {isArabic ? 'ارجع جاوب' : 'Go back'}
                    </button>
                    <button
                      type="button"
                      onClick={submit}
                      className="min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                    >
                      {isArabic ? 'سلم دلوقتي' : 'Submit now'}
                    </button>
                  </div>
                </div>
              )}
              {phase === 'running' && !confirm && review && (
                <button
                  type="button"
                  onClick={closeRun}
                  className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                >
                  {isArabic ? 'خلصت مراجعة' : 'Done reviewing'}
                </button>
              )}
              {phase === 'running' && !confirm && !review && (
                <button
                  type="button"
                  onClick={() => (unansweredCount > 0 ? setConfirm('submit') : submit())}
                  className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                >
                  {isArabic ? 'سلم الاختبار' : 'Submit the check'}
                </button>
              )}
              {phase === 'done' && resultView && (
                <div className="space-y-2">
                  <p role="status" className="text-xs font-bold text-slate-800 leading-relaxed">
                    {resultView.showScore
                      ? isArabic
                        ? `نتيجتك: ${resultView.correct} من ${resultView.total} (${resultView.percent}٪). النتيجة اتسجلت، وتشخيص المواد وخطتك هيتوزنوا عليها.`
                        : `Score: ${resultView.correct} of ${resultView.total} (${resultView.percent}%). Recorded, and your subject diagnostic and plan will lean on it.`
                      : isArabic
                        ? 'خلص الاختبار واتسجل. تفاصيل النتيجة في تقرير ولي الأمر، ومراجعة كل سؤال فوق، وخطتك هتتوزن على النتيجة.'
                        : 'Check finished and recorded. The detailed result is in the guardian report, every question is reviewed above, and your plan will lean on the result.'}
                    {resultView.showScore && resultView.subjects && resultView.subjects.length > 1 && (
                      <span className="block text-[11px] font-normal text-slate-500">
                        {resultView.subjects
                          .map(
                            row =>
                              `${subjectLabel(row.subject, isArabic)}: ${row.correct}/${row.total}`
                          )
                          .join(' · ')}
                      </span>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {onNextStep && (
                      <button
                        type="button"
                        onClick={() => {
                          closeRun();
                          onNextStep();
                        }}
                        className="min-h-[44px] flex-1 rounded-xl bg-brand-blue px-4 text-xs font-bold text-white"
                      >
                        {isArabic ? 'شوف خطتك' : 'See your plan'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={closeRun}
                      className="min-h-[44px] flex-1 rounded-xl border border-line px-4 text-xs font-bold text-slate-700"
                    >
                      {isArabic ? 'تمام' : 'Done'}
                    </button>
                  </div>
                </div>
              )}
              {phase === 'loading' && (
                <button
                  type="button"
                  onClick={closeRun}
                  className="w-full min-h-[44px] rounded-xl border border-line text-xs font-bold text-slate-700"
                >
                  {isArabic ? 'إلغاء' : 'Cancel'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

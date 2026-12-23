import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Timer, X } from 'lucide-react';
import { loadBank } from '../../data/questions';
import { dirProps } from '../../lib/bidi';
import { QuestionPassage } from './QuestionPassage';
import { cairoTodayIso } from '../../lib/examCountdown';
import {
  buildSimulationSpec,
  gradeSimulation,
  selectSimulationQuestions,
  simulationDurationSeconds,
  simulationResultView,
  MIN_SIMULATION_QUESTIONS,
  SIMULATION_COUNTS,
  type SelectedSimulationQuestion,
  type SimulationLessonResult,
  type SimulationResults
} from '../../lib/examSimulation';
import type { PlanLimits } from '../../lib/plans';
import type { HiddenByLesson, BankMeta } from '../../lib/questionIndex';
import { fetchBookReviews } from '../../lib/questionReviews';
import { isPrintedQuestion, startsWithNumber, type GeneratedQuestion } from '../../lib/questions';
import { applyReviews } from '../../lib/reviewMerge';
import { subjectLabel } from '../../lib/subjects';
import { limitNotice, questionsAr, type UsageCounters } from '../../lib/tierGates';
import type { QuizResult, StudySession, SubscriptionPlan } from '../../types';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { useModalEscape } from '../../lib/useModalEscape';
import { LimitNotice } from './LimitNotice';
import { SourceBookNote } from './SourceBookNote';

interface Props {
  isArabic: boolean;
  /** بنوك الطالب بعد الفلترة، زي ما صفحة الأسئلة شايفاها */
  metas: BankMeta[];
  hiddenByLesson?: HiddenByLesson;
  /** جلسات الخطة كلها: المكتملة منها هي مادة المحاكاة */
  sessions: StudySession[];
  quizResults: QuizResult[] | null | undefined;
  studentId?: string;
  plan: SubscriptionPlan;
  limits: PlanLimits;
  usage: UsageCounters;
  /** تقارير ولي الأمر مشمولة في الباقة؟ الدرجة بتروح له هو، مش للطالب */
  guardianReportingInPlan: boolean;
  /**
   * الأسئلة اتعرضت فعلا والمؤقت بدأ: الامتحان والأسئلة بيتحسبوا على
   * الباقة مرة واحدة هنا، زي امتحان الدرس بالظبط.
   */
  onBegin: (servedCount: number) => void;
  /** نتيجة كل درس لوحده بعد التسليم، مرة واحدة بس */
  onFinish: (perLesson: SimulationLessonResult[]) => void;
  onSeePlans?: () => void;
}

type Phase = 'idle' | 'loading' | 'running' | 'done';

const clockLabel = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

const minutesLabel = (seconds: number, isArabic: boolean): string => {
  const minutes = Math.round(seconds / 60);
  if (!isArabic) return `${minutes} min`;
  return minutes === 1 ? 'دقيقة واحدة' : minutes === 2 ? 'دقيقتين' : `${minutes} دقيقة`;
};

/**
 * محاكاة امتحان مختلط مؤقتة من دروس الطالب خلصها أو ضعيف فيها.
 *
 * المؤقت مش بيقف: لا زرار إيقاف ولا إيقاف مع تبديل التبويب، والوقت
 * بيتحسب من لحظة البدء نفسها. لما الوقت يخلص الامتحان بيتسلم لوحده
 * واللي ما اتجاوبش بيتحسب غلط. القفل في النص إلغاء للمحاولة من
 * غير تسجيل، بس الامتحان بيكون اتحسب على الباقة من لحظة ما الأسئلة
 * اتعرضت، وده بيتقال للطالب قبل ما يقفل.
 */
export const ExamSimulationCard: React.FC<Props> = ({
  isArabic,
  metas,
  hiddenByLesson,
  sessions,
  quizResults,
  studentId,
  plan,
  limits,
  usage,
  guardianReportingInPlan,
  onBegin,
  onFinish,
  onSeePlans
}) => {
  const [requested, setRequested] = useState<number>(SIMULATION_COUNTS[0]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState<SelectedSimulationQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [deadline, setDeadline] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [results, setResults] = useState<SimulationResults | null>(null);
  const [confirm, setConfirm] = useState<'close' | 'submit' | null>(null);
  const runId = useRef(0);
  const submitted = useRef(false);
  const dialogRef = useDialogFocus<HTMLDivElement>(phase === 'running' || phase === 'done' || phase === 'loading');

  const spec = useMemo(
    () =>
      buildSimulationSpec({
        metas,
        hiddenByLesson,
        sessions,
        quizResults,
        requestedCount: requested,
        limits,
        usage,
        now: new Date(),
        // بذرة اليوم: نفس أسئلة النهارده لو الصفحة اتحدثت أو المحاولة اتعادت
        seed: `${studentId || 'student'}|${cairoTodayIso()}`
      }),
    [metas, hiddenByLesson, sessions, quizResults, requested, limits, usage, studentId]
  );

  const remainingSeconds = deadline ? Math.max(0, (deadline - nowMs) / 1000) : 0;
  const answeredCount = selected.filter(item => (answers[item.question.id] || '').trim()).length;
  const unansweredCount = selected.length - answeredCount;

  const submit = useCallback(() => {
    if (submitted.current || selected.length === 0) return;
    submitted.current = true;
    const graded = gradeSimulation(selected, answers);
    setResults(graded);
    setPhase('done');
    setConfirm(null);
    onFinish(graded.perLesson);
  }, [selected, answers, onFinish]);

  // المؤقت من لحظة البدء: تبديل التبويب أو قفل الشاشة ما بيوقفهوش
  useEffect(() => {
    if (phase !== 'running' || !deadline) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [phase, deadline]);

  useEffect(() => {
    if (phase === 'running' && deadline && nowMs >= deadline) submit();
  }, [phase, deadline, nowMs, submit]);

  const closeRun = useCallback(() => {
    runId.current += 1;
    setPhase('idle');
    setSelected([]);
    setAnswers({});
    setDeadline(null);
    setResults(null);
    setConfirm(null);
    submitted.current = false;
  }, []);

  const requestClose = useCallback(() => {
    if (phase === 'running') setConfirm('close');
    else closeRun();
  }, [phase, closeRun]);
  useModalEscape(phase !== 'idle', requestClose);

  const start = async () => {
    if (spec.status !== 'ready' || phase === 'loading' || phase === 'running') return;
    const run = runId.current + 1;
    runId.current = run;
    setLoadError(false);
    setPhase('loading');
    try {
      const bookKeys = [...new Set(spec.allocations.flatMap(subject => subject.lessons.map(lesson => lesson.bookKey)))];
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
      const picked = selectSimulationQuestions(spec, pools);
      if (picked.length < MIN_SIMULATION_QUESTIONS) {
        setPhase('idle');
        setLoadError(true);
        return;
      }
      submitted.current = false;
      setSelected(picked);
      setAnswers({});
      setResults(null);
      setConfirm(null);
      setNowMs(Date.now());
      setDeadline(Date.now() + simulationDurationSeconds(picked.length) * 1000);
      setPhase('running');
      // الأسئلة اتعرضت: الامتحان بيتحسب على الباقة من اللحظة دي
      onBegin(picked.length);
    } catch {
      if (runId.current !== run) return;
      setPhase('idle');
      setLoadError(true);
    }
  };

  const resultView = results
    ? simulationResultView({
        correct: results.correct,
        total: results.total,
        guardianReportingInPlan
      })
    : null;
  const wrongIds = useMemo(() => {
    if (!results) return new Set<string>();
    return new Set(
      results.perLesson.flatMap(lesson =>
        lesson.outcomes.filter(outcome => !outcome.correct).map(outcome => outcome.questionId)
      )
    );
  }, [results]);
  const subjectBreakdown = useMemo(() => {
    if (!results || !resultView?.showScore) return [];
    const bySubject = new Map<string, { correct: number; total: number }>();
    for (const lesson of results.perLesson) {
      const row = bySubject.get(lesson.subject) ?? { correct: 0, total: 0 };
      row.correct += lesson.correct;
      row.total += lesson.total;
      bySubject.set(lesson.subject, row);
    }
    return [...bySubject.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [results, resultView?.showScore]);

  const capNotes: string[] = [];
  if (spec.status === 'ready' && spec.totalQuestions < spec.requested) {
    if (spec.cappedBy.includes('daily')) {
      capNotes.push(
        isArabic
          ? `باقي لك ${questionsAr(Math.max(0, Math.floor(spec.dailyLeft)))} من حد أسئلة اليوم، فالامتحان هيبقى ${questionsAr(spec.totalQuestions)} بس.`
          : `You have ${Math.max(0, Math.floor(spec.dailyLeft))} questions left today, so this exam will have ${spec.totalQuestions}.`
      );
    } else if (spec.cappedBy.includes('bank')) {
      capNotes.push(
        isArabic
          ? `المتاح من دروسك اللي خلصتها ${questionsAr(spec.availableTotal)} بس دلوقتي، فالامتحان هيبقى ${questionsAr(spec.totalQuestions)}.`
          : `Only ${spec.availableTotal} questions are ready from the lessons you finished, so this exam will have ${spec.totalQuestions}.`
      );
    }
  }

  return (
    <section
      aria-label={isArabic ? 'محاكاة امتحان' : 'Exam simulation'}
      className="rounded-2xl border border-line bg-surface-raised p-4 space-y-3"
    >
      <div className="flex items-start gap-2">
        <Timer className="w-4 h-4 text-brand-blue shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="text-sm font-black text-slate-900">
            {isArabic ? 'محاكاة امتحان' : 'Exam simulation'}
          </h2>
          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
            {isArabic
              ? 'أسئلة مختلطة من دروس خلصتها، بمؤقت ما بيقفش، وبتتسلم لوحدها لما الوقت يخلص.'
              : 'Mixed questions from lessons you finished, on a timer that does not pause. It submits itself when time runs out.'}
          </p>
        </div>
      </div>

      {spec.status === 'empty' && (
        <p className="text-xs text-slate-600 leading-relaxed">
          {isArabic
            ? 'لسه مفيش دروس خلصتها عليها أسئلة جاهزة. خلص جلسة من خطتك الأول، وبعدها المحاكاة هتتبني من اللي ذاكرته فعلا.'
            : 'No finished lessons with ready questions yet. Finish a session from your plan first, and the simulation will be built from what you actually studied.'}
        </p>
      )}

      {spec.status === 'insufficient' && (
        <p className="text-xs text-slate-600 leading-relaxed">
          {isArabic
            ? `المتاح من دروسك اللي خلصتها ${questionsAr(spec.availableTotal)} بس، وده أقل من امتحان له معنى. ذاكر دروس أكتر وارجع.`
            : `Only ${spec.availableTotal} questions are ready from your finished lessons, too few for a real exam. Study more lessons and come back.`}
        </p>
      )}

      {(spec.status === 'exam-blocked' || spec.status === 'daily-blocked') && spec.limitReason && (
        <LimitNotice text={limitNotice(plan, spec.limitReason, isArabic)} isArabic={isArabic} onSeePlans={onSeePlans} />
      )}

      {spec.status === 'ready' && (
        <>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={isArabic ? 'عدد الأسئلة' : 'Number of questions'}>
            {SIMULATION_COUNTS.map(count => (
              <button
                key={count}
                type="button"
                role="radio"
                aria-checked={requested === count}
                onClick={() => setRequested(count)}
                className={`min-h-[44px] rounded-xl border px-2 py-1.5 text-xs ${
                  requested === count
                    ? 'border-brand-blue bg-blue-50 text-slate-900 font-bold'
                    : 'border-line bg-surface text-slate-700'
                }`}
              >
                {isArabic ? questionsAr(count) : `${count} questions`}
                <span className="block text-[10px] font-normal text-slate-500">
                  {minutesLabel(simulationDurationSeconds(count), isArabic)}
                </span>
              </button>
            ))}
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">
            {isArabic
              ? `الامتحان ده ${questionsAr(spec.totalQuestions)} في ${minutesLabel(spec.durationSeconds, true)}، متوزعة على موادك حسب اللي ذاكرته: `
              : `This exam has ${spec.totalQuestions} questions in ${minutesLabel(spec.durationSeconds, false)}, split across your subjects by what you studied: `}
            {spec.allocations
              .map(subject => `${subjectLabel(subject.subject, isArabic)} ${subject.count}`)
              .join(' · ')}
          </p>
          {capNotes.map(note => (
            <p key={note} className="text-[11px] text-amber-800 leading-relaxed">
              {note}
            </p>
          ))}
          {loadError && (
            <p role="alert" className="text-xs text-rose-700">
              {isArabic
                ? 'أسئلة المحاكاة ما نزلتش. الامتحان ما اتحسبش على باقتك، جرّب تاني.'
                : 'The simulation questions did not load. Nothing was counted against your plan, try again.'}
            </p>
          )}
          <button
            type="button"
            onClick={() => void start()}
            disabled={phase === 'loading'}
            className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold disabled:opacity-50"
          >
            {phase === 'loading'
              ? isArabic
                ? 'بنجهّز الامتحان…'
                : 'Preparing the exam…'
              : isArabic
                ? 'ابدأ المحاكاة'
                : 'Start the simulation'}
          </button>
        </>
      )}

      {phase !== 'idle' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3">
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="exam-simulation-title"
            className="w-full max-w-lg max-h-[92svh] overflow-y-auto rounded-2xl bg-surface-raised border border-line shadow-lg"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface-raised px-4 py-3">
              <div className="min-w-0">
                <h2 id="exam-simulation-title" className="text-sm font-black text-slate-900">
                  {isArabic ? 'محاكاة امتحان' : 'Exam simulation'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {phase === 'done'
                    ? isArabic
                      ? 'خلصت المحاكاة، راجع إجاباتك تحت'
                      : 'Simulation done, review your answers below'
                    : isArabic
                      ? `جاوبت على ${answeredCount} من ${selected.length}، والمؤقت ما بيقفش`
                      : `Answered ${answeredCount} of ${selected.length}. The timer does not pause`}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {phase === 'running' && (
                  <span
                    role="timer"
                    aria-label={isArabic ? `الوقت الباقي ${clockLabel(remainingSeconds)}` : `Time left ${clockLabel(remainingSeconds)}`}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-black ${
                      remainingSeconds <= 60
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-line bg-surface text-slate-800'
                    }`}
                  >
                    <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                    {clockLabel(remainingSeconds)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label={isArabic ? 'إغلاق' : 'Close'}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {phase === 'loading' ? (
              <p role="status" className="px-4 py-8 text-xs text-slate-600 flex items-center justify-center gap-2">
                <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-slate-300 border-t-brand-blue animate-spin" aria-hidden="true" />
                {isArabic ? 'بنجهّز أسئلة الامتحان…' : 'Preparing the exam questions…'}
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
                            ? 'تدريب مولّد من نص الدرس'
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
                      <QuestionPassage passage={question.passage} isArabic={isArabic} />
                      <p className="text-xs font-semibold text-slate-800 leading-relaxed" {...dirProps(question.prompt)}>
                        {startsWithNumber(question.prompt) ? question.prompt : `${index + 1}. ${question.prompt}`}
                      </p>
                      <SourceBookNote question={question} isArabic={isArabic} />
                      {question.format === 'mcq' && question.options ? (
                        <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label={question.prompt}>
                          {question.options.map(option => {
                            const picked = answers[question.id] === option;
                            return (
                              <button
                                key={option}
                                type="button"
                                role="radio"
                                aria-checked={picked}
                                disabled={phase === 'done'}
                                onClick={() => setAnswers(current => ({ ...current, [question.id]: option }))}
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
                            setAnswers(current => ({ ...current, [question.id]: event.target.value }))
                          }
                          disabled={phase === 'done'}
                          placeholder={isArabic ? 'اكتب الكلمة الناقصة' : 'Type the missing word'}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line bg-surface text-xs text-slate-900"
                        />
                      )}
                      {results && (
                        <p className={`text-[11px] flex items-center gap-1.5 ${wrong ? 'text-rose-700' : 'text-emerald-700'}`}>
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
                      ? 'لو قفلت دلوقتي المحاولة هتتلغي ومش هتتسجل، والامتحان اتحسب على باقتك من لحظة ما الأسئلة ظهرت.'
                      : 'Closing now cancels this attempt and nothing is recorded. The exam already counted against your plan when the questions appeared.'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirm(null)}
                      className="min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                    >
                      {isArabic ? 'كمّل الامتحان' : 'Keep going'}
                    </button>
                    <button
                      type="button"
                      onClick={closeRun}
                      className="min-h-[44px] rounded-xl border border-line text-xs font-bold text-slate-700"
                    >
                      {isArabic ? 'اقفل واخسر المحاولة' : 'Close and lose it'}
                    </button>
                  </div>
                </div>
              )}
              {confirm === 'submit' && phase === 'running' && (
                <div className="space-y-2">
                  <p role="alert" className="text-xs text-slate-700 leading-relaxed">
                    {isArabic
                      ? `لسه فيه ${questionsAr(unansweredCount)} من غير إجابة، ودي هتتحسب غلط. تسلّم دلوقتي؟`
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
                      {isArabic ? 'سلّم دلوقتي' : 'Submit now'}
                    </button>
                  </div>
                </div>
              )}
              {phase === 'running' && !confirm && (
                <button
                  type="button"
                  onClick={() => (unansweredCount > 0 ? setConfirm('submit') : submit())}
                  className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                >
                  {isArabic ? 'سلّم الامتحان' : 'Submit the exam'}
                </button>
              )}
              {phase === 'done' && resultView && (
                <div className="flex items-center justify-between gap-3">
                  <span role="status" className="text-xs font-bold text-slate-800 leading-relaxed">
                    {resultView.showScore
                      ? isArabic
                        ? `نتيجتك: ${resultView.correct} من ${resultView.total} (${resultView.percent}٪)`
                        : `Score: ${resultView.correct} of ${resultView.total} (${resultView.percent}%)`
                      : isArabic
                        ? 'خلصت المحاكاة واتسجلت. تفاصيل النتيجة في تقرير ولي الأمر، ومراجعة كل سؤال فوق.'
                        : 'Simulation finished and recorded. The detailed result is in the guardian report, and every question is reviewed above.'}
                    {subjectBreakdown.length > 1 && (
                      <span className="block text-[11px] font-normal text-slate-500">
                        {subjectBreakdown
                          .map(([subject, row]) => `${subjectLabel(subject, isArabic)}: ${row.correct}/${row.total}`)
                          .join(' · ')}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={closeRun}
                    className="min-h-[44px] px-4 shrink-0 rounded-xl bg-brand-blue text-white text-xs font-bold"
                  >
                    {isArabic ? 'تمام' : 'Done'}
                  </button>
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

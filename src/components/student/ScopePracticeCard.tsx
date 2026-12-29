import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Layers, RefreshCw, X } from 'lucide-react';
import { loadBank } from '../../data/questions';
import type { StageCurriculum } from '../../data/curriculum';
import { dirProps } from '../../lib/bidi';
import { gradeSimulation, type SimulationLessonResult } from '../../lib/examSimulation';
import type { PlanLimits } from '../../lib/plans';
import { isUnlimited, planDisplayName } from '../../lib/plans';
import type { BankMeta, HiddenByLesson } from '../../lib/questionIndex';
import type { QuestionBank } from '../../lib/questions';
import {
  allocatePractice,
  buildPracticeTree,
  normalizePracticeCount,
  planPractice,
  practiceSeed,
  PRACTICE_COUNTS,
  scopeLessons,
  selectPracticeQuestions,
  type PracticeQuestion,
  type PracticeScope,
  type PracticeTree
} from '../../lib/scopePractice';
import { limitNotice, questionsAr, type UsageCounters } from '../../lib/tierGates';
import type { SubscriptionPlan } from '../../types';
import { cairoTodayIso } from '../../lib/examCountdown';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { useModalEscape } from '../../lib/useModalEscape';
import { LimitNotice } from './LimitNotice';
import { QuestionPassage } from './QuestionPassage';
import { SourceBookNote } from './SourceBookNote';

interface Props {
  isArabic: boolean;
  /** بنوك الطالب بعد كل الفلاتر (`banksForStudent`) — يعني مواد اختياره بس */
  metas: BankMeta[];
  hiddenByLesson?: HiddenByLesson;
  curriculum?: StageCurriculum | null;
  stageId?: string;
  plan: SubscriptionPlan;
  limits: PlanLimits;
  usage: UsageCounters;
  studentId?: string;
  /** النهاردة بتوقيت الطالب — بذرة التدريب اليومية */
  today?: string;
  /** معاينة أدمن: العرض شغال بس مفيش تسجيل */
  readOnly?: boolean;
  /** الأسئلة اتعرضت فعلًا: الامتحان والأسئلة بيتحسبوا على الباقة مرة واحدة */
  onBegin: (servedCount: number, mode: 'exam' | 'practice' | 'review') => void;
  /** نتيجة كل درس بعد التسليم، عشان الضعف ودفتر الأخطاء ياخدوا حقهم */
  onFinish: (results: SimulationLessonResult[]) => void;
  onSeePlans?: () => void;
}

type Phase = 'idle' | 'loading' | 'running' | 'done';

/**
 * جمع عربي مبسّط للعدّادات: «مادتين» / «٣ مواد» / «١١ مادة» بدل «2 مادة».
 * من ١١ وطالع العربي بيرجع للمفرد، فالصيغة الرابعة مش زيادة.
 */
const countAr = (n: number, one: string, two: string, many: string, singular: string): string =>
  n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${many}` : `${n} ${singular}`;
const subjectsText = (n: number, isArabic: boolean): string =>
  isArabic ? countAr(n, 'مادة واحدة', 'مادتين', 'مواد', 'مادة') : `${n} subject${n === 1 ? '' : 's'}`;
const chaptersText = (n: number, isArabic: boolean): string =>
  isArabic ? countAr(n, 'باب واحد', 'بابين', 'أبواب', 'باب') : `${n} chapter${n === 1 ? '' : 's'}`;
const lessonsText = (n: number, isArabic: boolean): string =>
  isArabic ? countAr(n, 'درس واحد', 'درسين', 'دروس', 'درس') : `${n} lesson${n === 1 ? '' : 's'}`;
const numberText = (n: number): string => n.toLocaleString('en-US');
/** عنوان الدرس من البنك بيبدأ أحيانًا بعلامة من فهرس الكتاب («* المساء») — مش جزء من الاسم */
const cleanTitle = (title: string): string => {
  const trimmed = String(title ?? '').replace(/^[\s*•\-–—]+/, '').trim();
  return trimmed || String(title ?? '');
};

const scopeLabel = (scope: PracticeScope, tree: PracticeTree, isArabic: boolean): string => {
  if (scope.kind === 'subject') {
    const subject = tree.subjects.find(item => item.id === scope.subject);
    return isArabic ? subject?.labelAr ?? '' : subject?.labelEn ?? '';
  }
  if (scope.kind === 'chapter') {
    for (const subject of tree.subjects) {
      const chapter = subject.chapters.find(item => item.id === scope.chapterId);
      if (chapter) return isArabic ? chapter.titleAr || subject.labelAr : chapter.titleEn || subject.labelEn;
    }
    return '';
  }
  if (scope.kind === 'lesson') {
    for (const subject of tree.subjects) {
      for (const lesson of [...subject.chapters.flatMap(chapter => chapter.lessons), ...subject.loose]) {
        if (lesson.lessonId === scope.lessonId) return cleanTitle(lesson.lessonTitle);
      }
    }
    return '';
  }
  return isArabic ? 'المنهج كله' : 'The whole curriculum';
};

/**
 * «تدريب شامل»: أسئلة على المنهج كله أو على جزء يختاره الطالب.
 *
 * الشاشة كانت بتفتح درس واحد بس، فمفيش طريقة تحل على المنهج كله ولا على باب،
 * ومفيش حاجة بتقول للسؤال هو من أنهي درس وهو مختلط. الكارت ده بيسأل الطالب
 * النطاق (المنهج كله / مادة / باب / درس) والعدد، وبياخد أسئلة موزّعة على النطاق
 * بالبذرة اليومية، وكل سؤال بيتكتب تحته الدرس والمادة.
 *
 * البوابات زي ما هي: النطاق «المنهج كله» معناه كل المنهج **بتاع المواد اللي
 * الطالب اختارها** (البنوك وصلت هنا مفلترة)، وحد الدرس وحد اليوم والامتحان
 * بيتحسبوا من `PLAN_LIMITS` زي كويز الدرس بالظبط.
 */
export const ScopePracticeCard: React.FC<Props> = ({
  isArabic,
  metas,
  hiddenByLesson,
  curriculum = null,
  stageId,
  plan,
  limits,
  usage,
  studentId,
  today,
  readOnly = false,
  onBegin,
  onFinish,
  onSeePlans
}) => {
  const day = today || cairoTodayIso();
  const [expanded, setExpanded] = useState(false);
  const [scope, setScope] = useState<PracticeScope>({ kind: 'all' });
  const [pickedSubject, setPickedSubject] = useState<string | null>(null);
  const [pickedChapter, setPickedChapter] = useState<string | null>(null);
  const [count, setCount] = useState<number>(PRACTICE_COUNTS[0]);
  const [nonce, setNonce] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [session, setSession] = useState<{
    items: PracticeQuestion[];
    mode: 'exam' | 'practice' | 'review';
    planned: number;
  } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [step, setStep] = useState(0);
  const [results, setResults] = useState<ReturnType<typeof gradeSimulation> | null>(null);
  const [loadError, setLoadError] = useState(false);
  const reported = useRef(false);
  const dialogRef = useDialogFocus<HTMLDivElement>(phase !== 'idle');

  const tree = useMemo(
    () => buildPracticeTree({ metas, hiddenByLesson, curriculum, stageId }),
    [metas, hiddenByLesson, curriculum, stageId]
  );
  const lessons = useMemo(() => scopeLessons(tree, scope), [tree, scope]);
  const practicePlan = useMemo(
    () => planPractice({ lessons, limits, usage, requested: count, now: new Date() }),
    [lessons, limits, usage, count]
  );
  const seed = useMemo(
    () => practiceSeed({ studentId, day, scope, nonce }),
    [studentId, day, scope, nonce]
  );
  const allocations = useMemo(
    () => allocatePractice({ plan: practicePlan, lessons, seed }),
    [practicePlan, lessons, seed]
  );
  const plannedLessons = allocations.length;
  const plannedQuestions = allocations.reduce((sum, item) => sum + item.count, 0);

  const close = React.useCallback(() => {
    setPhase('idle');
    setSession(null);
    setAnswers({});
    setRevealed({});
    setStep(0);
    setResults(null);
    setLoadError(false);
  }, []);
  useModalEscape(phase !== 'idle', close);

  // تسجيل النتيجة مرة واحدة لكل محاولة، وكل درس بحقه
  useEffect(() => {
    if (!results || reported.current) return;
    reported.current = true;
    onFinish(results.perLesson);
  }, [results, onFinish]);

  const start = async () => {
    if (practicePlan.served <= 0) return;
    setPhase('loading');
    setLoadError(false);
    reported.current = false;
    const bookKeys = [...new Set(allocations.map(item => item.lesson.bookKey))];
    try {
      const loaded = await Promise.all(bookKeys.map(async key => [key, await loadBank(key)] as const));
      const pools = new Map<string, QuestionBank>(loaded);
      const items = selectPracticeQuestions({
        allocations,
        pools,
        seed,
        perLessonCap: limits.maxQuestionsPerLesson
      });
      if (items.length === 0) {
        setLoadError(true);
        setPhase('idle');
        return;
      }
      setSession({ items, mode: practicePlan.mode, planned: plannedQuestions });
      setAnswers({});
      setRevealed({});
      setStep(0);
      setResults(null);
      setPhase('running');
      if (!readOnly) onBegin(items.length, practicePlan.mode);
    } catch {
      setLoadError(true);
      setPhase('idle');
    }
  };

  const submit = () => {
    if (!session) return;
    const graded = gradeSimulation(session.items, answers);
    setResults(graded);
    setPhase('done');
  };

  const shuffle = () => {
    setNonce(value => value + 1);
    setResults(null);
    setPhase('idle');
    setSession(null);
  };

  if (tree.lessons === 0 || tree.graded === 0) {
    return (
      <div className="rounded-2xl border border-line bg-surface-raised px-3 py-3">
        <p className="text-xs font-black text-slate-800 flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-slate-500" aria-hidden="true" />
          {isArabic ? 'تدريب شامل' : 'Full-curriculum practice'}
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          {isArabic
            ? 'لسه مفيش أسئلة قابلة للحل في المواد اللي اخترتها. أول ما تنزل، التدريب الشامل بيفتح هنا.'
            : 'No solvable questions in the subjects you picked yet. Full practice opens here once they land.'}
        </p>
      </div>
    );
  }

  const limitBits: string[] = [];
  if (!isUnlimited(limits.maxQuestionsPerLesson)) {
    limitBits.push(
      isArabic
        ? `أول ${limits.maxQuestionsPerLesson} أسئلة من كل درس`
        : `the first ${limits.maxQuestionsPerLesson} questions of each lesson`
    );
  }
  if (!isUnlimited(limits.maxQuestionsPerDay)) {
    limitBits.push(isArabic ? `${limits.maxQuestionsPerDay} سؤال في اليوم` : `${limits.maxQuestionsPerDay} questions a day`);
  }
  const limitsLine = limitBits.length
    ? isArabic
      ? `الحدود اللي شغالة عليك: ${limitBits.join('، و')}.`
      : `Limits in force: ${limitBits.join(', and ')}.`
    : isArabic
      ? 'باقتك من غير حد على عدد الأسئلة.'
      : 'Your plan has no cap on the number of questions.';

  const currentSubject = pickedSubject ?? tree.subjects[0]?.id ?? null;
  const subjectNode = tree.subjects.find(item => item.id === currentSubject) ?? null;
  const chapterNode = subjectNode?.chapters.find(item => item.id === pickedChapter) ?? null;
  const lessonOptions = chapterNode
    ? chapterNode.lessons
    : subjectNode
      ? [...subjectNode.chapters.flatMap(chapter => chapter.lessons), ...subjectNode.loose]
      : [];

  const pick = (next: PracticeScope) => {
    setScope(next);
    setResults(null);
    setPhase('idle');
    setSession(null);
  };

  const served = practicePlan.served;
  // سطر الباقة بيتجمّد على وضع المحاولة اللي بدأت: بعد ما الجلسة تبدأ العدّاد
  // بيتغيّر، والسطر ما ينفعش يقلب «امتحان» لـ«مراجعة» والطالب جوه المحاولة.
  const shownMode = session ? session.mode : practicePlan.mode;
  const planLine = shownMode === 'review'
    ? isArabic
      ? `باقتك (${planDisplayName(plan, true)}) خلص حد امتحاناتها، فالتدريب ده مراجعة: الإجابة بتظهرلك، ومفيش تصحيح ولا تسجيل. ${limitsLine}`
      : `Your ${planDisplayName(plan, false)} plan has used its exams, so this is review: answers show and nothing is graded. ${limitsLine}`
    : shownMode === 'practice'
      ? isArabic
        ? `باقتك (${planDisplayName(plan, true)}) من غير امتحانات، فالتدريب ده بيتصحح وكل غلطة بتتحفظ في دفتر الأخطاء، من غير ما يتحسب امتحان. ${limitsLine}`
        : `Your ${planDisplayName(plan, false)} plan has no exams, so this practice is marked and every mistake goes to your notebook, without counting as an exam. ${limitsLine}`
      : isArabic
        ? `هتاخد ${questionsAr(served)} في امتحان واحد بيتحسب على حد الامتحانات. ${limitsLine}`
        : `You get ${served} questions as one exam that counts against your exam limit. ${limitsLine}`;

  const chapterCount = tree.subjects.reduce((n, subject) => n + subject.chapters.length, 0);
  const scopeSummary = isArabic
    ? `${subjectsText(tree.subjects.length, true)} · ${chaptersText(chapterCount, true)} · ${lessonsText(tree.lessons, true)} · ${numberText(tree.graded)} سؤال مصحح`
    : `${subjectsText(tree.subjects.length, false)} · ${chaptersText(chapterCount, false)} · ${lessonsText(tree.lessons, false)} · ${numberText(tree.graded)} graded questions`;

  const current = session ? session.items[Math.min(step, Math.max(session.items.length - 1, 0))] : null;
  const answered = current ? (answers[current.question.id] || '').trim().length > 0 : false;
  const answeredAll = session ? session.items.every(item => (answers[item.question.id] || '').trim().length > 0) : false;

  return (
    <section className="rounded-2xl border border-brand-blue/30 bg-brand-blue/5">
      <button
        type="button"
        onClick={() => setExpanded(value => !value)}
        aria-expanded={expanded}
        className="w-full min-h-[44px] flex items-center gap-2 px-3 py-2.5 text-start"
      >
        <Layers className="w-4 h-4 text-brand-blue shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-black text-slate-900">
            {isArabic ? 'تدريب شامل على المنهج' : 'Full-curriculum practice'}
          </span>
          <span className="block text-[11px] text-slate-500 break-words">
            {isArabic ? 'أسئلة على المنهج كله، أو على مادة أو باب أو درس تختاره' : 'Questions across the whole curriculum, or a subject, chapter or lesson you pick'}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${expanded ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {!expanded && (
        <p className="px-3 pb-2.5 text-[11px] text-slate-500">{scopeSummary}</p>
      )}

      {expanded && (
        <div className="px-3 pb-3 space-y-2.5">
          <p className="text-[11px] text-slate-500">{scopeSummary}</p>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label={isArabic ? 'نطاق التدريب' : 'Practice scope'}>
            {([
              ['all', isArabic ? 'المنهج كله' : 'Whole curriculum'],
              ['subject', isArabic ? 'مادة' : 'Subject'],
              ['chapter', isArabic ? 'باب' : 'Chapter'],
              ['lesson', isArabic ? 'درس' : 'Lesson']
            ] as Array<[PracticeScope['kind'], string]>).map(([kind, label]) => {
              const active = scope.kind === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (kind === 'all') pick({ kind: 'all' });
                    else if (kind === 'subject' && currentSubject) pick({ kind: 'subject', subject: currentSubject });
                    else if (kind === 'chapter') {
                      const first = chapterNode ?? subjectNode?.chapters[0] ?? null;
                      setPickedChapter(first?.id ?? null);
                      pick({ kind: 'chapter', subject: currentSubject ?? undefined, ...(first ? { chapterId: first.id } : {}) });
                    }
                    else if (kind === 'lesson' && lessonOptions[0]) {
                      pick({ kind: 'lesson', subject: currentSubject ?? undefined, bookKey: lessonOptions[0].bookKey, lessonId: lessonOptions[0].lessonId });
                    }
                  }}
                  className={`min-h-[40px] rounded-xl border px-3 text-[11px] font-bold ${
                    active
                      ? 'border-brand-blue bg-brand-blue text-white'
                      : 'border-slate-200 bg-surface text-slate-600'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {scope.kind !== 'all' && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600" htmlFor="practice-subject">
                {isArabic ? 'المادة' : 'Subject'}
              </label>
              <select
                id="practice-subject"
                value={currentSubject ?? ''}
                onChange={event => {
                  const subject = event.target.value;
                  setPickedSubject(subject);
                  setPickedChapter(null);
                  const node = tree.subjects.find(item => item.id === subject);
                  if (scope.kind === 'subject') pick({ kind: 'subject', subject });
                  else if (scope.kind === 'chapter' && node?.chapters[0]) {
                    setPickedChapter(node.chapters[0].id);
                    pick({ kind: 'chapter', subject, chapterId: node.chapters[0].id });
                  } else if (scope.kind === 'chapter' || scope.kind === 'lesson') {
                    const first = node ? [...node.chapters.flatMap(chapter => chapter.lessons), ...node.loose][0] : undefined;
                    if (first) pick({ kind: 'lesson', subject, bookKey: first.bookKey, lessonId: first.lessonId });
                  }
                }}
                className="w-full min-h-[44px] rounded-xl border border-line bg-surface px-2 text-xs text-slate-800"
              >
                {tree.subjects.map(subject => (
                  <option key={subject.id} value={subject.id}>
                    {isArabic ? subject.labelAr : subject.labelEn} ({subject.graded})
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope.kind === 'chapter' && subjectNode && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600" htmlFor="practice-chapter">
                {isArabic ? 'الباب' : 'Chapter'}
              </label>
              {subjectNode.chapters.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  {isArabic ? 'المادة دي مش مقسومة أبواب في منهجك، اختار درس بدل الباب.' : 'This subject has no chapters in your curriculum; pick a lesson instead.'}
                </p>
              ) : (
                <select
                  id="practice-chapter"
                  value={chapterNode?.id ?? subjectNode.chapters[0]?.id ?? ''}
                  onChange={event => {
                    setPickedChapter(event.target.value);
                    pick({ kind: 'chapter', subject: currentSubject ?? undefined, chapterId: event.target.value });
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-line bg-surface px-2 text-xs text-slate-800"
                >
                  {subjectNode.chapters.map((chapter, index) => (
                    <option key={chapter.id} value={chapter.id}>
                      {(isArabic ? chapter.titleAr : chapter.titleEn) || `${isArabic ? 'باب' : 'Chapter'} ${index + 1}`} ({chapter.graded})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {scope.kind === 'lesson' && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600" htmlFor="practice-lesson">
                {isArabic ? 'الدرس' : 'Lesson'}
              </label>
              <select
                id="practice-lesson"
                value={scope.lessonId ?? lessonOptions[0]?.lessonId ?? ''}
                onChange={event => {
                  const lesson = lessonOptions.find(item => item.lessonId === event.target.value);
                  if (lesson) pick({ kind: 'lesson', subject: currentSubject ?? undefined, bookKey: lesson.bookKey, lessonId: lesson.lessonId });
                }}
                className="w-full min-h-[44px] rounded-xl border border-line bg-surface px-2 text-xs text-slate-800"
              >
                {lessonOptions.map(lesson => (
                  <option key={lesson.lessonId} value={lesson.lessonId}>
                    {cleanTitle(lesson.lessonTitle)} ({lesson.graded})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <span className="block text-[11px] font-bold text-slate-600">{isArabic ? 'عدد الأسئلة' : 'Questions'}</span>
            <div className="flex gap-1.5" role="group" aria-label={isArabic ? 'عدد الأسئلة' : 'Number of questions'}>
              {PRACTICE_COUNTS.map(option => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={count === normalizePracticeCount(option)}
                  onClick={() => setCount(option)}
                  className={`min-h-[40px] flex-1 rounded-xl border text-[11px] font-bold ${
                    count === option ? 'border-brand-blue bg-brand-blue text-white' : 'border-slate-200 bg-surface text-slate-600'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-600">
            {isArabic
              ? `النطاق: ${scopeLabel(scope, tree, true)} · ${lessonsText(lessons.length, true)} · هتاخد ${questionsAr(plannedQuestions)} من ${lessonsText(plannedLessons, true)}.`
              : `${scopeLabel(scope, tree, false)} · ${lessonsText(lessons.length, false)} · ${plannedQuestions} questions from ${lessonsText(plannedLessons, false)}.`}
          </p>
          <p className="text-[11px] leading-relaxed text-slate-600">{planLine}</p>

          {practicePlan.cappedBy.includes('daily') && served < practicePlan.requested && served > 0 && (
            <p className="text-[11px] leading-relaxed text-amber-800">
              {isArabic
                ? `باقي من حد اليوم ${questionsAr(served)} بس، فهتاخد ${questionsAr(served)} دلوقتي.`
                : `Only ${served} left of today's limit, so you get ${served} now.`}
            </p>
          )}

          {served === 0 && (
            <LimitNotice
              text={
                practicePlan.dailyLeft <= 0
                  ? limitNotice(plan, 'daily-cap', isArabic)
                  : isArabic
                    ? 'مفيش أسئلة مصححة كفاية في النطاق ده. جرّب مادة أو باب تاني، أو راجع أسئلة الدرس.'
                    : 'Not enough graded questions in this scope. Try another subject or chapter, or review the lesson questions.'
              }
              isArabic={isArabic}
              onSeePlans={onSeePlans}
            />
          )}

          {loadError && (
            <p className="text-[11px] text-rose-700">
              {isArabic ? 'أسئلة التدريب ما نزلتش. جرّب تاني.' : 'The practice questions did not load. Try again.'}
            </p>
          )}

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => void start()}
              disabled={served === 0 || phase === 'loading'}
              className="flex-1 min-h-[44px] rounded-xl bg-brand-blue px-3 text-xs font-bold text-white disabled:opacity-50"
            >
              {phase === 'loading'
                ? isArabic
                  ? 'بنجهّز الأسئلة…'
                  : 'Preparing…'
                : isArabic
                  ? 'ابدأ التدريب'
                  : 'Start practice'}
            </button>
            <button
              type="button"
              onClick={shuffle}
              className="min-h-[44px] shrink-0 rounded-xl border border-slate-300 bg-white px-3 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {isArabic ? 'بدّل الأسئلة' : 'New set'}
            </button>
          </div>
          <p className="text-[10px] leading-relaxed text-slate-500">
            {isArabic
              ? 'الأسئلة بتتغير كل يوم لوحدها. «بدّل الأسئلة» بتجيب مجموعة تانية في نفس اللحظة.'
              : 'The set refreshes daily. “New set” gives you a different one right now.'}
          </p>
        </div>
      )}

      {session && phase !== 'idle' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3">
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="scope-practice-title"
            className="w-full max-w-lg max-h-[92svh] overflow-y-auto rounded-2xl bg-surface-raised border border-line shadow-lg"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <h2 id="scope-practice-title" className="text-sm font-black text-slate-900">
                  {session.mode === 'review'
                    ? isArabic
                      ? 'مراجعة شاملة'
                      : 'Full review'
                    : isArabic
                      ? 'تدريب شامل'
                      : 'Full practice'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {scopeLabel(scope, tree, isArabic)} ·{' '}
                  {isArabic ? questionsAr(session.items.length) : `${session.items.length} questions`}
                </p>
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

            {phase === 'loading' && (
              <p role="status" className="px-4 py-6 text-xs text-slate-600 text-center">
                {isArabic ? 'بنجهّز الأسئلة…' : 'Preparing the questions…'}
              </p>
            )}

            {current && phase === 'running' && (
              <div className="px-4 py-3 space-y-3">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                  <span className="rounded-full bg-brand-blue/10 px-2.5 py-1 text-brand-blue-dark">
                    {isArabic
                      ? `سؤال ${Math.min(step, session.items.length - 1) + 1} من ${session.items.length}`
                      : `Question ${Math.min(step, session.items.length - 1) + 1} of ${session.items.length}`}
                  </span>
                  <span className="truncate text-slate-500">{cleanTitle(current.lessonTitle)}</span>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-bold text-brand-blue-dark" {...dirProps(current.lessonTitle)}>
                    {isArabic ? 'الدرس: ' : 'Lesson: '}
                    {cleanTitle(current.lessonTitle)}
                  </p>
                  <QuestionPassage passage={current.question.passage} isArabic={isArabic} />
                  {current.question.image && (
                    <img
                      src={current.question.image}
                      alt={isArabic ? 'شكل من صفحة الكتاب' : 'Figure from the book page'}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-auto max-h-[50svh] object-contain rounded-xl border border-line bg-white"
                    />
                  )}
                  <p className="text-xs font-semibold text-slate-800 leading-relaxed" {...dirProps(current.question.prompt)}>
                    {current.question.prompt}
                  </p>
                  <SourceBookNote question={current.question} isArabic={isArabic} />
                  {current.question.format === 'mcq' && current.question.options ? (
                    <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label={current.question.prompt}>
                      {current.question.options.map(option => {
                        const picked = answers[current.question.id] === option;
                        const isAnswer = session.mode === 'review' && !!revealed[current.question.id] && option.trim() === String(current.question.answer ?? '').trim();
                        return (
                          <button
                            key={option}
                            role="radio"
                            aria-checked={picked}
                            onClick={() => {
                              if (session.mode === 'review') {
                                setAnswers(a => ({ ...a, [current.question.id]: option }));
                                setRevealed(r => ({ ...r, [current.question.id]: true }));
                                return;
                              }
                              setAnswers(a => ({ ...a, [current.question.id]: option }));
                            }}
                            className={`text-start min-h-[48px] px-3 py-2.5 rounded-xl border-2 text-sm ${
                              isAnswer
                                ? 'border-emerald-400 bg-emerald-50 text-emerald-900 font-bold'
                                : picked
                                  ? 'border-brand-blue bg-blue-50 text-slate-900 font-bold'
                                  : 'border-slate-300 bg-white text-slate-800'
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
                      aria-label={current.question.prompt}
                      value={answers[current.question.id] || ''}
                      onChange={event => setAnswers(a => ({ ...a, [current.question.id]: event.target.value }))}
                      placeholder={isArabic ? 'اكتب الكلمة الناقصة' : 'Type the missing word'}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line bg-surface text-xs text-slate-900"
                    />
                  )}

                  {session.mode === 'review' && revealed[current.question.id] && (
                    <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900" {...dirProps(current.question.answer)}>
                      {isArabic ? 'الإجابة: ' : 'Answer: '}
                      {current.question.answer}
                    </p>
                  )}
                </div>
              </div>
            )}

            {phase === 'done' && results && (
              <div className="px-4 py-3 space-y-2">
                {session.mode !== 'review' ? (
                  <p role="status" className="text-sm font-black text-slate-900">
                    {isArabic ? `نتيجتك: ${results.correct} من ${results.total}` : `Score: ${results.correct} of ${results.total}`}
                  </p>
                ) : (
                  <p role="status" className="text-sm font-black text-slate-900">
                    {isArabic ? 'خلصت المراجعة' : 'Review done'}
                  </p>
                )}
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {results.perLesson.map(lesson => (
                    <li key={lesson.lessonId} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="text-[11px] text-slate-700 min-w-0 break-words" {...dirProps(lesson.lessonTitle)}>
                        {cleanTitle(lesson.lessonTitle)}
                      </span>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {session.mode !== 'review' ? `${lesson.correct} / ${lesson.total}` : `${lesson.total}`}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  {isArabic
                    ? 'نتيجة كل درس اتسجلت لوحدها، فالضعف ودفتر الأخطاء بياخدوا حقهم.'
                    : 'Each lesson was recorded on its own, so weakness tracking and the mistake notebook stay accurate.'}
                </p>
              </div>
            )}

            <div className="sticky bottom-0 border-t border-line bg-surface-raised px-4 py-3">
              {phase === 'running' && current ? (
                <div className="flex items-center gap-2">
                  {step > 0 && (
                    <button
                      type="button"
                      onClick={() => setStep(value => Math.max(0, value - 1))}
                      className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
                    >
                      {isArabic ? 'السابق' : 'Back'}
                    </button>
                  )}
                  {session.mode === 'review' ? (
                    step < session.items.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => setStep(value => Math.min(session.items.length - 1, value + 1))}
                        className="flex-1 min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                      >
                        {isArabic ? 'السؤال اللي بعده' : 'Next question'}
                      </button>
                    ) : (
                      <button type="button" onClick={close} className="flex-1 min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold">
                        {isArabic ? 'تمام' : 'Done'}
                      </button>
                    )
                  ) : step < session.items.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setStep(value => Math.min(session.items.length - 1, value + 1))}
                      disabled={!answered}
                      className="flex-1 min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold disabled:opacity-50"
                    >
                      {isArabic ? 'السؤال اللي بعده' : 'Next question'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={submit}
                      disabled={!answeredAll}
                      className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
                    >
                      {isArabic ? 'صحّح إجاباتي' : 'Check my answers'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={close}
                    className="flex-1 min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
                  >
                    {isArabic ? 'تمام' : 'Done'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      shuffle();
                    }}
                    className="min-h-[44px] shrink-0 rounded-xl border border-slate-300 bg-white px-3 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    {isArabic ? 'مجموعة تانية' : 'Another set'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

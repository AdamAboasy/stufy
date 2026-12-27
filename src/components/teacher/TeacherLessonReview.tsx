import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ClipboardPaste, FileWarning, Plus, Search, Trash2, X } from 'lucide-react';
import { Button } from '../ui/button';
import { TeacherExplanationPanel } from './TeacherExplanationPanel';
import { loadBank } from '../../data/questions';
import { isPrintedQuestion, type GeneratedQuestion, type QuestionBank } from '../../lib/questions';
import type { LessonView } from '../../lib/questionIndex';
import { textDir } from '../../lib/bidi';
import { applyPatch, hasPatch, patchFromQuestion, type ActorRole, type QuestionPatch, type QuestionReview, type ReviewStatus } from '../../lib/reviewMerge';
import {
  analyzeBankQuestions,
  analyzeLessonQuestions,
  orderQuestionsByQuality,
  QUALITY_FLAG_LABEL,
  type QualitySeverity
} from '../../lib/questionQuality';
import { commitReview, subscribeBookReviews } from '../../lib/questionReviews';
import {
  checkQuestionDraft,
  matchesQuestionFilter,
  questionMatchesSearch,
  summarizeQuestions,
  type QuestionDraftError,
  type QuestionQueueFilter
} from '../../lib/teacherReviewQueue';
import {
  IMPORT_LETTER_LABEL,
  MAX_IMPORT_QUESTIONS,
  parseQuestionImport,
  QUESTION_IMPORT_EXAMPLE
} from '../../lib/questionImport';

const DRAFT_ERROR_LABEL: Record<QuestionDraftError, { ar: string; en: string }> = {
  'prompt-short': { ar: 'نص السؤال قصير قوي. اكتبه كامل.', en: 'The question text is too short. Write it in full.' },
  'answer-empty': { ar: 'الإجابة الصح مطلوبة.', en: 'The correct answer is required.' },
  'options-few': { ar: 'سؤال الاختيار محتاج اختيارين على الأقل.', en: 'A multiple choice question needs at least two options.' },
  'options-duplicate': { ar: 'فيه اختيار مكرر. كل اختيار لازم يكون مختلف.', en: 'An option is repeated. Every option must differ.' },
  'answer-not-in-options': {
    ar: 'الإجابة الصح لازم تكون واحدة من الاختيارات بالحرف، وإلا السؤال مش هيتصحح صح أبدًا.',
    en: 'The correct answer must be exactly one of the options, or it can never grade as correct.'
  },
  'duplicate-prompt': { ar: 'نفس السؤال ده موجود في الدرس أصلًا.', en: 'This exact question already exists in the lesson.' }
};

interface Props {
  isArabic: boolean;
  teacherUid: string;
  teacherName: string;
  /** مدرس ولا إدارة: بيتسجل مع كل تعديل في السجل */
  actorRole?: ActorRole;
  bookKey: string;
  lesson: LessonView;
  onBack: () => void;
}

const STATUS_LABEL: Record<ReviewStatus, { ar: string; en: string; cls: string }> = {
  approved: { ar: 'اتأكد', en: 'Confirmed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  edited: { ar: 'اتعدّل', en: 'Edited', cls: 'bg-brand-blue/10 text-brand-blue-dark border-brand-blue/30' },
  flagged: { ar: 'فيه مشكلة', en: 'Flagged', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  delete_requested: { ar: 'طلب حذف', en: 'Delete requested', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
};

const QUALITY_SEVERITY_CLS: Record<QualitySeverity, string> = {
  high: 'bg-rose-50 text-rose-700 border-rose-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  low: 'bg-slate-50 text-slate-600 border-slate-200'
};

const SOURCE_LABEL = {
  printed: { ar: 'من الكتاب', en: 'From the book' },
  authored: { ar: 'مولّد', en: 'Generated' },
  'ocr-generated': { ar: 'مولّد من OCR', en: 'Generated from OCR' }
} as const;

/**
 * شاشة الدرس للمدرس: سؤال سؤال، مع حالته ومصدره، وثلاثة قرارات
 * (اتأكد، فيه مشكلة مع تعديل، طلب حذف)، وزرار إضافة سؤال جديد.
 *
 * كل قرار بينشر على الطلبة على طول، والسجل بيتكتب في نفس العملية.
 */
export const TeacherLessonReview: React.FC<Props> = ({ isArabic, teacherUid, teacherName, actorRole = 'TEACHER', bookKey, lesson, onBack }) => {
  const [bank, setBank] = useState<QuestionBank | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reviews, setReviews] = useState<QuestionReview[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; prompt: string; options: string[]; answer: string; answerNote: string } | null>(null);
  const [adding, setAdding] = useState<{ format: 'mcq' | 'blank' | 'open'; prompt: string; options: string[]; answer: string; page: string } | null>(null);
  const [questionFilter, setQuestionFilter] = useState<QuestionQueueFilter | 'quality'>('all');
  const [questionSort, setQuestionSort] = useState<'lesson' | 'quality'>('lesson');
  const [questionSearch, setQuestionSearch] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);
  // الاستيراد الجماعي: لزق ومعاينة قبل الحفظ، والحفظ واحد واحد بنفس مسار الإضافة
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importExcluded, setImportExcluded] = useState<number[]>([]);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number; added: number; failed: number } | null>(null);
  const [importReport, setImportReport] = useState<{
    added: number;
    failed: number[];
    skippedInvalid: number;
    skippedExcluded: number;
    notAttempted: number;
    overflow: number;
    stopped: boolean;
  } | null>(null);
  const importStopRef = useRef(false);
  // حارس ref ضد ضغطة مزدوجة قبل ما حالة التقدم تتحدث: الاستيراد مرتين = أسئلة مكررة
  const importRunningRef = useRef(false);

  useEffect(() => {
    let live = true;
    setBank(null);
    setLoadError(null);
    loadBank(bookKey)
      .then(loaded => {
        if (live) setBank(loaded);
      })
      .catch(error => {
        if (live) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      live = false;
    };
  }, [bookKey, attempt]);

  useEffect(() => subscribeBookReviews(bookKey, setReviews), [bookKey]);

  const byId = useMemo(() => {
    const map = new Map<string, QuestionReview>();
    for (const review of reviews) map.set(review.questionId, review);
    return map;
  }, [reviews]);

  const questions = useMemo(() => {
    if (!bank) return [] as GeneratedQuestion[];
    const fromBank = bank.questions.filter(question => question.lessonId === lesson.lessonId);
    const added = reviews
      .filter(review => review.custom && review.question && review.question.lessonId === lesson.lessonId)
      .map(review => review.question as GeneratedQuestion);
    return [...fromBank, ...added];
  }, [bank, lesson.lessonId, reviews]);

  const questionSummary = useMemo(
    () => summarizeQuestions(questions.map(question => byId.get(question.id)?.status)),
    [questions, byId]
  );

  // إشارات الجودة على النسخة اللي واصلة للطالب فعلًا، بعد تعديلات
  // المدرسين، عشان السؤال اللي اتصلّح ما يفضلش متعلّم عليه.
  // الإشارات عن السؤال نفسه بس، مفيش أي بيانات طلبة فيها.
  const qualityById = useMemo(
    () =>
      analyzeLessonQuestions(
        questions.map(question => applyPatch(question, byId.get(question.id)?.patch))
      ),
    [questions, byId]
  );
  const qualitySummary = useMemo(() => {
    let needsFix = 0;
    let serious = 0;
    for (const quality of qualityById.values()) {
      if (quality.needsFix) needsFix += 1;
      if (quality.worst === 'high') serious += 1;
    }
    const lessonFlags =
      analyzeBankQuestions(
        questions.map(question => applyPatch(question, byId.get(question.id)?.patch))
      ).get(lesson.lessonId)?.lessonFlags ?? [];
    return { needsFix, serious, lessonFlags };
  }, [qualityById, questions, byId, lesson.lessonId]);

  const visibleQuestions = useMemo(() => {
    const filtered = questions.filter(
      question =>
        (questionFilter === 'quality'
          ? !!qualityById.get(question.id)?.needsFix
          : matchesQuestionFilter(byId.get(question.id)?.status, questionFilter)) &&
        questionMatchesSearch(question, questionSearch)
    );
    return questionSort === 'quality' ? orderQuestionsByQuality(filtered, qualityById) : filtered;
  }, [questions, byId, questionFilter, questionSearch, questionSort, qualityById]);

  // «/» لبحث الدرس، وEscape بيقفل نموذج التعديل أو الإضافة من غير حفظ
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setEditing(null);
        setAdding(null);
        setDraftError(null);
        // أثناء الاستيراد نفسه Escape ما يقفلش، الوقف من زراره الصريح
        if (!importProgress) setImportOpen(false);
        return;
      }
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const field = document.getElementById('teacher-question-search');
      if (field) {
        event.preventDefault();
        field.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [importProgress]);

  const save = async (
    question: GeneratedQuestion,
    status: ReviewStatus,
    patch?: QuestionPatch | null,
    custom?: GeneratedQuestion
  ): Promise<boolean> => {
    setBusyId(question.id);
    setMessage(null);
    const current = byId.get(question.id);
    const result = await commitReview({
      questionId: question.id,
      bookKey,
      lessonId: question.lessonId,
      status,
      patch,
      // سؤال المدرس ضافه: أي قرار عليه لازم يفضل شايل السؤال نفسه،
      // وإلا الكتابة بتمسح علامة custom والسؤال بيختفي من الدرس
      customQuestion: custom ?? (current?.custom ? current.question : undefined),
      teacherUid,
      teacherName,
      actorRole,
      expectedVersion: current?.version ?? 0
    });
    setBusyId(null);
    if (result.ok) {
      setEditing(null);
      setMessage({ kind: 'ok', text: isArabic ? 'اتحفظ ونزل على الطلبة.' : 'Saved and live for students.' });
      return true;
    }
    setMessage({
      kind: 'error',
      text:
        result.reason === 'conflict'
          ? isArabic
            ? 'حد تاني عدّل السؤال ده في نفس الوقت. بنعرضلك آخر نسخة، بص عليها وقرر تاني.'
            : 'Someone else changed this question at the same time. The latest version is shown, review it again.'
          : isArabic
            ? 'مااتحفظش. جرّب تاني.'
            : 'It was not saved. Try again.'
    });
    return false;
  };

  const formatLabel = (format: GeneratedQuestion['format']): string =>
    format === 'mcq'
      ? isArabic ? 'اختيار من متعدد' : 'Multiple choice'
      : format === 'blank'
        ? isArabic ? 'أكمل' : 'Fill in'
        : isArabic ? 'مقالي' : 'Open answer';

  const sourceLabel = (question: GeneratedQuestion): string => {
    const source = question.source ?? 'authored';
    return isArabic ? SOURCE_LABEL[source].ar : SOURCE_LABEL[source].en;
  };

  const statusPill = (review?: QuestionReview) => {
    if (!review) {
      return (
        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-500">
          {isArabic ? 'لسه مااتراجعش' : 'Not reviewed'}
        </span>
      );
    }
    const item = STATUS_LABEL[review.status];
    return (
      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${item.cls}`}>
        {isArabic ? item.ar : item.en}
      </span>
    );
  };

  const draftErrorText = (errors: QuestionDraftError[]): string =>
    errors.map(error => (isArabic ? DRAFT_ERROR_LABEL[error].ar : DRAFT_ERROR_LABEL[error].en)).join(' ');

  const addingCheck = adding
    ? checkQuestionDraft(
        { format: adding.format, prompt: adding.prompt, options: adding.options, answer: adding.answer },
        questions
      )
    : null;

  const submitAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!adding) return;
    const prompt = adding.prompt.trim();
    const answer = adding.answer.trim();
    const check = checkQuestionDraft(
      { format: adding.format, prompt, options: adding.options, answer },
      questions
    );
    if (check.errors.length > 0) {
      setDraftError(draftErrorText(check.errors));
      return;
    }
    const options = adding.format === 'mcq' ? adding.options.map(option => option.trim()).filter(Boolean) : undefined;
    const pageText = adding.page.trim();
    const page = Number(pageText);
    if (pageText && (!Number.isInteger(page) || page <= 0)) {
      setDraftError(
        isArabic ? 'صفحة الكتاب لازم تكون رقم صحيح أكبر من صفر، أو سيبها فاضية.' : 'The book page must be a whole number above zero, or left empty.'
      );
      return;
    }
    setDraftError(null);
    const created: GeneratedQuestion = {
      id: `${lesson.lessonId}#t-${Date.now().toString(36)}`,
      lessonId: lesson.lessonId,
      format: adding.format,
      prompt,
      ...(options ? { options } : {}),
      answer,
      generated: true,
      sourcePage: Number.isFinite(page) && page > 0 ? page : lesson.printedPage,
      source: 'authored'
    };
    const saved = await save(created, 'edited', null, created);
    if (saved) setAdding(null);
  };

  // المعاينة بتتحسب على طول مع الكتابة وقصاد أسئلة الدرس الحالية، فاللي
  // اتستورد خلاص بيبان مكرر ومش بيتحفظ مرتين لو اتضغط الاستيراد تاني
  const importResult = useMemo(
    () =>
      importOpen
        ? parseQuestionImport(importText, questions, {
            defaultPage: lesson.printedPage > 0 ? lesson.printedPage : undefined
          })
        : null,
    [importOpen, importText, questions, lesson.printedPage]
  );
  const importSelected = (importResult?.items ?? []).filter(
    item => item.valid && !importExcluded.includes(item.index)
  );

  const submitImport = async () => {
    if (!importResult || importProgress || importRunningRef.current || importSelected.length === 0) return;
    importRunningRef.current = true;
    const snapshot = importResult;
    const selected = importSelected;
    importStopRef.current = false;
    setImportReport(null);
    setMessage(null);
    setImportProgress({ done: 0, total: selected.length, added: 0, failed: 0 });
    const addedIndexes = new Set<number>();
    const failed: number[] = [];
    let stopped = false;
    // واحد واحد بنفس مسار الحفظ الفردي، والفشل في واحد ما بيوقفش الباقي
    for (const item of selected) {
      if (importStopRef.current) {
        stopped = true;
        break;
      }
      const created: GeneratedQuestion = {
        id: `${lesson.lessonId}#t-${Date.now().toString(36)}${item.index.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        lessonId: lesson.lessonId,
        format: item.draft.format,
        prompt: item.draft.prompt,
        ...(item.draft.options ? { options: item.draft.options } : {}),
        answer: item.draft.answer,
        ...(item.draft.answerNote ? { answerNote: item.draft.answerNote } : {}),
        generated: true,
        sourcePage: item.draft.page ?? lesson.printedPage,
        source: 'authored'
      };
      const saved = await save(created, 'edited', null, created);
      if (saved) addedIndexes.add(item.index);
      else failed.push(item.index);
      setImportProgress({
        done: addedIndexes.size + failed.length,
        total: selected.length,
        added: addedIndexes.size,
        failed: failed.length
      });
    }
    const notAttempted = selected.length - addedIndexes.size - failed.length;
    setImportProgress(null);
    setMessage(null);
    setImportReport({
      added: addedIndexes.size,
      failed,
      skippedInvalid: snapshot.invalidCount,
      skippedExcluded: snapshot.validCount - selected.length,
      notAttempted,
      overflow: snapshot.overflow,
      stopped
    });
    // اللي ما اتحفظش بيفضل في صندوق اللزق عشان يتصلح ويتعاد، واللي اتحفظ
    // بيخرج منه فمش هيبان مكرر ولا هيتستورد تاني
    const remaining = snapshot.items.filter(item => !addedIndexes.has(item.index));
    // البلوكات فوق السقف ما اتحلّلتش أصلًا، فبترجع للصندوق زي ما هي بدل ما تضيع
    const remainingText = [
      ...remaining.map(item => item.raw),
      ...(snapshot.overflowRaw ? [snapshot.overflowRaw] : [])
    ].join('\n\n---\n\n');
    setImportText(remainingText);
    setImportExcluded([]);
    importRunningRef.current = false;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} aria-label={isArabic ? 'رجوع للدروس' : 'Back to lessons'}>
          <ArrowRight aria-hidden="true" className="w-4 h-4" />
          {isArabic ? 'رجوع' : 'Back'}
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-black text-ink truncate">{lesson.title}</h2>
          <p className="text-[11px] text-slate-500">
            {isArabic
              ? `${questionSummary.total} سؤال · اتأكد ${questionSummary.confirmed} · لسه مااتراجعش ${questionSummary.unreviewed}`
              : `${questionSummary.total} questions · ${questionSummary.confirmed} confirmed · ${questionSummary.unreviewed} not reviewed`}
            {questionSummary.flagged > 0 &&
              (isArabic ? ` · ${questionSummary.flagged} فيه مشكلة` : ` · ${questionSummary.flagged} flagged`)}
            {questionSummary.deleteRequested > 0 &&
              (isArabic ? ` · ${questionSummary.deleteRequested} طلب حذف` : ` · ${questionSummary.deleteRequested} delete requests`)}
            {qualitySummary.needsFix > 0 &&
              (isArabic
                ? ` · ${qualitySummary.needsFix} محتاج إصلاح جودة`
                : ` · ${qualitySummary.needsFix} need a quality fix`)}
            {qualitySummary.serious > 0 &&
              (isArabic ? ` (${qualitySummary.serious} خطير)` : ` (${qualitySummary.serious} serious)`)}
          </p>
          {qualitySummary.lessonFlags.map(flag => (
            <p key={flag.code} className="text-[11px] font-semibold text-amber-700">
              {isArabic ? QUALITY_FLAG_LABEL[flag.code].ar : QUALITY_FLAG_LABEL[flag.code].en}
            </p>
          ))}
        </div>
      </div>

      <TeacherExplanationPanel
        isArabic={isArabic}
        bookKey={bookKey}
        lessonId={lesson.lessonId}
        actor={{ uid: teacherUid, name: teacherName, isSuperAdmin: actorRole === 'SUPER_ADMIN' }}
      />

      {message && (
        <p className={`text-xs font-semibold ${message.kind === 'ok' ? 'text-emerald-700' : 'text-rose-700'}`} role="status">
          {message.text}
        </p>
      )}

      {loadError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 space-y-2">
          <p className="text-xs font-bold text-rose-700">
            {isArabic ? 'الأسئلة ماجاتش. يمكن الشبكة قطعت.' : 'The questions did not load. The network may have dropped.'}
          </p>
          <Button variant="secondary" size="sm" onClick={() => setAttempt(prev => prev + 1)}>
            {isArabic ? 'حاول تاني' : 'Try again'}
          </Button>
        </div>
      )}

      {!bank && !loadError && (
        <div className="space-y-2" aria-busy="true">
          <div className="h-16 rounded-2xl border border-line bg-surface-raised" />
          <div className="h-16 rounded-2xl border border-line bg-surface-raised" />
        </div>
      )}

      {bank && questions.length === 0 && (
        <p className="rounded-2xl border border-line bg-surface-raised p-3 text-xs text-slate-500">
          {isArabic ? 'الدرس ده مفيهوش أسئلة لسه. تقدر تضيف أول سؤال.' : 'This lesson has no questions yet. You can add the first one.'}
        </p>
      )}

      {bank && questions.length > 0 && (
        <div className="space-y-2">
          <div className="relative">
            <Search aria-hidden="true" className="w-4 h-4 text-slate-400 absolute top-3.5 start-3" />
            <input
              id="teacher-question-search"
              value={questionSearch}
              onChange={event => setQuestionSearch(event.target.value)}
              placeholder={isArabic ? 'دوّر في أسئلة الدرس ( / )' : 'Search this lesson ( / )'}
              aria-label={isArabic ? 'بحث في أسئلة الدرس' : 'Search questions in this lesson'}
              className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised ps-9 pe-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={isArabic ? 'فلترة الأسئلة' : 'Filter questions'}>
            {(
              [
                ['all', isArabic ? `الكل ${questionSummary.total}` : `All ${questionSummary.total}`],
                ['unreviewed', isArabic ? `لسه مااتراجعش ${questionSummary.unreviewed}` : `Not reviewed ${questionSummary.unreviewed}`],
                ['confirmed', isArabic ? `اتأكد ${questionSummary.confirmed}` : `Confirmed ${questionSummary.confirmed}`],
                ['flagged', isArabic ? `فيه مشكلة ${questionSummary.flagged}` : `Flagged ${questionSummary.flagged}`],
                ['delete_requested', isArabic ? `طلب حذف ${questionSummary.deleteRequested}` : `Delete ${questionSummary.deleteRequested}`],
                ['quality', isArabic ? `محتاج إصلاح جودة ${qualitySummary.needsFix}` : `Quality fix ${qualitySummary.needsFix}`]
              ] as [(QuestionQueueFilter | 'quality'), string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={questionFilter === value}
                onClick={() => setQuestionFilter(value)}
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 ${
                  questionFilter === value
                    ? 'border-brand-blue bg-brand-blue/10 text-brand-blue-dark'
                    : 'border-line bg-surface-raised text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
            {isArabic ? 'الترتيب' : 'Order'}
            <select
              value={questionSort}
              onChange={event => setQuestionSort(event.target.value as 'lesson' | 'quality')}
              className="min-h-[44px] rounded-xl border border-line bg-surface-raised px-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            >
              <option value="lesson">{isArabic ? 'ترتيب الدرس' : 'Lesson order'}</option>
              <option value="quality">{isArabic ? 'الأسوأ جودة الأول' : 'Worst quality first'}</option>
            </select>
          </label>
          {visibleQuestions.length === 0 && (
            <div className="rounded-2xl border border-line bg-surface-raised p-3 space-y-2">
              <p className="text-xs text-slate-600">
                {questionFilter === 'quality' && !questionSearch
                  ? isArabic
                    ? 'مفيش أسئلة عليها ملاحظات جودة في الدرس ده.'
                    : 'No questions have quality notes in this lesson.'
                  : isArabic
                    ? 'مفيش أسئلة مطابقة للبحث والفلتر دول.'
                    : 'No questions match this search and filter.'}
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuestionSearch('');
                  setQuestionFilter('all');
                }}
              >
                {isArabic ? 'امسح البحث والفلتر' : 'Clear search and filter'}
              </Button>
            </div>
          )}
        </div>
      )}

      {bank && visibleQuestions.length > 0 && (
        <ul className="space-y-2">
          {visibleQuestions.map(question => {
            const index = questions.indexOf(question);
            const review = byId.get(question.id);
            const isEditing = editing?.id === question.id;
            return (
              <li key={question.id} className="rounded-2xl border border-line bg-surface-raised p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-500">{index + 1}</span>
                  {statusPill(review)}
                  <span className="text-[10px] font-semibold text-slate-500">{sourceLabel(question)}</span>
                  <span className="text-[10px] text-slate-400">{formatLabel(question.format)}</span>
                </div>
                <p className="text-sm text-ink leading-relaxed" dir={textDir(question.prompt)}>
                  {question.prompt}
                </p>

                {question.options && question.options.length > 0 && (
                  <ul className="space-y-1">
                    {question.options.map((option, optionIndex) => (
                      <li key={optionIndex} className="text-xs text-slate-700" dir={textDir(option)}>
                        {option}
                      </li>
                    ))}
                  </ul>
                )}

                <p className="text-xs text-slate-700">
                  <span className="font-bold">{isArabic ? 'الإجابة: ' : 'Answer: '}</span>
                  <span dir={textDir(question.answer)}>{question.answer}</span>
                </p>

                {(qualityById.get(question.id)?.flags.length ?? 0) > 0 && (
                  <ul className="flex flex-wrap gap-1.5" aria-label={isArabic ? 'ملاحظات جودة السؤال' : 'Question quality notes'}>
                    {qualityById.get(question.id)?.flags.map(flag => (
                      <li
                        key={flag.code}
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${QUALITY_SEVERITY_CLS[flag.severity]}`}
                      >
                        {isArabic ? QUALITY_FLAG_LABEL[flag.code].ar : QUALITY_FLAG_LABEL[flag.code].en}
                      </li>
                    ))}
                  </ul>
                )}

                {review?.patch && (
                  <p className="text-[10px] text-brand-blue-dark">
                    {isArabic ? `آخر تعديل: ${review.teacherName}` : `Last edit: ${review.teacherName}`}
                  </p>
                )}

                {!isEditing && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="success"
                      disabled={busyId === question.id}
                      onClick={() => void save(question, 'approved')}
                    >
                      <Check aria-hidden="true" className="w-3.5 h-3.5" />
                      {isArabic ? 'السؤال صح' : 'Correct'}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === question.id}
                      onClick={() => {
                        setDraftError(null);
                        setEditing({
                          id: question.id,
                          prompt: question.prompt,
                          options: question.options ? [...question.options] : [],
                          answer: question.answer,
                          answerNote: question.answerNote ?? ''
                        });
                      }}
                    >
                      <FileWarning aria-hidden="true" className="w-3.5 h-3.5" />
                      {isArabic ? 'فيه مشكلة' : 'Something is wrong'}
                    </Button>
                    <Button
                      size="sm"
                      variant="dangerQuiet"
                      disabled={busyId === question.id}
                      onClick={() => void save(question, 'delete_requested')}
                    >
                      <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
                      {isArabic ? 'اطلب حذفه' : 'Request delete'}
                    </Button>
                  </div>
                )}

                {isEditing && editing && (
                  <div className="rounded-xl border border-line bg-slate-50 p-3 space-y-2">
                    <div>
                      <label htmlFor={`prompt-${question.id}`} className="block text-[11px] font-bold text-slate-700 mb-1">
                        {isArabic ? 'نص السؤال' : 'Question text'}
                      </label>
                      <textarea
                        id={`prompt-${question.id}`}
                        value={editing.prompt}
                        onChange={event => setEditing({ ...editing, prompt: event.target.value })}
                        rows={3}
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                      />
                    </div>

                    {question.format === 'mcq' && (
                      <div className="space-y-1">
                        <span className="block text-[11px] font-bold text-slate-700">
                          {isArabic ? 'الاختيارات' : 'Options'}
                        </span>
                        {editing.options.map((option, optionIndex) => (
                          <input
                            key={optionIndex}
                            value={option}
                            aria-label={isArabic ? `اختيار ${optionIndex + 1}` : `Option ${optionIndex + 1}`}
                            onChange={event => {
                              const next = [...editing.options];
                              next[optionIndex] = event.target.value;
                              setEditing({ ...editing, options: next });
                            }}
                            className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                          />
                        ))}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditing({ ...editing, options: [...editing.options, ''] })}
                        >
                          <Plus aria-hidden="true" className="w-3.5 h-3.5" />
                          {isArabic ? 'اختيار كمان' : 'Add option'}
                        </Button>
                      </div>
                    )}

                    <div>
                      <label htmlFor={`answer-${question.id}`} className="block text-[11px] font-bold text-slate-700 mb-1">
                        {isArabic ? 'الإجابة الصح' : 'Correct answer'}
                      </label>
                      {question.format === 'mcq' ? (
                        <select
                          id={`answer-${question.id}`}
                          value={editing.answer}
                          onChange={event => setEditing({ ...editing, answer: event.target.value })}
                          className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                        >
                          {!editing.options.map(option => option.trim()).includes(editing.answer.trim()) && (
                            <option value={editing.answer}>
                              {editing.answer || (isArabic ? 'اختار الإجابة من الاختيارات' : 'Pick the answer from the options')}
                            </option>
                          )}
                          {editing.options
                            .map(option => option.trim())
                            .filter(Boolean)
                            .map((option, optionIndex) => (
                              <option key={optionIndex} value={option}>
                                {option}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <input
                          id={`answer-${question.id}`}
                          value={editing.answer}
                          onChange={event => setEditing({ ...editing, answer: event.target.value })}
                          className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                        />
                      )}
                    </div>

                    <div>
                      <label htmlFor={`note-${question.id}`} className="block text-[11px] font-bold text-slate-700 mb-1">
                        {isArabic ? 'ملاحظة على الإجابة (اختياري)' : 'Note on the answer (optional)'}
                      </label>
                      <input
                        id={`note-${question.id}`}
                        value={editing.answerNote}
                        onChange={event => setEditing({ ...editing, answerNote: event.target.value })}
                        className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                      />
                    </div>

                    {draftError && (
                      <p className="text-xs font-semibold text-rose-700" role="alert">
                        {draftError}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={busyId === question.id}
                        onClick={() => {
                          const edited: GeneratedQuestion = {
                            ...question,
                            prompt: editing.prompt.trim(),
                            answer: editing.answer.trim(),
                            answerNote: editing.answerNote,
                            ...(question.format === 'mcq'
                              ? { options: editing.options.map(option => option.trim()).filter(Boolean) }
                              : {})
                          };
                          const check = checkQuestionDraft(
                            { format: question.format, prompt: edited.prompt, options: edited.options, answer: edited.answer },
                            questions,
                            question.id
                          );
                          if (check.errors.length > 0) {
                            setDraftError(draftErrorText(check.errors));
                            return;
                          }
                          setDraftError(null);
                          // سؤال مضاف من مدرس: التعديل بيتحفظ في السؤال نفسه،
                          // مش كطبقة فوق بنك مش موجود فيه
                          if (review?.custom) {
                            void save(question, 'edited', null, edited);
                            return;
                          }
                          const patch = patchFromQuestion(question, edited);
                          if (!hasPatch(patch)) {
                            setDraftError(
                              isArabic ? 'مفيش تغيير في السؤال. عدّل حاجة أو اقفل.' : 'Nothing changed. Edit something or close.'
                            );
                            return;
                          }
                          void save(question, 'edited', patch);
                        }}
                      >
                        {isArabic ? 'حفظ التعديل' : 'Save edit'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyId === question.id}
                        onClick={() => {
                          setDraftError(null);
                          void save(question, 'flagged');
                        }}
                      >
                        <FileWarning aria-hidden="true" className="w-3.5 h-3.5" />
                        {isArabic ? 'سجّلها مشكلة من غير تعديل' : 'Flag without editing'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditing(null);
                          setDraftError(null);
                        }}
                      >
                        <X aria-hidden="true" className="w-3.5 h-3.5" />
                        {isArabic ? 'إلغاء' : 'Cancel'}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {bank && !adding && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setDraftError(null);
              setImportOpen(false);
              setAdding({ format: 'mcq', prompt: '', options: ['', ''], answer: '', page: lesson.printedPage ? String(lesson.printedPage) : '' });
            }}
          >
            <Plus aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'أضف سؤال للدرس' : 'Add a question'}
          </Button>
          {!importOpen && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setImportOpen(true)}
            >
              <ClipboardPaste aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'استورد أسئلة كتير بلزق' : 'Import many by pasting'}
            </Button>
          )}
        </div>
      )}

      {bank && adding && (
        <form onSubmit={submitAdd} className="rounded-2xl border border-brand-blue/30 bg-surface-raised p-3 space-y-2">
          <h3 className="text-xs font-black text-ink">{isArabic ? 'سؤال جديد' : 'New question'}</h3>
          <div>
            <label htmlFor="new-format" className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'نوع السؤال' : 'Question type'}
            </label>
            <select
              id="new-format"
              value={adding.format}
              onChange={event =>
                setAdding({ ...adding, format: event.target.value as 'mcq' | 'blank' | 'open' })
              }
              className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            >
              <option value="mcq">{isArabic ? 'اختيار من متعدد' : 'Multiple choice'}</option>
              <option value="blank">{isArabic ? 'أكمل' : 'Fill in'}</option>
              <option value="open">{isArabic ? 'مقالي' : 'Open answer'}</option>
            </select>
          </div>

          <div>
            <label htmlFor="new-prompt" className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'نص السؤال' : 'Question text'}
            </label>
            <textarea
              id="new-prompt"
              value={adding.prompt}
              onChange={event => setAdding({ ...adding, prompt: event.target.value })}
              rows={3}
              className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
          </div>

          {adding.format === 'mcq' && (
            <div className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">{isArabic ? 'الاختيارات' : 'Options'}</span>
              {adding.options.map((option, optionIndex) => (
                <input
                  key={optionIndex}
                  value={option}
                  aria-label={isArabic ? `اختيار ${optionIndex + 1}` : `Option ${optionIndex + 1}`}
                  onChange={event => {
                    const next = [...adding.options];
                    next[optionIndex] = event.target.value;
                    setAdding({ ...adding, options: next });
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                />
              ))}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setAdding({ ...adding, options: [...adding.options, ''] })}
              >
                <Plus aria-hidden="true" className="w-3.5 h-3.5" />
                {isArabic ? 'اختيار كمان' : 'Add option'}
              </Button>
            </div>
          )}

          <div>
            <label htmlFor="new-answer" className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'الإجابة الصح' : 'Correct answer'}
            </label>
            {adding.format === 'mcq' ? (
              <select
                id="new-answer"
                value={adding.answer}
                onChange={event => setAdding({ ...adding, answer: event.target.value })}
                className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              >
                <option value="">{isArabic ? 'اختار الإجابة من الاختيارات' : 'Pick the answer from the options'}</option>
                {adding.options
                  .map(option => option.trim())
                  .filter(Boolean)
                  .map((option, optionIndex) => (
                    <option key={optionIndex} value={option}>
                      {option}
                    </option>
                  ))}
              </select>
            ) : (
              <input
                id="new-answer"
                value={adding.answer}
                onChange={event => setAdding({ ...adding, answer: event.target.value })}
                className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              />
            )}
          </div>

          {addingCheck?.similarToId && !addingCheck.errors.includes('duplicate-prompt') && (
            <p className="text-xs font-semibold text-amber-700" role="status">
              {isArabic
                ? 'فيه سؤال قريب قوي من ده في الدرس. بص عليه قبل ما تحفظ عشان ما يتكررش.'
                : 'A very similar question already exists in this lesson. Check it before saving.'}
            </p>
          )}
          {draftError && (
            <p className="text-xs font-semibold text-rose-700" role="alert">
              {draftError}
            </p>
          )}

          <div>
            <label htmlFor="new-page" className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'صفحة الكتاب' : 'Book page'}
            </label>
            <input
              id="new-page"
              inputMode="numeric"
              value={adding.page}
              onChange={event => setAdding({ ...adding, page: event.target.value })}
              className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busyId !== null}>
              {isArabic ? 'احفظ السؤال' : 'Save question'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setAdding(null);
                setDraftError(null);
              }}
            >
              <X aria-hidden="true" className="w-3.5 h-3.5" />
              {isArabic ? 'إلغاء' : 'Cancel'}
            </Button>
          </div>
        </form>
      )}

      {bank && importOpen && importResult && (
        <section
          aria-label={isArabic ? 'استيراد أسئلة كتير بلزق' : 'Import many questions by pasting'}
          className="rounded-2xl border border-brand-blue/30 bg-surface-raised p-3 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-xs font-black text-ink">
              {isArabic ? 'استيراد أسئلة كتير بلزق' : 'Import many questions by pasting'}
            </h3>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={importProgress !== null}
              onClick={() => setImportOpen(false)}
            >
              <X aria-hidden="true" className="w-3.5 h-3.5" />
              {isArabic ? 'إغلاق' : 'Close'}
            </Button>
          </div>

          <div className="text-[11px] leading-relaxed text-slate-600 space-y-1">
            <p>
              {isArabic
                ? `الصق لحد ${MAX_IMPORT_QUESTIONS} سؤال. كل سؤال في بلوك لوحده، والبلوكات بتتفصل بسطر فاضي أو سطر ---. الاختيارات أ) ب) ج) د) أو سطور تبدأ بـ-، وبعدها سطر «الإجابة: ب» أو نص الإجابة نفسه. سطر «صفحة: ٤٥» اختياري، ومن غير اختيارات السؤال أكمل لو فيه ______ وغير كده مقالي.`
                : `Paste up to ${MAX_IMPORT_QUESTIONS} questions. Each question is its own block, separated by a blank line or a --- line. Options are أ) ب) ج) د) or lines starting with -, then an "الإجابة: ب" line or the answer text itself. A "صفحة: ٤٥" page line is optional. With no options, a question is fill-in if it has ______ and open otherwise.`}
            </p>
            <details>
              <summary className="min-h-[44px] cursor-pointer font-bold text-brand-blue-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 rounded-xl">
                {isArabic ? 'مثال على الصيغة' : 'Format example'}
              </summary>
              <pre className="whitespace-pre-wrap rounded-xl border border-line bg-slate-50 p-3 text-xs leading-relaxed text-slate-700" dir="rtl">
                {QUESTION_IMPORT_EXAMPLE}
              </pre>
            </details>
          </div>

          <div>
            <label htmlFor="question-import-text" className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'النص الملزوق' : 'Pasted text'}
            </label>
            <textarea
              id="question-import-text"
              value={importText}
              disabled={importProgress !== null}
              onChange={event => {
                setImportText(event.target.value);
                setImportExcluded([]);
                setImportReport(null);
              }}
              rows={10}
              placeholder={isArabic ? 'الصق الأسئلة هنا، والمعاينة هتظهر تحت على طول.' : 'Paste the questions here, the preview appears below.'}
              className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30 disabled:opacity-60"
            />
          </div>

          {importResult.batchError && (
            <p className="text-xs font-semibold text-rose-700" role="alert">
              {isArabic ? importResult.batchError.ar : importResult.batchError.en}
            </p>
          )}
          {importResult.overflow > 0 && (
            <p className="text-xs font-semibold text-amber-700" role="alert">
              {isArabic
                ? `اللزقة فيها ${importResult.totalBlocks} سؤال، والحد ${MAX_IMPORT_QUESTIONS}. آخر ${importResult.overflow} مش هيتاخدوا، الصقهم في مرة تانية.`
                : `The paste has ${importResult.totalBlocks} questions, the limit is ${MAX_IMPORT_QUESTIONS}. The last ${importResult.overflow} will not be taken, paste them separately.`}
            </p>
          )}

          {importText.trim() && !importResult.batchError && (
            <p className="text-xs font-bold text-slate-700" role="status">
              {isArabic
                ? `المعاينة: ${importResult.validCount} جاهز للاستيراد، ${importResult.invalidCount} فيه مشكلة وهيتخطى لحد ما يتصلح في النص فوق.`
                : `Preview: ${importResult.validCount} ready to import, ${importResult.invalidCount} with a problem, skipped until fixed in the text above.`}
            </p>
          )}

          {importResult.items.length > 0 && (
            <ol
              tabIndex={0}
              aria-label={isArabic ? 'معاينة الأسئلة الملزوقة' : 'Preview of pasted questions'}
              className="max-h-[480px] space-y-2 overflow-y-auto pe-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 rounded-2xl"
            >
              {importResult.items.map(item => (
                <li
                  key={item.index}
                  className={`rounded-2xl border p-3 space-y-2 ${item.valid ? 'border-line bg-surface-raised' : 'border-rose-200 bg-rose-50'}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-500">{item.index}</span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        item.valid
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-rose-200 bg-surface-raised text-rose-700'
                      }`}
                    >
                      {item.valid ? (isArabic ? 'جاهز' : 'Ready') : isArabic ? 'فيه مشكلة' : 'Has a problem'}
                    </span>
                    <span className="text-[10px] text-slate-400">{formatLabel(item.draft.format)}</span>
                    {item.draft.page !== undefined && (
                      <span className="text-[10px] text-slate-400">
                        {isArabic ? `صفحة ${item.draft.page}` : `Page ${item.draft.page}`}
                      </span>
                    )}
                    {item.valid && (
                      <label className="ms-auto flex min-h-[44px] cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-700">
                        <input
                          type="checkbox"
                          checked={!importExcluded.includes(item.index)}
                          disabled={importProgress !== null}
                          onChange={event =>
                            setImportExcluded(prev =>
                              event.target.checked
                                ? prev.filter(index => index !== item.index)
                                : [...prev, item.index]
                            )
                          }
                          className="h-4 w-4 accent-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40"
                        />
                        {isArabic ? 'استورد ده' : 'Import this'}
                      </label>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed text-ink" dir={textDir(item.draft.prompt)}>
                    {item.draft.prompt || (isArabic ? 'مفيش نص سؤال' : 'No question text')}
                  </p>
                  {item.draft.options && item.draft.options.length > 0 && (
                    <ul className="space-y-1">
                      {item.draft.options.map((option, optionIndex) => (
                        <li key={optionIndex} className="text-xs text-slate-700" dir={textDir(option)}>
                          {IMPORT_LETTER_LABEL[optionIndex] ?? optionIndex + 1}) {option}
                          {option === item.draft.answer && (
                            <span className="font-bold text-emerald-700">
                              {isArabic ? ' (الإجابة الصح)' : ' (correct answer)'}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {item.draft.answer && (
                    <p className="text-xs text-slate-700">
                      <span className="font-bold">{isArabic ? 'الإجابة: ' : 'Answer: '}</span>
                      <span dir={textDir(item.draft.answer)}>{item.draft.answer}</span>
                    </p>
                  )}
                  {item.errors.length > 0 && (
                    <ul className="space-y-1" aria-label={isArabic ? 'أخطاء السؤال' : 'Question errors'}>
                      {item.errors.map(entry => (
                        <li key={entry.code} className="text-xs font-semibold text-rose-700">
                          {isArabic ? entry.ar : entry.en}
                        </li>
                      ))}
                    </ul>
                  )}
                  {item.warnings.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5" aria-label={isArabic ? 'تنبيهات جودة مش بتمنع الاستيراد' : 'Quality notes that do not block importing'}>
                      {item.warnings.map(flag => (
                        <li
                          key={flag.code}
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${QUALITY_SEVERITY_CLS[flag.severity]}`}
                        >
                          {isArabic ? QUALITY_FLAG_LABEL[flag.code].ar : QUALITY_FLAG_LABEL[flag.code].en}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          )}

          {importProgress && (
            <div className="space-y-1" role="status" aria-live="polite">
              <p className="text-xs font-bold text-slate-700">
                {isArabic
                  ? `بنستورد ${importProgress.done} من ${importProgress.total}، اتحفظ ${importProgress.added} وفشل ${importProgress.failed} لحد دلوقتي.`
                  : `Importing ${importProgress.done} of ${importProgress.total}, ${importProgress.added} saved and ${importProgress.failed} failed so far.`}
              </p>
              <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-brand-blue"
                  style={{ width: `${importProgress.total ? Math.round((importProgress.done / importProgress.total) * 100) : 0}%` }}
                />
              </div>
            </div>
          )}

          {importReport && (
            <div className="rounded-xl border border-line bg-slate-50 p-3 space-y-1" role="status">
              <p className="text-xs font-bold text-ink">
                {isArabic
                  ? `خلص الاستيراد: اتضاف ${importReport.added} سؤال للدرس ونزل على الطلبة.`
                  : `Import finished: ${importReport.added} questions added to the lesson and live for students.`}
              </p>
              {importReport.failed.length > 0 && (
                <p className="text-xs font-semibold text-rose-700">
                  {isArabic
                    ? `مااتحفظش ${importReport.failed.length} (أرقام ${importReport.failed.join('، ')}). فضلوا في صندوق اللزق، جرّب الاستيراد تاني.`
                    : `${importReport.failed.length} were not saved (numbers ${importReport.failed.join(', ')}). They stayed in the paste box, try importing again.`}
                </p>
              )}
              {importReport.skippedInvalid > 0 && (
                <p className="text-xs text-slate-600">
                  {isArabic
                    ? `اتخطى ${importReport.skippedInvalid} فيه مشكلة، وفضلوا في صندوق اللزق لحد ما يتصلحوا.`
                    : `${importReport.skippedInvalid} with a problem were skipped and stayed in the paste box until fixed.`}
                </p>
              )}
              {importReport.skippedExcluded > 0 && (
                <p className="text-xs text-slate-600">
                  {isArabic
                    ? `اتخطى ${importReport.skippedExcluded} شلت علامتهم بنفسك، وفضلوا في صندوق اللزق.`
                    : `${importReport.skippedExcluded} you unchecked were skipped and stayed in the paste box.`}
                </p>
              )}
              {importReport.notAttempted > 0 && (
                <p className="text-xs font-semibold text-amber-700">
                  {isArabic
                    ? `وقفت الاستيراد قبل ${importReport.notAttempted} سؤال، وفضلوا في صندوق اللزق.`
                    : `You stopped the import before ${importReport.notAttempted} questions, they stayed in the paste box.`}
                </p>
              )}
              {importReport.overflow > 0 && (
                <p className="text-xs text-slate-600">
                  {isArabic
                    ? `و${importReport.overflow} فوق حد الخمسين ما اتاخدوش أصلًا، الصقهم في مرة تانية.`
                    : `And ${importReport.overflow} over the fifty limit were not taken at all, paste them separately.`}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={importProgress !== null || importSelected.length === 0}
              onClick={() => void submitImport()}
            >
              <ClipboardPaste aria-hidden="true" className="w-4 h-4" />
              {isArabic
                ? `استورد ${importSelected.length} سؤال جاهز`
                : `Import ${importSelected.length} ready questions`}
            </Button>
            {importProgress && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  importStopRef.current = true;
                }}
              >
                {isArabic ? 'وقف بعد السؤال الحالي' : 'Stop after the current question'}
              </Button>
            )}
            {importText && !importProgress && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setImportText('');
                  setImportExcluded([]);
                  setImportReport(null);
                }}
              >
                <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
                {isArabic ? 'امسح النص' : 'Clear text'}
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

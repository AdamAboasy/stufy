import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, FileWarning, Plus, Trash2, X } from 'lucide-react';
import { Button } from '../ui/button';
import { loadBank } from '../../data/questions';
import { isPrintedQuestion, type GeneratedQuestion, type QuestionBank } from '../../lib/questions';
import type { LessonView } from '../../lib/questionIndex';
import { textDir } from '../../lib/bidi';
import { hasPatch, patchFromQuestion, type ActorRole, type QuestionPatch, type QuestionReview, type ReviewStatus } from '../../lib/reviewMerge';
import { commitReview, subscribeBookReviews } from '../../lib/questionReviews';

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
      customQuestion: custom,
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

  const submitAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!adding) return;
    const prompt = adding.prompt.trim();
    const answer = adding.answer.trim();
    if (prompt.length < 5 || answer.length === 0) {
      setMessage({
        kind: 'error',
        text: isArabic ? 'السؤال والإجابة مطلوبين. اكتبهم الأول.' : 'The question and the answer are both required.'
      });
      return;
    }
    const options = adding.format === 'mcq' ? adding.options.map(option => option.trim()).filter(Boolean) : undefined;
    if (adding.format === 'mcq' && (!options || options.length < 2)) {
      setMessage({ kind: 'error', text: isArabic ? 'سؤال الاختيار محتاج اختيارين على الأقل.' : 'A multiple choice question needs at least two options.' });
      return;
    }
    const page = Number(adding.page);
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
            {isArabic ? `${questions.length} سؤال في الدرس` : `${questions.length} questions in this lesson`}
          </p>
        </div>
      </div>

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
        <ul className="space-y-2">
          {questions.map((question, index) => {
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
                      onClick={() =>
                        setEditing({
                          id: question.id,
                          prompt: question.prompt,
                          options: question.options ? [...question.options] : [],
                          answer: question.answer,
                          answerNote: question.answerNote ?? ''
                        })
                      }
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
                      <input
                        id={`answer-${question.id}`}
                        value={editing.answer}
                        onChange={event => setEditing({ ...editing, answer: event.target.value })}
                        className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                      />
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

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={busyId === question.id}
                        onClick={() => {
                          const edited: GeneratedQuestion = {
                            ...question,
                            prompt: editing.prompt,
                            answer: editing.answer,
                            answerNote: editing.answerNote,
                            ...(question.format === 'mcq'
                              ? { options: editing.options.map(option => option.trim()).filter(Boolean) }
                              : {})
                          };
                          const patch = patchFromQuestion(question, edited);
                          if (!hasPatch(patch)) {
                            setMessage({
                              kind: 'error',
                              text: isArabic ? 'مفيش تغيير في السؤال. عدّل حاجة أو اقفل.' : 'Nothing changed. Edit something or close.'
                            });
                            return;
                          }
                          void save(question, 'edited', patch);
                        }}
                      >
                        {isArabic ? 'حفظ التعديل' : 'Save edit'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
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
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            setAdding({ format: 'mcq', prompt: '', options: ['', ''], answer: '', page: String(lesson.printedPage) })
          }
        >
          <Plus aria-hidden="true" className="w-4 h-4" />
          {isArabic ? 'أضف سؤال للدرس' : 'Add a question'}
        </Button>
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
            <input
              id="new-answer"
              value={adding.answer}
              onChange={event => setAdding({ ...adding, answer: event.target.value })}
              className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
          </div>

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
            <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(null)}>
              <X aria-hidden="true" className="w-3.5 h-3.5" />
              {isArabic ? 'إلغاء' : 'Cancel'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};

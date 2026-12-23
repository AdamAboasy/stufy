import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Trash2, Sparkles, Undo2 } from 'lucide-react';
import { Button } from '../ui/button';
import { loadBank, loadManifest } from '../../data/questions';
import { isAutoMarkable, isPrintedQuestion, type GeneratedQuestion, type QuestionBank } from '../../lib/questions';
import { hideQuestions, unhideQuestion } from '../../lib/questionOverrides';
import { lessonViews, visibleCounts, type HiddenByLesson, type LessonView, type Manifest } from '../../lib/questionIndex';
import { bookParts, subjectLabel, systemLabel, languageLabel } from '../../lib/subjects';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import { dirProps } from '../../lib/bidi';
import { SourceBookNote } from '../student/SourceBookNote';

interface Props {
  isArabic: boolean;
  hidden: Set<string>;
  hiddenByLesson?: HiddenByLesson;
}

/**
 * مراجعة الأسئلة المولّدة: كتاب ← درس ← أسئلة.
 * الحذف على مستويين: سؤال واحد، أو الدرس كله. الاتنين مسافتين اتنين بالظبط:
 * زرار الحذف، وبعده تأكيد.
 *
 * الشاشة بتتقري من فهرس البنوك: الكتب والدروس والعدادات من غير تحميل أي بنك.
 * بنك الكتاب بيتحمّل لما المدرس يفتح درس منه أو يحذف منه، وبنك واحد بس في المرة.
 */
export const QuestionsReview: React.FC<Props> = ({ isArabic, hidden, hiddenByLesson }) => {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [manifestAttempt, setManifestAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setManifestError(null);
    loadManifest()
      .then(loaded => {
        if (live) setManifest(loaded);
      })
      .catch(err => {
        if (live) setManifestError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      live = false;
    };
  }, [manifestAttempt]);

  const banks = useMemo(() => manifest?.banks ?? [], [manifest]);
  const [openLesson, setOpenLesson] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ bookKey: string; bank: QuestionBank } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ensureBank = async (bookKey: string): Promise<QuestionBank> => {
    if (loaded && loaded.bookKey === bookKey) return loaded.bank;
    setLoadError(null);
    const bank = await loadBank(bookKey);
    setLoaded({ bookKey, bank });
    return bank;
  };

  const toggleLesson = async (bookKey: string, lessonId: string) => {
    if (openLesson === lessonId) {
      setOpenLesson(null);
      return;
    }
    setOpenLesson(lessonId);
    try {
      await ensureBank(bookKey);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  };

  /** الحذف بيحسب الأسئلة الظاهرة من البنك نفسه، مش من العداد */
  const hideLessonQuestions = async (bookKey: string, lessonId: string, onlyAuthored: boolean) => {
    setBusy(true);
    try {
      const bank = await ensureBank(bookKey);
      const questions = bank.questions.filter(
        q => q.lessonId === lessonId && !hidden.has(q.id) && (!onlyAuthored || !isPrintedQuestion(q))
      );
      await hideQuestions(questions, bookKey);
      setConfirming(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!manifest) {
    return manifestError ? (
      <div className="space-y-2">
        <p className="text-xs text-rose-700">
          {isArabic ? 'فهرس الأسئلة ما نزلش.' : 'The question index did not load.'}
        </p>
        <Button onClick={() => setManifestAttempt(n => n + 1)}>
          {isArabic ? 'حاول تاني' : 'Try again'}
        </Button>
      </div>
    ) : (
      <p className="text-xs text-slate-500 flex items-center gap-2">
        <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-slate-300 border-t-brand-blue animate-spin" aria-hidden="true" />
        {isArabic ? 'بنجهّز فهرس الأسئلة…' : 'Loading the question index…'}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {banks.map(meta => {
        // الدرس اللي فيه أسئلة مقالية بس مش درس فاضي: لازم يظهر للمراجعة برضه.
        const lessons: LessonView[] = lessonViews(meta).filter(lesson => lesson.total > 0);
        const openBank = loaded && loaded.bookKey === meta.bookKey ? loaded.bank : null;
        // عنوان مقروء بدل bookKey الخام (g|sec-2|chemistry|en) — اللغة بتظهر
        // جنب المادة عشان النسخة الإنجليزية ما تطوفش من غير شارة
        const parts = bookParts(meta.bookKey);
        const stageLabel = ACADEMIC_STAGES.find(item => item.id === parts.stage);
        const lang = languageLabel(parts.language, isArabic);
        return (
          <div key={meta.bookKey} className="rounded-2xl border border-line bg-surface-raised p-4">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-black text-slate-900">
                {subjectLabel(parts.subject, isArabic)}
                {stageLabel ? ` · ${isArabic ? stageLabel.labelAr : stageLabel.labelEn}` : ''}
                {' · '}
                {systemLabel(parts.system, isArabic)}
                {lang && ` · ${lang}`}
              </h3>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                {isArabic ? 'أسئلة مولّدة' : 'generated'}
              </span>
              <span className="text-[11px] text-slate-500">
                {meta.questions} {isArabic ? 'سؤال' : 'questions'} · {lessons.length} {isArabic ? 'درس' : 'lessons'}
              </span>
              {meta.problems > 0 && (
                <span className="text-[11px] text-rose-700">{meta.problems} {isArabic ? 'مشكلة في البنك' : 'bank problems'}</span>
              )}
            </div>

            <ul className="mt-3 divide-y divide-line">
              {lessons.map(lesson => {
                const counts = visibleCounts(lesson, hiddenByLesson);
                const isOpen = openLesson === lesson.lessonId;
                const questions: GeneratedQuestion[] | null =
                  isOpen && openBank ? openBank.questions.filter(q => q.lessonId === lesson.lessonId) : null;
                return (
                  <li key={lesson.lessonId} className="py-2">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => void toggleLesson(meta.bookKey, lesson.lessonId)}
                        className="flex-1 min-h-[44px] flex items-center gap-2 text-start"
                      >
                        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                        <span className="text-xs font-semibold text-slate-800">{lesson.title}</span>
                        <span className="text-[11px] text-slate-500">
                          {counts.total}/{lesson.total}
                        </span>
                      </button>
                      {confirming === lesson.lessonId ? (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy}
                            onClick={() => void hideLessonQuestions(meta.bookKey, lesson.lessonId, false)}
                          >
                            {isArabic ? 'تأكيد الحذف' : 'Confirm'}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setConfirming(null)}>
                            {isArabic ? 'إلغاء' : 'Cancel'}
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="dangerQuiet"
                          size="sm"
                          onClick={() => setConfirming(lesson.lessonId)}
                          disabled={counts.total === 0}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {isArabic ? 'حذف أسئلة الدرس' : 'Delete lesson questions'}
                        </Button>
                      )}
                      {lesson.authored > 0 && confirming !== lesson.lessonId && (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          onClick={() => void hideLessonQuestions(meta.bookKey, lesson.lessonId, true)}
                          disabled={busy}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {isArabic ? `حذف التدريب الإضافي (${lesson.authored})` : `Delete extra practice (${lesson.authored})`}
                        </Button>
                      )}
                    </div>

                    {isOpen && !questions && (
                      <p className="mt-2 ps-6 text-[11px] text-slate-500 flex items-center gap-2">
                        {loadError ? (
                          <>
                            {isArabic ? 'أسئلة الدرس ما نزلتش.' : 'The lesson questions did not load.'}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-brand-blue-dark"
                              onClick={() => void toggleLesson(meta.bookKey, lesson.lessonId)}
                            >
                              {isArabic ? 'حاول تاني' : 'Try again'}
                            </Button>
                          </>
                        ) : (
                          <>
                            <span className="inline-block w-3 h-3 rounded-full border-2 border-slate-300 border-t-brand-blue animate-spin" aria-hidden="true" />
                            {isArabic ? 'بنجهّز الأسئلة…' : 'Loading the questions…'}
                          </>
                        )}
                      </p>
                    )}

                    {questions && (
                      <ul className="mt-2 space-y-2 ps-6">
                        {questions.map(q => (
                          <li key={q.id} className={`text-[11px] rounded-lg border p-2 ${hidden.has(q.id) ? 'border-line bg-surface text-slate-400 line-through' : 'border-line bg-surface text-slate-700'}`}>
                            {q.image && (
                              <img src={q.image} alt="" loading="lazy" className="mb-1 max-h-40 w-auto rounded border border-line bg-white" />
                            )}
                            {q.passage && (
                              <p className="mb-1 whitespace-pre-line rounded border border-line bg-surface p-1.5 text-[10px] leading-relaxed text-slate-600" {...dirProps(q.passage)}>
                                {q.passage}
                              </p>
                            )}
                            <p className="leading-relaxed" {...dirProps(q.prompt)}>
                              <span className={`me-1 inline-block rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${isPrintedQuestion(q) ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                                {isPrintedQuestion(q) ? (isArabic ? 'أسئلة الكتاب' : 'book') : (isArabic ? 'تدريب إضافي' : 'extra')}
                              </span>
                              {q.prompt}
                            </p>
                            <p className="mt-1 text-slate-500">
                              {isArabic ? 'الإجابة: ' : 'Answer: '}
                              <span className="font-bold text-slate-700" {...dirProps(q.answer)}>{q.answer}</span>
                              {q.answerNote && (
                                <span className="block text-[10px] text-amber-700 mt-0.5" {...dirProps(q.answerNote)}>{q.answerNote}</span>
                              )}
                              {' · '}
                              {isAutoMarkable(q) ? (isArabic ? 'تصحيح آلي' : 'auto-marked') : (isArabic ? 'محتاج مراجعة' : 'needs review')}
                              {' · '}
                              {isArabic ? `صفحة ${q.sourcePage}` : `page ${q.sourcePage}`}
                            </p>
                            <SourceBookNote question={q} isArabic={isArabic} className="mt-0.5" />
                            <div className="mt-1">
                              {hidden.has(q.id) ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-brand-blue-dark"
                                  onClick={() => void unhideQuestion(q.id)}
                                >
                                  <Undo2 className="w-3 h-3" aria-hidden="true" />
                                  {isArabic ? 'رجّعه' : 'Restore'}
                                </Button>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-rose-700 hover:bg-rose-50"
                                  onClick={() => void hideQuestions([q], meta.bookKey)}
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                  {isArabic ? 'احذف السؤال' : 'Delete question'}
                                </Button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
};

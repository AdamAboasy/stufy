import React, { useMemo, useState } from 'react';
import { X, Check, AlertCircle, Sparkles, BookOpen, GraduationCap } from 'lucide-react';
import {
  gradeQuiz,
  questionsBySourceForLesson,
  startsWithNumber,
  type GeneratedQuestion,
  type QuestionBank
} from '../../lib/questions';
import { dirProps } from '../../lib/bidi';

interface Props {
  isArabic: boolean;
  bank: QuestionBank;
  lessonId: string;
  lessonTitle: string;
  onClose: () => void;
  /**
   * نتيجة الاختبار بعد التصحيح — أساس تقارير ولي الأمر.
   * بتتنادى مرة واحدة لكل تصحيح، ومفيش أي بيانات تانية بتطلع منها.
   */
  onResult?: (result: { lessonId: string; lessonTitle: string; correct: number; total: number }) => void;
}

/**
 * اختبار قصير بعد ما الطالب يعلّم الدرس كمذاكرة.
 *
 * الأسئلة بتتقسم قسمين ما بيتخلطوش أبدًا:
 * - «أسئلة الكتاب»: منقولة من كتاب الوزارة كما هي.
 * - «تدريب إضافي»: مولّدة من نص الدرس، ومكتوب عليها إنها مش من الوزارة.
 * الدرس اللي فيه مصدر واحد بس بيظهر بقسم واحد، من غير أي قسم فاضي.
 */
/** عدّاد عربي سليم: «سؤال واحد» / «سؤالان» / «٣ أسئلة» بدل «1 سؤال» و«2 سؤالان» */
const countLabel = (n: number): string => (n === 1 ? 'سؤال واحد' : n === 2 ? 'سؤالان' : `${n} أسئلة`);

/**
 * قصّة الشكل من صفحة الكتاب. بتاخد عرض الكارت كله بحد أقصى، وارتفاعها تلقائي
 * فمش بتكسر الشكل على الموبايل، وبتتحمّل متأخرة عشان ما تعطّلش فتح الكويز.
 */
const QuestionImage: React.FC<{ src: string; isArabic: boolean; onZoom: (src: string) => void }> = ({ src, isArabic, onZoom }) => (
  <button type="button" onClick={() => onZoom(src)} className="block w-full" aria-label={isArabic ? 'كبّر الشكل' : 'Enlarge the figure'}>
    <img
      src={src}
      alt={isArabic ? 'شكل من صفحة الكتاب' : 'Figure from the book page'}
      loading="lazy"
      decoding="async"
      className="w-full h-auto max-h-[60svh] object-contain rounded-xl border border-line bg-white"
    />
    <span className="mt-1 inline-block text-[10px] font-bold text-brand-blue">
      {isArabic ? 'كبّر الشكل' : 'Enlarge'}
    </span>
  </button>
);

/** أول سؤال في كل صورة: الشكل بيتعرض مرة واحدة مش مع كل سؤال */
const firstUse = (list: { id: string; image?: string }[]): Map<string, string> => {
  const out = new Map<string, string>();
  for (const q of list) if (q.image && !out.has(q.image)) out.set(q.image, q.id);
  return out;
};

interface QuizSection {
  key: 'printed' | 'authored';
  title: string;
  note: string;
  graded: GeneratedQuestion[];
  open: GeneratedQuestion[];
}

export const LessonQuiz: React.FC<Props> = ({ isArabic, bank, lessonId, lessonTitle, onClose, onResult }) => {
  const split = useMemo(() => questionsBySourceForLesson(bank, lessonId), [bank, lessonId]);

  const sections = useMemo<QuizSection[]>(() => {
    const out: QuizSection[] = [];
    const printedTotal = split.printed.graded.length + split.printed.reviewed.length;
    const authoredTotal = split.authored.graded.length + split.authored.reviewed.length;
    if (printedTotal > 0) {
      out.push({
        key: 'printed',
        title: isArabic ? 'أسئلة الكتاب' : 'Book questions',
        note: isArabic ? 'منقولة من كتاب الوزارة كما هي' : 'Taken from the Ministry book as they are',
        graded: split.printed.graded,
        open: split.printed.reviewed
      });
    }
    if (authoredTotal > 0) {
      out.push({
        key: 'authored',
        title: isArabic ? 'تدريب إضافي' : 'Extra practice',
        note: isArabic
          ? 'أسئلة مولّدة من نص الدرس، مش من الوزارة'
          : 'Questions generated from the lesson text, not from the Ministry',
        graded: split.authored.graded,
        open: split.authored.reviewed
      });
    }
    return out;
  }, [split, isArabic]);

  const questions = useMemo(() => sections.flatMap(s => s.graded), [sections]);
  const openQuestions = useMemo(() => sections.flatMap(s => s.open), [sections]);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [zoomed, setZoomed] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ReturnType<typeof gradeQuiz> | null>(null);

  const submit = () => {
    const graded = gradeQuiz(questions, answers);
    setResult(graded);
    if (graded.total > 0) {
      onResult?.({ lessonId, lessonTitle, correct: graded.correct, total: graded.total });
    }
  };
  const answeredAll = questions.every(q => (answers[q.id] || '').trim().length > 0);

  /** نتيجة كل قسم على حدة، عشان الطالب يعرف هو غلط في الكتاب ولا في التدريب */
  const scoreOf = (list: GeneratedQuestion[]): number =>
    list.filter(q => (answers[q.id] || '') !== '').filter(q => gradeQuiz([q], answers).correct).length;

  const renderGraded = (list: GeneratedQuestion[]) => {
    const first = firstUse(list);
    return list.map((q, i) => {
      const wrong = result?.wrong.find(w => w.question.id === q.id);
      const correct = result && !wrong;
      return (
        <div key={q.id} className="space-y-2">
          {q.image && first.get(q.image) === q.id && (
            <QuestionImage src={q.image} isArabic={isArabic} onZoom={setZoomed} />
          )}
          <p className="text-xs font-semibold text-slate-800 leading-relaxed" {...dirProps(q.prompt)}>
            {startsWithNumber(q.prompt) ? q.prompt : `${i + 1}. ${q.prompt}`}
          </p>
          {q.format === 'mcq' && q.options ? (
            <div className="grid grid-cols-1 gap-1.5">
              {q.options.map(opt => {
                const picked = answers[q.id] === opt;
                return (
                  <button
                    key={opt}
                    onClick={() => !result && setAnswers(a => ({ ...a, [q.id]: opt }))}
                    className={`text-start min-h-[44px] px-3 py-2 rounded-xl border text-xs ${picked ? 'border-brand-blue bg-blue-50 text-slate-900 font-bold' : 'border-line bg-surface text-slate-700'}`}
                    {...dirProps(opt)}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          ) : (
            <input
              value={answers[q.id] || ''}
              onChange={e => setAnswers(a => ({ ...a, [q.id]: e.target.value }))}
              disabled={!!result}
              placeholder={isArabic ? 'اكتب الكلمة الناقصة' : 'Type the missing word'}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line bg-surface text-xs text-slate-900"
            />
          )}
          {result && (
            <p className={`text-[11px] flex items-center gap-1.5 ${correct ? 'text-emerald-700' : 'text-rose-700'}`}>
              {correct ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />}
              {correct
                ? (isArabic ? 'صح' : 'Correct')
                : (isArabic ? `الصح: ${q.answer}` : `Answer: ${q.answer}`)}
            </p>
          )}
        </div>
      );
    });
  };

  const renderOpen = (list: GeneratedQuestion[]) => {
    const first = firstUse(list);
    return list.map((q, i) => (
      <div key={q.id} className="space-y-1.5">
        {q.image && first.get(q.image) === q.id && (
          <QuestionImage src={q.image} isArabic={isArabic} onZoom={setZoomed} />
        )}
        <p className="text-xs font-semibold text-slate-800 leading-relaxed" {...dirProps(q.prompt)}>{i + 1}. {q.prompt}</p>
        {revealed[q.id] ? (
          <div className="bg-surface border border-line rounded-xl px-3 py-2 space-y-1">
            <p className="text-[11px] text-slate-700 leading-relaxed" {...dirProps(q.answer)}>
              {q.answer}
            </p>
            {q.answerNote && (
              <p className="text-[10px] text-amber-700 leading-relaxed" {...dirProps(q.answerNote)}>
                {q.answerNote}
              </p>
            )}
          </div>
        ) : (
          <button
            onClick={() => setRevealed(r => ({ ...r, [q.id]: true }))}
            className="min-h-[44px] px-3 rounded-xl border border-line text-[11px] font-bold text-brand-blue"
          >
            {isArabic ? 'اعرض الإجابة' : 'Show the answer'}
          </button>
        )}
      </div>
    ));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg max-h-[92svh] overflow-y-auto rounded-2xl bg-surface-raised border border-line shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h2 className="text-sm font-black text-slate-900">
              {questions.length === 0
                ? (isArabic ? 'راجع نفسك' : 'Review yourself')
                : (isArabic ? 'اختبر نفسك' : 'Check yourself')}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">{lessonTitle}</p>
          </div>
          <button onClick={onClose} aria-label={isArabic ? 'إغلاق' : 'Close'} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {sections.map(section => (
          <div key={section.key}>
            <div className={`flex items-center gap-1.5 px-4 py-2 border-b text-[11px] ${section.key === 'printed' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
              {section.key === 'printed'
                ? <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                : <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              <span>
                <strong className="font-black">{section.title}</strong>
                {' — '}
                {section.note}
                {section.graded.length > 0 && (
                  <span className="block text-[10px] opacity-80">
                    {isArabic
                      ? `${countLabel(section.graded.length)} بتتصحح آليًا`
                      : `${section.graded.length} auto-marked`}
                    {section.open.length > 0 && (isArabic
                      ? ` · ${countLabel(section.open.length)} للمراجعة`
                      : ` · ${section.open.length} to review`)}
                  </span>
                )}
              </span>
            </div>

            {section.graded.length > 0 && (
              <div className="px-4 py-3 space-y-4">{renderGraded(section.graded)}</div>
            )}

            {section.open.length > 0 && (
              <div className="px-4 pb-3 space-y-3 border-t border-line pt-3">
                <p className="text-[11px] font-bold text-slate-700 inline-flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
                  {isArabic
                    ? 'أسئلة مقالية — فكّر ثم اعرض الإجابة النموذجية'
                    : 'Written questions — think, then reveal the model answer'}
                </p>
                {renderOpen(section.open)}
              </div>
            )}
          </div>
        ))}

        {zoomed && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/90 p-2"
            role="dialog"
            aria-modal="true"
            onClick={() => setZoomed(null)}
          >
            <img src={zoomed} alt={isArabic ? 'شكل من صفحة الكتاب' : 'Figure from the book page'} className="max-h-full max-w-full object-contain" />
            <button
              type="button"
              onClick={() => setZoomed(null)}
              className="absolute top-3 end-3 min-h-[44px] min-w-[44px] rounded-full bg-white/90 text-slate-900 font-bold"
              aria-label={isArabic ? 'إغلاق' : 'Close'}
            >
              ✕
            </button>
          </div>
        )}

        <div className="sticky bottom-0 border-t border-line bg-surface-raised px-4 py-3">
          {questions.length === 0 ? (
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-800 leading-relaxed">
                {isArabic
                  ? `${countLabel(openQuestions.length)} للمراجعة، مفيش أسئلة بتتصحح آليًا في الدرس ده`
                  : `${openQuestions.length} questions to review, nothing auto-marked in this lesson`}
              </span>
              <button onClick={onClose} className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold">
                {isArabic ? 'تمام' : 'Done'}
              </button>
            </div>
          ) : result ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-800">
                {isArabic ? `نتيجتك: ${result.correct} من ${result.total}` : `Score: ${result.correct} of ${result.total}`}
                {sections.length > 1 && (
                  <span className="block text-[11px] font-normal text-slate-500">
                    {sections.map(s => `${s.title}: ${scoreOf(s.graded)}/${s.graded.length}`).join(' · ')}
                  </span>
                )}
                {openQuestions.length > 0 && (
                  <span className="block text-[11px] font-normal text-slate-500">
                    {isArabic
                      ? `و${countLabel(openQuestions.length)} للمراجعة من غير تصحيح`
                      : `plus ${openQuestions.length} to review, not marked`}
                  </span>
                )}
              </span>
              <button onClick={onClose} className="min-h-[44px] px-4 rounded-xl bg-brand-blue text-white text-xs font-bold">
                {isArabic ? 'تمام' : 'Done'}
              </button>
            </div>
          ) : (
            <button
              onClick={submit}
              disabled={!answeredAll}
              className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold disabled:opacity-50"
            >
              {isArabic ? 'صحّح إجاباتي' : 'Check my answers'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

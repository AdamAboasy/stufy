import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Check, AlertCircle, Sparkles, BookOpen, GraduationCap, Printer } from 'lucide-react';
import {
  gradeQuiz,
  startsWithNumber,
  type GeneratedQuestion,
  type QuestionBank
} from '../../lib/questions';
import { dirProps } from '../../lib/bidi';
import { bankFileBookName } from '../../lib/questionSource';
import { cappedNotice } from '../../lib/tierGates';
import {
  capQuizSections,
  lessonQuizSections,
  orderQuizSections,
  type QuizSection
} from '../../lib/quizSections';
import type { SubscriptionPlan } from '../../types';
import { LimitNotice } from './LimitNotice';
import { SourceBookNote } from './SourceBookNote';
import { QuestionPassage } from './QuestionPassage';
import { LessonExplanation } from './LessonExplanation';
import { LessonMapPanel } from './LessonMapPanel';
import { loadLessonMapBook } from '../../data/lessonMaps';
import type { LessonMap, LessonMapLang } from '../../lib/lessonMap';
import { PrintQuestionsSheet } from './PrintQuestionsSheet';
import { buildQuestionSheet, type QuestionSheet } from '../../lib/printableQuestions';
import { useDialogFocus } from '../../lib/useDialogFocus';

/** امتحان = محاولة بتتحسب على الباقة. مراجعة = الأسئلة بتتعرض وتنكشف إجاباتها من غير تصحيح */
/**
 * وضع الكويز: `exam` امتحان بياخد من حد الباقة، و`practice` تدريب مصحّح في باقة
 * مفيهاش امتحانات أصلاً (المجاني) فمش بيعدّي على عدّاد الامتحانات، و`review`
 * مراجعة من غير تصحيح ومن غير دفتر أخطاء.
 */
export type QuizMode = 'exam' | 'practice' | 'review';

interface Props {
  isArabic: boolean;
  bank: QuestionBank;
  lessonId: string;
  lessonTitle: string;
  onClose: () => void;
  /**
   * نتيجة الاختبار بعد التصحيح: أساس تقارير ولي الأمر ودفتر الأخطاء.
   * بتتنادى مرة واحدة لكل تصحيح. `outcomes` نتيجة كل سؤال اتصحح
   * (صح/غلط) عشان الغلط يتسجل في دفتر الأخطاء، ومفيش إجابة الطالب
   * نفسها بتطلع منها.
   */
  onResult?: (result: {
    lessonId: string;
    lessonTitle: string;
    correct: number;
    total: number;
    outcomes: Array<{
      questionId: string;
      prompt: string;
      format: 'mcq' | 'blank';
      options?: string[];
      answer: string;
      correct: boolean;
    }>;
  }) => void;
  /** أقصى عدد أسئلة تتقدّم في المحاولة دي (حد الباقة). Infinity = كل أسئلة الدرس */
  maxQuestions?: number;
  /** المحاولة دي امتحان ولا مراجعة (باقة المجاني من غير امتحانات، وحد الامتحانات لما يخلص) */
  mode?: QuizMode;
  /** سطر بيشرح للطالب إيه اللي وقف أو إيه اللي قصّر الأسئلة */
  notice?: string | null;
  /** باقة الطالب: بيتبني منها سطر «بتشوف أول N سؤال من M» لما الأسئلة تتقصّ */
  plan?: SubscriptionPlan;
  /**
   * مصدر واحد بس: الطالب اختار «كتاب الوزارة» ولا «كتب خارجية» ولا «مولدة»
   * من بار «أسئلتي». من غيرها بنعرض القسمين زي الأول.
   */
  onlySource?: 'printed' | 'authored';
  /** عدد الأسئلة اللي اتقدّمت فعلاً. بيتنادى مرة واحدة عند فتح المحاولة */
  onServed?: (count: number) => void;
  /**
   * بذرة ترتيب الأسئلة: هوية الطالب + اليوم + الدرس.
   *
   * قبل كده الكويز كان بياخد أول N سؤال بترتيب البنك، فطالب المجاني بيشوف نفس
   * العشرة في نفس الدرس كل مرة يفتحه. بالبذرة الترتيب بيتغيّر كل يوم ويثبت في
   * نفس اليوم، والأسئلة المطبوعة بتفضل قبل التدريب زي ما هي.
   */
  seed?: string;
}

/**
 * اختبار قصير بعد ما الطالب يعلّم الدرس كمذاكرة.
 *
 * الأسئلة بتتقسم قسمين ما بيتخلطوش أبدًا:
 * - المطبوع: منسوخ من كتاب (كتاب الوزارة أو كتاب خارجي)، والقسم بيسمّي الكتاب
 *   اللي أسئلته جوّاه فعلًا، مش «كتاب الوزارة» على طول.
 * - «تدريب إضافي»: مولّد من نص الدرس، ومكتوب عليه إنه مش من أي كتاب.
 * الدرس اللي فيه مصدر واحد بس بيظهر بقسم واحد، من غير أي قسم فاضي.
 * `onlySource` بتحصر المحاولة في مصدر واحد لما الطالب يختاره من بار «أسئلتي».
 *
 * حدود الباقة بتتطبّق هنا عند نقطة العرض نفسها: `maxQuestions` بتقصّ الأسئلة
 * اللي بتتقدّم للطالب (الأولوية للأسئلة المطبوعة وترتيب الدرس)، و`mode: 'review'`
 * بيعرض الأسئلة للمراجعة من غير تصحيح لما الباقة تمنع امتحان.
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

export const LessonQuiz: React.FC<Props> = ({
  isArabic,
  bank,
  lessonId,
  lessonTitle,
  onClose,
  onResult,
  maxQuestions = Infinity,
  mode = 'exam',
  notice = null,
  plan,
  onlySource,
  onServed,
  seed
}) => {
  /** اسم الكتاب اللي البنك ده منه، عشان قسم الأسئلة المطبوعة يسمّي كتابه */
  const bankName = useMemo(() => bankFileBookName(bank), [bank]);

  /**
   * خريطة الدرس وطريقة مذاكرته: ملف الكتاب بيتحمّل مرة واحدة وبعدها بيتخزّن.
   * الدرس اللي مالوش خريطة (كتب لسه ما اتعملتش) بيرجع null والشاشة ما بتعرضش حاجة.
   */
  const [lessonMap, setLessonMap] = useState<LessonMap | null>(null);
  const [mapLang, setMapLang] = useState<LessonMapLang>('ar');
  useEffect(() => {
    let alive = true;
    setLessonMap(null);
    void loadLessonMapBook(bank.bookKey).then(book => {
      if (!alive || !book) return;
      setMapLang(book.lang);
      setLessonMap(book.lessons.find(lesson => lesson.lessonId === lessonId) ?? null);
    });
    return () => {
      alive = false;
    };
  }, [bank.bookKey, lessonId]);

  /** شاشة ما قبل الامتحان: الخريطة بتتفتح قبل البدء، وبعد البدء بتتقفل */
  const [prep, setPrep] = useState(false);

  const allSections = useMemo<QuizSection[]>(
    () => lessonQuizSections(bank, lessonId, isArabic, onlySource),
    [bank, lessonId, isArabic, onlySource]
  );

  // القصّ الأول (بترتيب البنك) بعدين الترتيب ببذرة:
  // المجموعة المسموحة للباقة بقت ثابتة (`capBankQuestions` على السيرفر بتحسب
  // نفسها)، والبذرة بتغيّر ترتيب العرض جوه المجموعة دي بس. لو عكسنا الاتنين
  // كان الطالب بيشوف سؤال مالوش إجابة عند السيرفر.
  const cappedSections = useMemo(() => capQuizSections(allSections, maxQuestions), [allSections, maxQuestions]);
  const sections = useMemo(() => orderQuizSections(cappedSections, seed), [cappedSections, seed]);
  const questions = useMemo(() => sections.flatMap(s => s.graded), [sections]);
  const openQuestions = useMemo(() => sections.flatMap(s => s.open), [sections]);
  /** كل اللي اتقدّم للطالب في المحاولة دي: المصحّح والمراجعة */
  const served = useMemo(
    () => sections.reduce((n, s) => n + s.graded.length + s.open.length, 0),
    [sections]
  );
  /** إجمالي الدرس قبل حد الباقة، عشان السطر يقول «N من M» */
  const lessonTotal = useMemo(
    () => allSections.reduce((n, s) => n + s.graded.length + s.open.length, 0),
    [allSections]
  );
  const capNote = plan ? cappedNotice(plan, served, lessonTotal, isArabic) : '';
  const noticeText = [notice, capNote].filter(Boolean).join(' ');

  // الامتحان بيسأل «ابدأ؟» الأول، ووضع التدريب والمراجعة بيدخلوا على طول
  const [started, setStarted] = useState(mode !== 'exam');
  // الأسئلة اتقدّمت فعلاً دلوقتي: بنبلّغ الأب مرة واحدة عشان العدّاد يتكتب مرة واحدة
  const reported = useRef(false);
  const servedRef = useRef(onServed);
  servedRef.current = onServed;
  // الامتحان ما بيبدأش غير بعد تأكيد البدء: العدّاد ما بيتكتبش لو الطالب رجع
  // من شاشة التأكيد، عشان محاولة ما خدتش من باقته ما تتسجّلش عليه
  useEffect(() => {
    if (reported.current) return;
    if (mode === 'exam' && !started) return;
    reported.current = true;
    servedRef.current?.(served);
  }, [served, mode, started]);

  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  // وضع المراجعة: الخيار اللي الطالب داس عليه — الضغطة بتعلّمه وبتكشف الإجابة على طول
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [zoomed, setZoomed] = useState<string | null>(null);
  // طباعة الأسئلة: الورقة بتتبني من نفس الأقسام المقصوصة بحد الباقة، فمفيش طريق لأسئلة زيادة
  const [printJob, setPrintJob] = useState<{ id: number; sheet: QuestionSheet; withAnswers: boolean } | null>(null);
  const printSeq = useRef(0);
  const startPrint = (withAnswers: boolean) => {
    printSeq.current += 1;
    setPrintJob({ id: printSeq.current, sheet: buildQuestionSheet(sections, lessonTotal), withAnswers });
  };
  const dialogRef = useDialogFocus<HTMLDivElement>(true);
  const zoomRef = useDialogFocus<HTMLDivElement>(zoomed !== null);
  // Escape وانت مكبّر الشكل يقفل التكبير بس، مش الاختبار كله:
  // capture + stopPropagation عشان مستمع الأب ما يلحقش يقفل المحاولة
  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setZoomed(null);
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [zoomed]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ReturnType<typeof gradeQuiz> | null>(null);
  /**
   * قفل الامتحان: من لحظة البدء لحد التسليم مفيش خروج، عشان المحاولة ما تتحسبش
   * امتحان على الطالب وهو مشّي. التدريب والمراجعة بيتقفلوا عادي زي الأول.
   */
  const examLocked = mode === 'exam' && started && !result;
  // قفل الامتحان: Escape ما يقفلش المحاولة قبل التسليم، ومستمع الشاشة الأب
  // بيتوقف كمان (stopImmediatePropagation) عشان ما يلحقش يقفلها
  useEffect(() => {
    if (!examLocked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [examLocked]);

  // سؤال واحد في المرة: الطالب على الموبايل كان بيشوف ٥ أسئلة في سكرول واحد
  // ومش عارف إن فيه غير سؤال واحد، وزرار التصحيح كان آخر الصفحة.
  const [step, setStep] = useState(0);

  const review = mode === 'review';
  const submit = () => {
    const graded = gradeQuiz(questions, answers);
    setResult(graded);
    // تقارير ولي الأمر ودفتر الأخطاء بيتبنوا على نفس التصحيح ده، وبتتنادى مرة واحدة لكل محاولة
    if (graded.total > 0) {
      const wrongIds = new Set(graded.wrong.map(w => w.question.id));
      onResult?.({
        lessonId,
        lessonTitle,
        correct: graded.correct,
        total: graded.total,
        outcomes: questions.map(q => ({
          questionId: q.id,
          prompt: q.prompt,
          format: q.format === 'mcq' ? 'mcq' : 'blank',
          ...(q.format === 'mcq' && q.options ? { options: q.options } : {}),
          answer: q.answer,
          correct: !wrongIds.has(q.id)
        }))
      });
    }
  };
  const answeredAll = questions.every(q => (answers[q.id] || '').trim().length > 0);
  /** كل الأسئلة المصححة في قايمة واحدة — العرض بقى سؤال واحد في المرة */
  const gradedFlat = sections.flatMap(section => section.graded.map(q => ({ q, section })));
  const current = gradedFlat[Math.min(step, Math.max(gradedFlat.length - 1, 0))];
  const currentAnswered = current ? (answers[current.q.id] || '').trim().length > 0 : false;

  /** نتيجة كل قسم على حدة، عشان الطالب يعرف هو غلط في الكتاب ولا في التدريب */
  const scoreOf = (list: GeneratedQuestion[]): number =>
    list.filter(q => (answers[q.id] || '') !== '').filter(q => gradeQuiz([q], answers).correct).length;

  const renderGraded = (list: GeneratedQuestion[], numberFrom = 1) => {
    const first = firstUse(list);
    return list.map((q, i) => {
      const wrong = result?.wrong.find(w => w.question.id === q.id);
      const correct = result && !wrong;
      return (
        <div key={q.id} className="space-y-2">
          {q.image && first.get(q.image) === q.id && (
            <QuestionImage src={q.image} isArabic={isArabic} onZoom={setZoomed} />
          )}
          <QuestionPassage passage={q.passage} isArabic={isArabic} />
          <p className="text-xs font-semibold text-slate-800 leading-relaxed" {...dirProps(q.prompt)}>
            {startsWithNumber(q.prompt) ? q.prompt : `${numberFrom + i}. ${q.prompt}`}
          </p>
          <SourceBookNote question={q} isArabic={isArabic} bankName={bankName} />
          {q.format === 'mcq' && q.options ? (
            <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label={q.prompt}>
              {q.options.map(opt => {
                const picked = answers[q.id] === opt;
                return (
                  <button
                    key={opt}
                    role="radio"
                    aria-checked={picked}
                    onClick={() => !result && setAnswers(a => ({ ...a, [q.id]: opt }))}
                    className={`text-start min-h-[48px] px-3 py-2.5 rounded-xl border-2 text-sm transition-colors ${picked ? 'border-brand-blue bg-blue-50 text-slate-900 font-bold' : 'border-slate-300 bg-white text-slate-800 shadow-sm active:bg-slate-50'}`}
                    {...dirProps(opt)}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          ) : (
            <input
              aria-label={q.prompt}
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

  /** سؤال بيتعرض وتنكشف إجابته: للمقالي في الامتحان، ولكل الأسئلة في وضع المراجعة */
  const renderReveal = (list: GeneratedQuestion[], showOptions: boolean) => {
    const first = firstUse(list);
    return list.map((q, i) => (
      <div key={q.id} className="space-y-1.5">
        {q.image && first.get(q.image) === q.id && (
          <QuestionImage src={q.image} isArabic={isArabic} onZoom={setZoomed} />
        )}
        <p className="text-xs font-semibold text-slate-800 leading-relaxed" {...dirProps(q.prompt)}>{i + 1}. {q.prompt}</p>
        <SourceBookNote question={q} isArabic={isArabic} bankName={bankName} />
        {showOptions && q.options && q.options.length > 0 && (
          <ul className="grid grid-cols-1 gap-1">
            {q.options.map(opt => {
              const isPicked = picked[q.id] === opt;
              const isAnswer = !!revealed[q.id] && opt.trim() === String(q.answer || '').trim();
              const isWrongPick = !!revealed[q.id] && isPicked && !isAnswer;
              return (
                <li key={opt}>
                  <button
                    type="button"
                    aria-pressed={isPicked}
                    onClick={() => {
                      setPicked(p => ({ ...p, [q.id]: opt }));
                      setRevealed(r => ({ ...r, [q.id]: true }));
                    }}
                    className={`w-full min-h-[44px] flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs text-start transition-colors ${
                      isAnswer
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-800 font-bold'
                        : isWrongPick
                          ? 'border-rose-400 bg-rose-50 text-rose-800'
                          : isPicked
                            ? 'border-brand-blue bg-brand-blue/10 text-slate-900 font-bold'
                            : 'border-line bg-surface text-slate-700 hover:border-brand-blue/60'
                    }`}
                    {...dirProps(opt)}
                  >
                    <span className="min-w-0 flex-1">{opt}</span>
                    {isAnswer && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-quiz-title"
        className="relative w-full max-w-lg max-h-[92svh] overflow-y-auto rounded-2xl bg-surface-raised border border-line shadow-lg"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h2 id="lesson-quiz-title" className="text-sm font-black text-slate-900">
              {review
                ? (isArabic ? 'مراجعة الدرس' : 'Lesson review')
                : questions.length === 0
                  ? (isArabic ? 'راجع نفسك' : 'Review yourself')
                  : (isArabic ? 'اختبر نفسك' : 'Check yourself')}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">{lessonTitle}</p>
          </div>
          {!examLocked && (
            <button onClick={onClose} aria-label={isArabic ? 'إغلاق' : 'Close'} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {mode === 'exam' && !started && (
          <div
            className={`absolute inset-0 z-20 flex flex-col gap-3 rounded-2xl bg-surface-raised p-5 ${
              prep ? 'justify-start overflow-y-auto' : 'justify-center'
            }`}
          >
            {prep ? (
              <>
                <p className="text-sm font-black text-slate-900">
                  {isArabic ? 'راجع الخريطة قبل ما تبدأ' : 'Review the map before you start'}
                </p>
                <LessonMapPanel map={lessonMap} lang={mapLang} isArabic={isArabic} flush />
                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    data-autofocus
                    onClick={() => setStarted(true)}
                    className="min-h-[44px] w-full rounded-xl bg-brand-blue text-xs font-bold text-white"
                  >
                    {isArabic ? 'ابدأ الامتحان' : 'Start exam'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrep(false)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
                  >
                    {isArabic ? 'رجوع للتأكيد' : 'Back to confirmation'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm font-black text-slate-900">
                  {isArabic ? 'هتبدأ امتحان الدرس' : 'Start the lesson exam'}
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  {isArabic
                    ? `${gradedFlat.length} أسئلة بتتصحح. أول ما تبدأ مش هتقدر تخرج قبل ما تسلّم، والامتحان بيتحسب من حد باقتك.`
                    : `${gradedFlat.length} questions, auto-marked. Once you start you cannot leave until you submit, and the exam counts against your plan.`}
                </p>
                <button
                  type="button"
                  data-autofocus
                  onClick={() => setStarted(true)}
                  className="min-h-[44px] w-full rounded-xl bg-brand-blue text-xs font-bold text-white"
                >
                  {isArabic ? 'ابدأ الامتحان' : 'Start exam'}
                </button>
                {lessonMap && (
                  <button
                    type="button"
                    onClick={() => setPrep(true)}
                    className="min-h-[44px] w-full rounded-xl border border-brand-blue/40 bg-brand-blue/5 text-xs font-bold text-brand-blue-dark"
                  >
                    {isArabic ? 'شوف الخريطة وطريقة المذاكرة' : 'See the map and study method'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
                >
                  {isArabic ? 'رجوع' : 'Back'}
                </button>
              </>
            )}
          </div>
        )}

        {noticeText && (
          <div className="px-4 pt-3">
            <LimitNotice text={noticeText} isArabic={isArabic} />
          </div>
        )}

        {/* الطباعة: في الامتحان بعد التسليم بس، عشان الأسئلة ما تتسرّبش قبل ما المحاولة تتحسب */}
        {served > 0 && (mode !== 'exam' || !!result) && (
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
            <button
              type="button"
              onClick={() => startPrint(false)}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              {isArabic ? 'اطبع الأسئلة PDF' : 'Print questions (PDF)'}
            </button>
            <button
              type="button"
              onClick={() => startPrint(true)}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              {isArabic ? 'ومعاها ورقة الإجابات' : 'With answer key'}
            </button>
          </div>
        )}

        {/* الخريطة وطريقة المذاكرة فوق الشرح. في الامتحان بتظهر قبل البدء (شاشة
            المراجعة) وبعد التسليم، ومش وسط المحاولة. */}
        {(mode !== 'exam' || !!result) && <LessonMapPanel map={lessonMap} lang={mapLang} isArabic={isArabic} />}

        {/* الشرح بيتعرض في التدريب والمراجعة بس: الامتحان ما فيهوش مساعدة */}
        {mode !== 'exam' && <LessonExplanation isArabic={isArabic} bookKey={bank.bookKey} lessonId={lessonId} />}

        {!review && !result && gradedFlat.length > 0 ? (
          <div className="px-4 py-3 space-y-3">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
              <span className="rounded-full bg-brand-blue/10 px-2.5 py-1 text-brand-blue-dark">
                {isArabic
                  ? `سؤال ${Math.min(step, gradedFlat.length - 1) + 1} من ${gradedFlat.length}`
                  : `Question ${Math.min(step, gradedFlat.length - 1) + 1} of ${gradedFlat.length}`}
              </span>
              <span className="truncate text-slate-500">{current?.section.title}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
              <div
                className="h-full rounded-full bg-brand-blue transition-all"
                style={{ width: `${((Math.min(step, gradedFlat.length - 1) + 1) / gradedFlat.length) * 100}%` }}
              />
            </div>
            {current && (
              <div className="space-y-3">
                {renderGraded([current.q], Math.min(step, gradedFlat.length - 1) + 1)}
              </div>
            )}
          </div>
        ) : (
        sections.map(section => (
          <div key={section.key}>
            <div className={`flex items-center gap-1.5 px-4 py-2 border-b text-[11px] ${section.key === 'printed' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
              {section.key === 'printed'
                ? <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                : <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              <span>
                <strong className="font-black">{section.title}</strong>
                {' · '}
                {section.note}
                {section.graded.length + section.open.length > 0 && (
                  <span className="block text-[10px] opacity-80">
                    {review
                      ? (isArabic
                          ? `${countLabel(section.graded.length + section.open.length)} للمراجعة`
                          : `${section.graded.length + section.open.length} to review`)
                      : (isArabic
                          ? `${countLabel(section.graded.length)} بتتصحح آليًا`
                          : `${section.graded.length} auto-marked`)}
                    {!review && section.open.length > 0 && (isArabic
                      ? ` · ${countLabel(section.open.length)} للمراجعة`
                      : ` · ${section.open.length} to review`)}
                  </span>
                )}
              </span>
            </div>

            {review ? (
              <div className="px-4 py-3 space-y-3">
                {renderReveal([...section.graded, ...section.open], true)}
              </div>
            ) : (
              <>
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
                    {renderReveal(section.open, false)}
                  </div>
                )}
              </>
            )}
          </div>
        ))
        )}

        {printJob && (
          <PrintQuestionsSheet
            key={printJob.id}
            sheet={printJob.sheet}
            title={lessonTitle}
            isArabic={isArabic}
            withAnswers={printJob.withAnswers}
            onDone={() => setPrintJob(null)}
          />
        )}

        {zoomed && (
          <div
            ref={zoomRef}
            tabIndex={-1}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/90 p-2"
            role="dialog"
            aria-modal="true"
            aria-label={isArabic ? 'شكل من صفحة الكتاب مكبّر' : 'Enlarged figure from the book page'}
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
          {review ? (
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-800 leading-relaxed">
                {isArabic
                  ? `${countLabel(served)} للمراجعة. الإجابة بتظهر لما تضغط عليها.`
                  : `${served} question${served === 1 ? '' : 's'} to review. Tap to reveal each answer.`}
              </span>
              <button onClick={onClose} className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold">
                {isArabic ? 'تمام' : 'Done'}
              </button>
            </div>
          ) : questions.length === 0 ? (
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
              <span role="status" className="text-xs font-bold text-slate-800">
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
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => startPrint(true)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  {isArabic ? 'اطبع الدرس' : 'Print lesson'}
                </button>
                <button onClick={onClose} className="min-h-[44px] px-4 rounded-xl bg-brand-blue text-white text-xs font-bold">
                  {isArabic ? 'تمام' : 'Done'}
                </button>
              </div>
            </div>
          ) : gradedFlat.length > 0 ? (
            <div className="flex items-center gap-2">
              {step > 0 && (
                <button
                  type="button"
                  onClick={() => setStep(s => Math.max(0, s - 1))}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
                >
                  {isArabic ? 'السابق' : 'Back'}
                </button>
              )}
              {step < gradedFlat.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStep(s => Math.min(gradedFlat.length - 1, s + 1))}
                  disabled={!currentAnswered}
                  className="flex-1 min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold disabled:opacity-50"
                >
                  {isArabic ? 'السؤال اللي بعده' : 'Next question'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submit}
                  disabled={!answeredAll && mode !== 'exam'}
                  className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
                >
                  {isArabic ? 'صحّح إجاباتي' : 'Check my answers'}
                </button>
              )}
            </div>
          ) : (
            <button
              onClick={submit}
              disabled={!answeredAll && mode !== 'exam'}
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

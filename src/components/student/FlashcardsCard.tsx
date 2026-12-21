import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Layers, RotateCcw } from 'lucide-react';
import type { MistakeEntry } from '../../types';
import {
  answerFlashcard,
  buildFlashcardDeck,
  createFlashcardSession,
  currentFlashcardId,
  flashcardProgress,
  MAX_FLASHCARDS_PER_SESSION,
  type Flashcard,
  type FlashcardSession,
  type FlashcardVerdict
} from '../../lib/flashcards';
import { subjectLabel } from '../../lib/subjects';
import { dirProps } from '../../lib/bidi';

interface Props {
  mistakes: MistakeEntry[] | null | undefined;
  isArabic: boolean;
  /** النهارده YYYY-MM-DD بتوقيت القاهرة */
  today: string;
  /**
   * تقارير ولي الأمر مشمولة في باقة الطالب؟ لو أيوه، البطاقات أسئلة
   * وإجابات للمذاكرة بس: من غير عدّادات مواد ولا علامة درس ضعيف ولا
   * عدد مرات غلط، وترتيب دروس الضعف ما بيشتغلش أصلًا.
   */
  guardianReportingInPlan: boolean;
  /** دروس محتاجة شغل، وبتتبعت بس لما تفاصيل الضعف من حق الطالب */
  weakLessonIds?: string[];
  /** حكم الطالب بعد قلب الكارت: «لسه بتعلّمها» بتقرّب المعاد، و«عارفها» مراجعة بس */
  onVerdict?: (questionId: string, verdict: FlashcardVerdict) => void;
}

const dateLabel = (iso: string, isArabic: boolean): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  if (!iso || Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(isArabic ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  });
};

/**
 * بطاقات مراجعة من دفتر الأخطاء في صفحة الأسئلة: الكارت سؤال من
 * اللي غلط فيه الطالب، يقلبه يشوف الإجابة، ويقول عارفها ولا لسه
 * بيتعلّمها. اللي لسه بيتعلّمه بيرجع في نفس الجولة ومعاده في
 * الدفتر بيقرّب. «عارفها» بعد ما شاف الإجابة مراجعة مش إتقان،
 * والسؤال بيفضل في الدفتر لحد ما يجاوبه صح من غير ما يبص.
 */
export const FlashcardsCard: React.FC<Props> = ({
  mistakes,
  isArabic,
  today,
  guardianReportingInPlan,
  weakLessonIds,
  onVerdict
}) => {
  const deck = useMemo(
    () =>
      buildFlashcardDeck(mistakes, {
        today,
        audience: 'student',
        guardianReportingInPlan,
        weakLessonIds
      }),
    [mistakes, today, guardianReportingInPlan, weakLessonIds]
  );
  // الجولة لقطة من البطاقات وقت ما بدأت: حفظ حكم بيغيّر الدفتر،
  // ومش عايزين الكروت تتبدل أو تتخلط في نص الجولة
  const [sessionCards, setSessionCards] = useState<Flashcard[] | null>(null);
  const [session, setSession] = useState<FlashcardSession | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [endedEarly, setEndedEarly] = useState(false);
  const flipButtonRef = useRef<HTMLButtonElement | null>(null);
  const startButtonRef = useRef<HTMLButtonElement | null>(null);

  const currentId = session ? currentFlashcardId(session) : null;
  const current = sessionCards?.find(card => card.questionId === currentId) ?? null;
  const progress = session ? flashcardProgress(session) : null;
  const finished = Boolean(session && (progress?.finished || endedEarly));

  // بعد كل حكم الكارت اللي بعده بييجي والزرار اللي كان مركز عليه
  // بيختفي، فبننقل التركيز لزرار القلب عشان الكيبورد ما يضيعش
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (session && !finished) flipButtonRef.current?.focus();
    if (finished) startButtonRef.current?.focus();
    // التركيز بيتحرك مع تغيّر الكارت أو انتهاء الجولة بس
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, finished]);

  const start = () => {
    setSessionCards(deck.cards);
    setSession(createFlashcardSession(deck.cards));
    setFlipped(false);
    setEndedEarly(false);
  };

  const verdict = (value: FlashcardVerdict) => {
    if (!session || !current || !flipped) return;
    onVerdict?.(current.questionId, value);
    setSession(answerFlashcard(session, current.questionId, value));
    setFlipped(false);
  };

  const cardMeta = (card: Flashcard) => (
    <p className="text-[11px] text-slate-500 leading-relaxed">
      <span {...dirProps(card.lessonTitle)}>{card.lessonTitle || (isArabic ? 'درس من دفترك' : 'A lesson from your notebook')}</span>
      {card.subject && <span> · {subjectLabel(card.subject, isArabic)}</span>}
      {' · '}
      {card.due
        ? isArabic
          ? 'مستحقة النهاردة'
          : 'Due today'
        : isArabic
          ? `معادها ${dateLabel(card.dueOn, true)}`
          : `Due ${dateLabel(card.dueOn, false)}`}
      {card.fromWeakLesson && (
        <span> · {isArabic ? 'من درس محتاج شغل' : 'From a lesson that needs work'}</span>
      )}
    </p>
  );

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="flashcards-title"
    >
      <div>
        <h2 id="flashcards-title" className="text-sm font-black text-slate-900 flex items-center gap-1.5">
          <Layers aria-hidden="true" className="w-4 h-4 text-brand-blue" />
          {isArabic ? 'بطاقات مراجعة' : 'Review flashcards'}
        </h2>
        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
          {isArabic
            ? 'بطاقات من أسئلة دفتر أخطائك، المستحقة الأول. فكّر في الإجابة، اقلب الكارت، وقول عارفها ولا لسه بتعلّمها. اللي لسه بتعلّمه بيرجع لك في الجولة ومعاده بيقرّب. «عارفها» بعد ما شفت الإجابة مراجعة، والسؤال بيفضل في دفترك لحد ما تجاوبه صح من غير ما تبص عليها.'
            : 'Cards from your mistake notebook, due ones first. Think of the answer, flip the card, and say whether you know it or are still learning it. Cards you are still learning come back in the round and their date moves closer. Saying you know it after seeing the answer is a review; the question stays in your notebook until you answer it right without looking.'}
        </p>
      </div>

      {deck.countsBySubject && deck.countsBySubject.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={isArabic ? 'بطاقات كل مادة' : 'Cards by subject'}>
          {deck.countsBySubject.map(row => (
            <li
              key={row.subject}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700"
            >
              {row.subject === 'unknown'
                ? isArabic
                  ? 'من غير مادة'
                  : 'No subject'
                : subjectLabel(row.subject, isArabic)}
              {' · '}
              {row.active}
              {row.due > 0 && (isArabic ? ` · ${row.due} مستحق` : ` · ${row.due} due`)}
            </li>
          ))}
        </ul>
      )}

      {deck.cards.length === 0 ? (
        <p className="text-xs text-slate-600 leading-relaxed">
          {isArabic
            ? 'مفيش بطاقات لسه. أول ما تغلط في سؤال في اختبار درس، هييجي هنا بطاقة تراجعها، والمستحقة منها هتيجي الأول.'
            : 'No cards yet. When you miss a question in a lesson quiz, it will show up here as a card to review, due ones first.'}
        </p>
      ) : !session || finished ? (
        <div className="space-y-2">
          {finished && progress && (
            <p role="status" className="text-xs text-slate-700 leading-relaxed flex items-start gap-1.5">
              <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
              <span>
                {endedEarly && !progress.finished
                  ? isArabic
                    ? `وقفت الجولة بدري. عرفت ${progress.known}، ولسه بتتعلّم ${progress.learning}، وفضل ${progress.remaining} ما شفتهمش. اللي لسه بتتعلّمه معاده قرّب في دفترك.`
                    : `You ended the round early. You knew ${progress.known}, are still learning ${progress.learning}, and ${progress.remaining} were not shown. The ones you are still learning are due sooner in your notebook.`
                  : isArabic
                    ? `خلصت الجولة. عرفت ${progress.known}، ولسه بتتعلّم ${progress.learning}. اللي لسه بتتعلّمه هيرجع لك قريب في دفترك، وجرّبه هناك من غير ما تبص على الإجابة عشان يخرج من الدفتر.`
                    : `Round done. You knew ${progress.known} and are still learning ${progress.learning}. The ones you are still learning come back soon in your notebook; try them there without looking at the answer to clear them.`}
              </span>
            </p>
          )}
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {deck.dueCount > 0
              ? isArabic
                ? `عندك ${deck.dueCount} ${deck.dueCount === 1 ? 'بطاقة مستحقة' : 'بطاقات مستحقة'} النهاردة${deck.upcomingCount > 0 ? `، و${deck.upcomingCount} معادها جاي` : ''}.`
                : `You have ${deck.dueCount} ${deck.dueCount === 1 ? 'card' : 'cards'} due today${deck.upcomingCount > 0 ? ` and ${deck.upcomingCount} coming up` : ''}.`
              : isArabic
                ? `مفيش بطاقات مستحقة النهاردة، وعندك ${deck.upcomingCount} معادها جاي. تقدر تراجعها بدري لو حابب، و«لسه بتعلّمها» هتقرّب معادها لبكرة.`
                : `No cards are due today, and ${deck.upcomingCount} are coming up. You can review them early if you like; still learning one moves its date to tomorrow.`}
            {deck.activeCount > MAX_FLASHCARDS_PER_SESSION &&
              (isArabic
                ? ` الجولة ${MAX_FLASHCARDS_PER_SESSION} بطاقة بالكتير، والباقي يستنى جولة تانية.`
                : ` A round is at most ${MAX_FLASHCARDS_PER_SESSION} cards; the rest wait for another round.`)}
          </p>
          <button
            ref={startButtonRef}
            type="button"
            onClick={start}
            className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold"
          >
            {finished
              ? isArabic
                ? 'ابدأ جولة تانية'
                : 'Start another round'
              : isArabic
                ? 'ابدأ جولة بطاقات'
                : 'Start a flashcard round'}
          </button>
        </div>
      ) : current && progress ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold text-slate-600" role="status">
              {isArabic
                ? `خلصت ${progress.done} من ${progress.total} · فاضل ${progress.remaining}`
                : `Done ${progress.done} of ${progress.total} · ${progress.remaining} left`}
            </p>
            <div
              role="progressbar"
              aria-label={isArabic ? 'تقدم جولة البطاقات' : 'Flashcard round progress'}
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
              className="h-2 rounded-full bg-slate-100 overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-brand-blue transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: `${progress.total > 0 ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </div>
          </div>

          <div className="[perspective:1000px]">
            <div
              className="relative min-h-[220px] transition-transform duration-300 motion-reduce:transition-none [transform-style:preserve-3d]"
              style={{ transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
            >
              <div
                aria-hidden={flipped}
                className="absolute inset-0 rounded-2xl border border-slate-200 bg-surface-raised p-4 space-y-2 overflow-y-auto [backface-visibility:hidden]"
              >
                {cardMeta(current)}
                <p className="text-sm font-semibold text-slate-900 leading-relaxed" {...dirProps(current.prompt)}>
                  {current.prompt}
                </p>
                {current.format === 'mcq' && current.options && (
                  <ul className="space-y-1">
                    {current.options.map(option => (
                      <li
                        key={option}
                        className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-slate-700"
                        {...dirProps(option)}
                      >
                        {option}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-[11px] text-slate-500">
                  {isArabic ? 'قول الإجابة في سرك الأول، وبعدين اقلب الكارت.' : 'Say the answer to yourself first, then flip the card.'}
                </p>
              </div>
              <div
                aria-hidden={!flipped}
                className="absolute inset-0 rounded-2xl border border-brand-blue/40 bg-blue-50 p-4 space-y-2 overflow-y-auto [backface-visibility:hidden] [transform:rotateY(180deg)]"
              >
                {cardMeta(current)}
                <p className="text-[11px] font-bold text-brand-blue-dark">
                  {isArabic ? 'الإجابة الصح' : 'Correct answer'}
                </p>
                <p className="text-sm font-black text-slate-900 leading-relaxed" {...dirProps(current.answer)}>
                  {current.answer}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed" {...dirProps(current.prompt)}>
                  {current.prompt}
                </p>
              </div>
            </div>
          </div>

          <p aria-live="polite" className="sr-only">
            {flipped
              ? isArabic
                ? `الإجابة الصح: ${current.answer}`
                : `Correct answer: ${current.answer}`
              : ''}
          </p>

          {!flipped ? (
            <button
              ref={flipButtonRef}
              type="button"
              onClick={() => setFlipped(true)}
              aria-expanded={false}
              className="w-full min-h-[44px] rounded-xl bg-brand-blue text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              {isArabic ? 'اقلب الكارت وشوف الإجابة' : 'Flip the card to see the answer'}
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => verdict('learning')}
                className="min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900"
              >
                {isArabic ? 'لسه بتعلّمها' : 'Still learning it'}
              </button>
              <button
                type="button"
                onClick={() => verdict('know')}
                className="min-h-[44px] rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                {isArabic ? 'عارفها' : 'I know it'}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setEndedEarly(true)}
            className="w-full min-h-[44px] rounded-xl border border-line px-3 text-[11px] font-bold text-slate-600"
          >
            {isArabic ? 'انهي الجولة دلوقتي' : 'End the round now'}
          </button>
        </div>
      ) : null}
    </section>
  );
};

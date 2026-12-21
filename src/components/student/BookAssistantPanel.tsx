import React, { useMemo, useState } from 'react';
import { BookOpen, ExternalLink, ListChecks, Search } from 'lucide-react';
import {
  answerBookQuestion,
  bookPageReference,
  type BookAnswerLesson
} from '../../lib/bookAssistant';
import type { LessonSearchIndex, LessonSearchResult } from '../../lib/lessonSearch';
import type { StudySession } from '../../types';
import { dirProps } from '../../lib/bidi';
import { MINISTRY_LINKS } from './MinistryLinks';

/**
 * مساعد الكتاب في شاشة الأسئلة: الطالب يسأل بصيغته («فين قانون أوم
 * في كتاب الوزارة؟») والرد درس من منهجه وبنك أسئلته وصفحة الكتاب لو
 * مسجلة، من `bookAssistant` النقي. ده بحث في بيانات الطالب، مش شرح
 * مولّد: النص بيقول كده صراحة، و«مفيش مطابقة» حالة معروضة مش مخفية.
 * فتح الدرس بيعدي على نفس بوابات الكويز عند الأب، والمدرس مش طرف.
 */

interface Props {
  isArabic: boolean;
  /** فهرس بحث الدروس؛ غيابه معناه لسه بيتبني أو المنهج والبنوك ما وصلوش */
  index: LessonSearchIndex | null;
  /** أول تفاعل بيطلب من الأب يبني الفهرس (كسول زي بحث الدروس) */
  onActivate: () => void;
  /** فتح أسئلة درس من الإجابة بنفس مسار الكويز وبواباته */
  onOpenLesson: (result: LessonSearchResult) => void;
  sessions?: StudySession[];
  today?: string;
}

const qWord = (n: number): string => (n === 1 ? 'سؤال' : n === 2 ? 'سؤالان' : 'أسئلة');

export const BookAssistantPanel: React.FC<Props> = ({
  isArabic,
  index,
  onActivate,
  onOpenLesson,
  sessions,
  today
}) => {
  const [draft, setDraft] = useState('');
  const [submitted, setSubmitted] = useState('');

  const answer = useMemo(
    () =>
      submitted && index
        ? answerBookQuestion(index, submitted, { sessions, today })
        : null,
    [submitted, index, sessions, today]
  );
  const waiting = submitted.length > 0 && !index;

  const ask = (question: string) => {
    const clean = question.trim();
    if (!clean) return;
    onActivate();
    setDraft(clean);
    setSubmitted(clean);
  };

  const canOpen = (lesson: BookAnswerLesson): boolean =>
    Boolean(lesson.bankLessonId) && (lesson.questionCount ?? 0) > 0;

  const lessonMeta = (lesson: BookAnswerLesson): string => {
    const chapter = isArabic
      ? lesson.chapterTitleAr || lesson.chapterTitleEn
      : lesson.chapterTitleEn || lesson.chapterTitleAr;
    const page = bookPageReference(lesson, isArabic);
    return [
      isArabic ? lesson.subjectNameAr : lesson.subjectNameEn,
      ...(chapter && chapter !== lesson.title ? [chapter] : []),
      page ??
        (isArabic
          ? 'صفحة الكتاب مش مسجلة عندنا للدرس ده'
          : 'The book page is not recorded for this lesson'),
      lesson.questionCount === undefined
        ? isArabic
          ? 'لسه مش في بنك الأسئلة'
          : 'Not in the question bank yet'
        : lesson.questionCount === 0
          ? isArabic
            ? 'لسه مفيش أسئلة للدرس ده'
            : 'No questions for this lesson yet'
          : isArabic
            ? `${lesson.questionCount} ${qWord(lesson.questionCount)} في بنك الأسئلة`
            : `${lesson.questionCount} questions in the question bank`
    ].join(' · ');
  };

  const studyLink = MINISTRY_LINKS.find(link => link.id === 'study');

  return (
    <section
      aria-label={isArabic ? 'مساعد الكتاب' : 'Book assistant'}
      className="rounded-2xl border border-line bg-surface-raised p-3 space-y-3"
    >
      <div className="flex items-center gap-2">
        <BookOpen aria-hidden="true" className="w-4 h-4 text-brand-blue-dark shrink-0" />
        <h3 className="text-sm font-bold text-ink">
          {isArabic ? 'مساعد الكتاب' : 'Book assistant'}
        </h3>
      </div>
      <p className="text-[11px] leading-relaxed text-slate-500">
        {isArabic
          ? 'اسأل عن موضوع، وهنقولك أنهي درس بيغطيه وصفحة كتاب الوزارة لو مسجلة عندنا. البحث في منهجك وبنك أسئلتك بس، ومفيش شرح من عندنا.'
          : 'Ask about a topic and we will point you to the lesson that covers it and its ministry book page when recorded. This searches your curriculum and question bank only; it does not write explanations.'}
      </p>

      <form
        onSubmit={event => {
          event.preventDefault();
          ask(draft);
        }}
        className="flex gap-2"
      >
        <input
          id="book-assistant-question"
          type="search"
          value={draft}
          onChange={event => setDraft(event.target.value)}
          onFocus={onActivate}
          placeholder={
            isArabic ? 'فين قانون أوم في كتاب الوزارة؟' : 'Where is Ohm’s law in the ministry book?'
          }
          aria-label={
            isArabic
              ? 'اسأل مساعد الكتاب عن درس أو صفحة في كتاب الوزارة'
              : 'Ask the book assistant about a lesson or a ministry book page'
          }
          className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="min-h-[44px] shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-brand-blue px-3 text-xs font-bold text-white disabled:opacity-50"
        >
          <Search aria-hidden="true" className="w-4 h-4" />
          {isArabic ? 'اسأل' : 'Ask'}
        </button>
      </form>

      <div aria-live="polite">
        {waiting && (
          <p role="status" className="text-xs text-slate-500 px-1">
            {isArabic ? 'بندوّر في منهجك وبنك أسئلتك…' : 'Searching your curriculum and question bank…'}
          </p>
        )}

        {answer && answer.confidence === 'none' && (
          <div className="space-y-2">
            <p className="text-xs leading-relaxed text-slate-600">
              {answer.parsed.keywords.length === 0
                ? isArabic
                  ? 'سؤالك مفيهوش موضوع ندوّر عليه. اكتب اسم الموضوع أو الدرس، زي «قانون أوم».'
                  : 'Your question has no topic to search for. Write the topic or lesson name, like “Ohm’s law”.'
                : isArabic
                  ? 'مفيش درس مطابق في منهجك وبنك أسئلتك. جرّب كلمة واحدة من اسم الدرس أو الباب، أو راجع الإملاء.'
                  : 'No matching lesson in your curriculum or question bank. Try one word from the lesson or topic name, or check the spelling.'}
            </p>
            {answer.suggestionTerms.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {answer.suggestionTerms.map(term => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => ask(term)}
                    className="min-h-[44px] rounded-full border border-line bg-surface px-3 text-[11px] font-semibold text-slate-700"
                  >
                    {isArabic ? `دوّر على «${term}»` : `Search “${term}”`}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {answer?.best && (
          <div className="space-y-2">
            <p className="text-[11px] font-bold text-brand-blue-dark">
              {answer.confidence === 'strong'
                ? isArabic
                  ? 'الدرس اللي بيغطي سؤالك'
                  : 'The lesson that covers your question'
                : isArabic
                  ? 'أقرب درس لقيناه، اتأكد إنه قصدك'
                  : 'The closest lesson we found; check it is the one you mean'}
            </p>
            <div className="rounded-xl border border-line bg-surface px-3 py-2 space-y-1">
              <p className="text-sm font-bold text-ink break-words" {...dirProps(answer.best.title)}>
                {answer.best.title}
              </p>
              <p className="text-[11px] leading-relaxed text-slate-500 break-words">
                {lessonMeta(answer.best)}
              </p>
              {answer.parsed.intent === 'explain' && (
                <p className="text-[11px] leading-relaxed text-slate-500">
                  {isArabic
                    ? 'المساعد بيوصّلك للدرس وصفحة الكتاب، والشرح نفسه في الكتاب وأسئلة الدرس.'
                    : 'The assistant points you to the lesson and book page; the explanation itself is in the book and the lesson questions.'}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {canOpen(answer.best) && (
                <button
                  type="button"
                  onClick={() => answer.best && onOpenLesson(answer.best)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-brand-blue px-3 text-xs font-bold text-white"
                >
                  <ListChecks aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? 'افتح أسئلة الدرس' : 'Open lesson questions'}
                </button>
              )}
              {studyLink && (
                <a
                  href={studyLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-slate-700"
                >
                  <ExternalLink aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? 'المكتبة الرقمية للوزارة' : 'Ministry digital library'}
                  <span className="sr-only">
                    {isArabic ? ' (بيفتح في تاب جديد)' : ' (opens in a new tab)'}
                  </span>
                </a>
              )}
            </div>
            {answer.related.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-500">
                  {isArabic ? 'دروس قريبة' : 'Related lessons'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {answer.related.map(lesson => (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => ask(lesson.title)}
                      aria-label={
                        isArabic
                          ? `اسأل عن درس ${lesson.title}`
                          : `Ask about the lesson ${lesson.title}`
                      }
                      className="min-h-[44px] rounded-full border border-line bg-surface px-3 text-[11px] font-semibold text-slate-700"
                    >
                      <span {...dirProps(lesson.title)}>{lesson.title}</span>
                      {lesson.pageFrom
                        ? isArabic
                          ? ` · ص ${lesson.pageFrom}`
                          : ` · p. ${lesson.pageFrom}`
                        : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

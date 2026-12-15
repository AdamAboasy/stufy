import React, { useMemo, useState } from 'react';
import { ListChecks, Sparkles } from 'lucide-react';
import { allBanks } from '../../data/questions';
import { lessonForPages, lessonQuestionCounts, lessonsWithAnyQuestions, type LessonRange } from '../../lib/questions';
import type { StudySession } from '../../types';
import { dirProps } from '../../lib/bidi';
import { LessonQuiz } from './LessonQuiz';

interface Props {
  isArabic: boolean;
  stageId?: string;
  hidden: Set<string>;
  /** جلسات النهاردة: بنستخدمها نطلّع الدرس من نطاق الصفحات، مش بجدول ربط ثابت */
  todaySessions?: StudySession[];
}

/**
 * صفحة «أسئلتي» للطالب: الدروس اللي عندها أسئلة، والدرس اللي جاي من جلسة
 * النهاردة بيتحدد بتقاطع الصفحات مع الكتاب.
 */
/** جمع عربي مبسّط للعدّاد: سؤال / سؤالان / أسئلة */
const qWord = (n: number): string => (n === 1 ? 'سؤال' : n === 2 ? 'سؤالان' : 'أسئلة');

export const StudentQuestions: React.FC<Props> = ({ isArabic, stageId, hidden, todaySessions = [] }) => {
  const banks = useMemo(
    () => allBanks().filter(b => !stageId || b.bookKey.split('|')[1] === stageId),
    [stageId]
  );
  const [open, setOpen] = useState<{ lesson: LessonRange; bookKey: string } | null>(null);

  const fromSessions = useMemo(() => {
    const found: Array<{ lesson: LessonRange; bookKey: string }> = [];
    for (const bank of banks) {
      for (const s of todaySessions) {
        const lesson = lessonForPages(bank, s.pageFrom, s.pageTo);
        const counts = lesson && lessonQuestionCounts(bank, lesson.lessonId, hidden);
        if (lesson && counts && counts.graded + counts.reviewed > 0) {
          if (!found.some(f => f.lesson.lessonId === lesson.lessonId)) found.push({ lesson, bookKey: bank.bookKey });
        }
      }
    }
    return found;
  }, [banks, todaySessions, hidden]);

  if (banks.length === 0) {
    return (
      <p className="text-xs text-slate-500 px-1">
        {isArabic ? 'لسه مفيش أسئلة لسنتك. بنجهّزها كتاب كتاب.' : 'No questions for your year yet.'}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
        <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{isArabic
          ? 'كل سؤال مكتوب فوقه مصدره: منقول من كتاب الوزارة كما هو، أو مولّد من نص الدرس.'
          : 'Every question says where it came from: taken from the Ministry book as it is, or generated from the lesson text.'}</span>
      </div>

      {fromSessions.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-black text-slate-800">{isArabic ? 'من جلسة النهاردة' : 'From today’s session'}</h3>
          {fromSessions.map(({ lesson, bookKey }) => (
            <button
              key={lesson.lessonId}
              onClick={() => setOpen({ lesson, bookKey })}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-brand-blue/40 bg-brand-blue/10 px-3 py-2 text-start"
            >
              <span className="text-xs font-bold text-slate-800">{lesson.title}</span>
              <span className="text-[11px] text-brand-blue-dark font-bold">{isArabic ? 'اختبر نفسك' : 'Quiz me'}</span>
            </button>
          ))}
        </div>
      )}

      {banks.map(bank => {
        const lessons = lessonsWithAnyQuestions(bank, hidden);
        if (lessons.length === 0) return null;
        return (
          <div key={bank.bookKey} className="space-y-2">
            <h3 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <ListChecks className="w-4 h-4 text-slate-500" aria-hidden="true" />
              {bank.bookKey.split('|')[2]}
            </h3>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface-raised">
              {lessons.map(lesson => {
                const counts = lessonQuestionCounts(bank, lesson.lessonId, hidden);
                return (
                  <li key={lesson.lessonId}>
                    <button
                      onClick={() => setOpen({ lesson, bookKey: bank.bookKey })}
                      className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 text-start"
                    >
                      <span className="text-xs text-slate-700" {...dirProps(lesson.title)}>{lesson.title}</span>
                      <span className="text-[11px] text-slate-500 text-end leading-tight whitespace-nowrap">
                        {counts.graded > 0 && (isArabic ? `${counts.graded} ${qWord(counts.graded)}` : `${counts.graded} q`)}
                        {counts.graded > 0 && counts.reviewed > 0 && ' · '}
                        {counts.reviewed > 0 &&
                          (isArabic
                            ? counts.graded > 0
                              ? `${counts.reviewed} للمراجعة`
                              : `${counts.reviewed === 1 ? 'سؤال' : counts.reviewed + ' أسئلة'} للمراجعة`
                            : `${counts.reviewed} to review`)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {open && (
        <LessonQuiz
          isArabic={isArabic}
          bank={allBanks().find(b => b.bookKey === open.bookKey)!}
          lessonId={open.lesson.lessonId}
          lessonTitle={open.lesson.title}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
};

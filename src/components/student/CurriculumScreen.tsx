import React, { useMemo, useState } from 'react';
import type { GeneratedPlan, LessonNote, Student, StudySession } from '../../types';
import type { StageCurriculum } from '../../data/curriculum.ts';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  GraduationCap,
  Library,
  Map as MapIcon,
  RefreshCw
} from 'lucide-react';
import { MinistryLinks } from './MinistryLinks';
import { LessonNotesCard } from './LessonNotes';
import { weaknessAudience } from '../../lib/lessonWeakness';
import {
  buildMasteryMap,
  type MasteryChapter,
  type MasteryLesson,
  type MasteryLessonStatus,
  type MasterySubject
} from '../../lib/masteryMap';

interface CurriculumScreenProps {
  curriculum: StageCurriculum | null;
  student: Student;
  plan: GeneratedPlan | null;
  isArabic: boolean;
  onRebuild: () => void;
  /** حفظ قائمة ملاحظات الطالب بعد تعديل أو مسح من قائمة «ملاحظاتي» */
  onSaveLessonNotes?: (notes: LessonNote[]) => void;
  /** فتح أسئلة جلسة الدرس بنفس تدفق «خلصت الجلسة» في صفحة الأسئلة */
  onOpenLesson?: (session: StudySession) => void;
  /** النهارده YYYY-MM-DD من اللوحة، عشان الحالات تطابق باقي الشاشات */
  today?: string;
}

const STATUS_LABEL: Record<MasteryLessonStatus, { ar: string; en: string }> = {
  done: { ar: 'خلص', en: 'Done' },
  'in-progress': { ar: 'النهارده', en: 'Today' },
  upcoming: { ar: 'جاي', en: 'Upcoming' },
  overdue: { ar: 'متأخر', en: 'Overdue' },
  'not-in-plan': { ar: 'مش في الخطة', en: 'Not in plan' }
};

/** ألوان حالة وظيفية بس: أخضر إتمام، أزرق النهارده، كهرماني تأخير، رمادي الباقي */
const STATUS_CLASS: Record<MasteryLessonStatus, string> = {
  done: 'border-emerald-300/50 bg-emerald-50 text-emerald-800',
  'in-progress': 'border-brand-blue/40 bg-brand-blue/10 text-brand-blue-dark',
  upcoming: 'border-slate-200 bg-slate-50 text-slate-600',
  overdue: 'border-amber-300/60 bg-amber-50 text-amber-900',
  'not-in-plan': 'border-dashed border-slate-300 bg-white text-slate-500'
};

const percentLabel = (percent: number, isArabic: boolean): string =>
  isArabic ? `${percent}٪` : `${percent}%`;

const dateLabel = (iso: string, isArabic: boolean): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(isArabic ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  });
};

/** شريط إتمام مقروء لقارئ الشاشة، والأرقام مكتوبة جنبه دايمًا */
const CompletionBar: React.FC<{
  percent: number;
  label: string;
  isArabic: boolean;
}> = ({ percent, label, isArabic }) => (
  <div
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={percent}
    aria-valuetext={percentLabel(percent, isArabic)}
    className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
  >
    <div
      aria-hidden="true"
      className="h-full rounded-full bg-brand-blue"
      style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
    />
  </div>
);

const countsLine = (counts: MasterySubject['counts'], isArabic: boolean): string => {
  const parts = isArabic
    ? [
        `${counts.done} خلص`,
        counts.overdue > 0 ? `${counts.overdue} متأخر` : '',
        counts.inProgress > 0 ? `${counts.inProgress} النهارده` : '',
        `${counts.upcoming} جاي`,
        counts.notInPlan > 0 ? `${counts.notInPlan} مش في الخطة` : ''
      ]
    : [
        `${counts.done} done`,
        counts.overdue > 0 ? `${counts.overdue} overdue` : '',
        counts.inProgress > 0 ? `${counts.inProgress} today` : '',
        `${counts.upcoming} upcoming`,
        counts.notInPlan > 0 ? `${counts.notInPlan} not in plan` : ''
      ];
  return parts.filter(Boolean).join(isArabic ? '، ' : ', ');
};

/** منهج السنة وخريطة إتقانه: مادة وباب ودرس بحالة كل واحد من الخطة */
export const CurriculumScreen: React.FC<CurriculumScreenProps> = ({
  curriculum,
  student,
  plan,
  isArabic,
  onRebuild,
  onSaveLessonNotes,
  onOpenLesson,
  today
}) => {
  const guardianReportingInPlan = weaknessAudience(student) === 'guardian';
  const map = useMemo(
    () =>
      buildMasteryMap({
        curriculum,
        sessions: plan?.sessions ?? [],
        quizResults: student.quizResults,
        guardianReportingInPlan,
        chosenSubjectIds: student.studyProfile?.subjectIds,
        today
      }),
    [
      curriculum,
      plan,
      student.quizResults,
      student.studyProfile?.subjectIds,
      guardianReportingInPlan,
      today
    ]
  );

  const sessionById = useMemo(() => {
    const byId = new Map<string, StudySession>();
    for (const session of plan?.sessions ?? []) {
      if (session?.id && !byId.has(session.id)) byId.set(session.id, session);
    }
    return byId;
  }, [plan]);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [expandedChapterIds, setExpandedChapterIds] = useState<Set<string> | null>(null);
  // تبديل الطالب أو السنة على نفس الجهاز بيصفّر الاختيار في نفس العرض،
  // فخريطة اللي قبله ما تفضلش مفتوحة على مواد مش بتاعته
  const signature = `${student.id}|${map.stageId}|${map.subjects.map(s => s.subjectId).join(',')}`;
  const [seenSignature, setSeenSignature] = useState(signature);
  if (signature !== seenSignature) {
    setSeenSignature(signature);
    setSelectedSubjectId(null);
    setExpandedChapterIds(null);
  }

  const defaultSubject =
    map.subjects.find(s => s.chosen && (s.counts.overdue > 0 || s.counts.inProgress > 0)) ||
    map.subjects.find(s => s.chosen) ||
    map.subjects[0] ||
    null;
  const selectedSubject =
    map.subjects.find(s => s.subjectId === selectedSubjectId) || defaultSubject;

  const defaultExpanded = useMemo(() => {
    if (!selectedSubject) return new Set<string>();
    const urgent = selectedSubject.chapters.find(
      c => c.counts.overdue > 0 || c.counts.inProgress > 0
    );
    const firstOpen = selectedSubject.chapters.find(c => c.counts.done < c.counts.total);
    const chapter = urgent || firstOpen || selectedSubject.chapters[0];
    return new Set(chapter ? [chapter.chapterId] : []);
  }, [selectedSubject]);
  const expanded = expandedChapterIds ?? defaultExpanded;

  const toggleChapter = (chapterId: string) => {
    setExpandedChapterIds(prev => {
      const next = new Set(prev ?? defaultExpanded);
      if (next.has(chapterId)) next.delete(chapterId);
      else next.add(chapterId);
      return next;
    });
  };

  const lessonRow = (lesson: MasteryLesson) => {
    const title =
      lesson.title || (isArabic ? `درس ${lesson.lessonNo}` : `Lesson ${lesson.lessonNo}`);
    const session = lesson.sessionId ? sessionById.get(lesson.sessionId) : undefined;
    const canOpen = Boolean(session && onOpenLesson);
    const content = (
      <>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-xs font-bold text-slate-800">{title}</span>
          {lesson.sessionDate && (
            <span className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
              <Clock3 aria-hidden="true" className="h-3 w-3 shrink-0" />
              {dateLabel(lesson.sessionDate, isArabic)}
            </span>
          )}
        </span>
        {lesson.quiz && (
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-black ${
              lesson.quiz.isWeak
                ? 'border-rose-300/60 bg-rose-50 text-rose-700'
                : 'border-emerald-300/50 bg-emerald-50 text-emerald-800'
            }`}
          >
            {lesson.quiz.isWeak
              ? isArabic
                ? `محتاج شغل ${percentLabel(lesson.quiz.latestPercent, isArabic)}`
                : `Needs work ${percentLabel(lesson.quiz.latestPercent, isArabic)}`
              : isArabic
                ? `آخر اختبار ${percentLabel(lesson.quiz.latestPercent, isArabic)}`
                : `Latest quiz ${percentLabel(lesson.quiz.latestPercent, isArabic)}`}
          </span>
        )}
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS_CLASS[lesson.status]}`}
        >
          {isArabic ? STATUS_LABEL[lesson.status].ar : STATUS_LABEL[lesson.status].en}
        </span>
      </>
    );
    return (
      <li key={lesson.lessonId}>
        {canOpen && session ? (
          <button
            type="button"
            onClick={() => onOpenLesson?.(session)}
            aria-label={isArabic ? `افتح أسئلة ${title}` : `Open questions for ${title}`}
            className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-start hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
          >
            {content}
          </button>
        ) : (
          <div className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2">{content}</div>
        )}
      </li>
    );
  };

  const chapterBlock = (chapter: MasteryChapter) => {
    const isOpen = expanded.has(chapter.chapterId);
    const chapterTitle = isArabic ? chapter.titleAr : chapter.titleEn;
    return (
      <div key={chapter.chapterId} className="overflow-hidden rounded-2xl border border-slate-200">
        <button
          type="button"
          onClick={() => toggleChapter(chapter.chapterId)}
          aria-expanded={isOpen}
          className="flex min-h-[44px] w-full items-center gap-2 bg-slate-50 px-3 py-2.5 text-start hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
        >
          <span className="min-w-0 flex-1">
            <span className="block break-words text-xs font-black text-slate-900">
              {chapterTitle}
              {chapter.lessonsEstimated && (
                <span className="ms-1 text-[11px] font-bold text-amber-800">
                  {isArabic ? '· تقديري' : '· estimated'}
                </span>
              )}
            </span>
            <span className="mt-0.5 block text-[11px] text-slate-500">
              {countsLine(chapter.counts, isArabic)}
              {chapter.quiz && chapter.quiz.attemptedLessons > 0 && (
                <>
                  {isArabic ? '، ' : ', '}
                  {isArabic
                    ? `اتختبر في ${chapter.quiz.attemptedLessons} درس`
                    : `quizzed on ${chapter.quiz.attemptedLessons} lessons`}
                  {chapter.quiz.weakLessons > 0 &&
                    (isArabic
                      ? `، ${chapter.quiz.weakLessons} محتاج شغل`
                      : `, ${chapter.quiz.weakLessons} need work`)}
                </>
              )}
            </span>
          </span>
          <span className="shrink-0 text-xs font-black text-brand-blue-dark">
            {percentLabel(chapter.counts.completionPercent, isArabic)}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
        <div className="px-3 pt-2">
          <CompletionBar
            percent={chapter.counts.completionPercent}
            label={
              isArabic ? `نسبة إتمام باب ${chapterTitle}` : `Completion of ${chapterTitle}`
            }
            isArabic={isArabic}
          />
        </div>
        {isOpen &&
          (chapter.lessons.length === 0 ? (
            <p className="px-3 py-3 text-xs leading-relaxed text-slate-500">
              {isArabic
                ? 'الباب ده مالوش دروس مسجلة في بيانات المنهج لسه.'
                : 'This chapter has no lessons recorded in the curriculum data yet.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 py-1">{chapter.lessons.map(lessonRow)}</ul>
          ))}
      </div>
    );
  };

  const selectedCurriculumSubject = curriculum?.subjects.find(
    s => s.id === selectedSubject?.subjectId
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
          <Library aria-hidden="true" className="h-5 w-5 text-brand-blue-dark" />
          {isArabic ? 'منهج سنتي' : 'My curriculum'}
        </h2>
        <button
          onClick={() => onRebuild()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-[11px] font-bold text-slate-700"
        >
          <RefreshCw aria-hidden="true" className="h-4 w-4" />
          {isArabic ? 'إعادة ضبط الجدول' : 'Rebuild schedule'}
        </button>
      </div>

      {!curriculum ? (
        <div className="panel space-y-3 rounded-3xl border border-slate-200 p-8 text-center">
          <GraduationCap aria-hidden="true" className="mx-auto h-10 w-10 text-slate-600" />
          <p className="text-xs text-slate-500">
            {isArabic
              ? 'اختار سنتك الدراسية عشان نحمّل منهجك.'
              : 'Pick your academic year to load your curriculum.'}
          </p>
          <button
            onClick={() => onRebuild()}
            className="min-h-[44px] rounded-xl bg-brand-blue px-5 py-2.5 text-xs font-bold text-white"
          >
            {isArabic ? 'اختار سنتي' : 'Pick my year'}
          </button>
        </div>
      ) : (
        <>
          <div className="panel space-y-2 rounded-3xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black text-slate-900">
                {isArabic ? curriculum.labelAr : curriculum.labelEn}
              </span>
              <span className="rounded-full border border-brand-blue/30 bg-brand-blue/20 px-2 py-0.5 text-[10px] font-bold text-brand-blue-dark">
                {curriculum.subjects.length} {isArabic ? 'مواد' : 'subjects'}
              </span>
              <span className="rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                {curriculum.subjects.reduce((sum, sub) => sum + sub.chapters.length, 0)}{' '}
                {isArabic ? 'باب' : 'topics'}
              </span>
              {student.academicPath?.languageTrack === 'languages' && (
                <span className="rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                  {isArabic ? 'المواد العلمية بالإنجليزي' : 'Science subjects in English'}
                </span>
              )}
            </div>
            {(curriculum.sourceNoteAr || curriculum.sourceNoteEn) && (
              <p className="text-[10px] leading-relaxed text-slate-500">
                {isArabic ? curriculum.sourceNoteAr : curriculum.sourceNoteEn}
              </p>
            )}
            {student.studyProfile?.routineNotes && (
              <p className="text-[11px] leading-relaxed text-slate-500">
                {isArabic ? 'طريقة مذاكرتك: ' : 'Your routine: '}
                {student.studyProfile.routineNotes}
              </p>
            )}
          </div>

          <section
            aria-label={isArabic ? 'خريطة إتقان المنهج' : 'Curriculum mastery map'}
            className="panel space-y-3 rounded-3xl border border-slate-200 p-4"
          >
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                <MapIcon aria-hidden="true" className="h-4 w-4 text-brand-blue" />
                {isArabic ? 'خريطة إتقان المنهج' : 'Curriculum mastery map'}
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                {map.showQuizDetail
                  ? isArabic
                    ? 'حالة كل درس من خطتك، وآخر اختبار له لو اتعمل. اضغط درس في الخطة عشان تفتح أسئلته.'
                    : 'Every lesson status from your plan, with its latest quiz when taken. Tap a planned lesson to open its questions.'
                  : isArabic
                    ? 'حالة إتمام كل درس من خطتك. اضغط درس في الخطة عشان تفتح أسئلته.'
                    : 'Completion status of every lesson from your plan. Tap a planned lesson to open its questions.'}
              </p>
            </div>

            {map.subjects.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-300 px-3 py-4 text-center text-xs leading-relaxed text-slate-500">
                {isArabic
                  ? 'بيانات منهج سنتك لسه ما فيهاش مواد مسجلة، فمفيش خريطة نعرضها دلوقتي.'
                  : 'Your year curriculum has no subjects recorded yet, so there is no map to show.'}
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      {isArabic ? 'إتمام موادك المختارة' : 'Your chosen subjects'}
                    </span>
                    <span className="text-xs font-black text-brand-blue-dark">
                      {map.totals.done}/{map.totals.total} {isArabic ? 'درس' : 'lessons'} ·{' '}
                      {percentLabel(map.totals.completionPercent, isArabic)}
                    </span>
                  </div>
                  <CompletionBar
                    percent={map.totals.completionPercent}
                    label={
                      isArabic
                        ? 'نسبة إتمام موادك المختارة'
                        : 'Completion of your chosen subjects'
                    }
                    isArabic={isArabic}
                  />
                  <p className="text-[11px] text-slate-500">
                    {countsLine(map.totals, isArabic)}
                    {map.quiz && map.quiz.attemptedLessons > 0 && (
                      <>
                        {isArabic ? '، ' : ', '}
                        {isArabic
                          ? `اتختبرت في ${map.quiz.attemptedLessons} درس`
                          : `quizzed on ${map.quiz.attemptedLessons} lessons`}
                        {map.quiz.weakLessons > 0 &&
                          (isArabic
                            ? `، ${map.quiz.weakLessons} محتاج شغل`
                            : `, ${map.quiz.weakLessons} need work`)}
                      </>
                    )}
                  </p>
                  {!plan && (
                    <p className="rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                      {isArabic
                        ? 'لسه ما عملتش خطة، فكل الدروس باينة «مش في الخطة». اعمل جدولك وهتتلون الخريطة بحالة كل درس.'
                        : 'You have no plan yet, so every lesson shows as not in plan. Build your schedule and the map will fill in.'}
                    </p>
                  )}
                </div>

                <div
                  role="group"
                  aria-label={isArabic ? 'اختيار المادة' : 'Choose a subject'}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                >
                  {map.subjects.map(subject => {
                    const isSelected = subject.subjectId === selectedSubject?.subjectId;
                    const subjectName = isArabic ? subject.nameAr : subject.name;
                    return (
                      <button
                        key={subject.subjectId}
                        type="button"
                        onClick={() => {
                          setSelectedSubjectId(subject.subjectId);
                          setExpandedChapterIds(null);
                        }}
                        aria-pressed={isSelected}
                        className={`min-h-[44px] rounded-2xl border p-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
                          isSelected
                            ? 'border-brand-blue/50 bg-brand-blue/5'
                            : subject.chosen
                              ? 'border-slate-200 bg-white hover:bg-slate-50'
                              : 'border-dashed border-slate-300 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 break-words text-xs font-black text-slate-900">
                            {subjectName}
                          </span>
                          <span className="shrink-0 text-xs font-black text-brand-blue-dark">
                            {percentLabel(subject.counts.completionPercent, isArabic)}
                          </span>
                        </span>
                        <span className="mt-2 block">
                          <CompletionBar
                            percent={subject.counts.completionPercent}
                            label={
                              isArabic
                                ? `نسبة إتمام ${subjectName}`
                                : `Completion of ${subjectName}`
                            }
                            isArabic={isArabic}
                          />
                        </span>
                        <span className="mt-1.5 block text-[11px] leading-relaxed text-slate-500">
                          {subject.counts.done}/{subject.counts.total}{' '}
                          {isArabic ? 'درس خلص' : 'lessons done'}
                          {!subject.chosen &&
                            (isArabic
                              ? '، مش في موادك المختارة'
                              : ', not in your chosen subjects')}
                          {subject.quiz &&
                            subject.quiz.weakLessons > 0 &&
                            (isArabic
                              ? `، ${subject.quiz.weakLessons} محتاج شغل`
                              : `, ${subject.quiz.weakLessons} need work`)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedSubject && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                        {selectedSubject.counts.total > 0 &&
                          selectedSubject.counts.done === selectedSubject.counts.total && (
                            <CheckCircle2
                              aria-hidden="true"
                              className="h-4 w-4 text-emerald-700"
                            />
                          )}
                        {isArabic ? selectedSubject.nameAr : selectedSubject.name}
                      </h4>
                      <span className="text-[11px] text-slate-500">
                        {countsLine(selectedSubject.counts, isArabic)}
                      </span>
                    </div>
                    {selectedCurriculumSubject?.bookSource ? (
                      <a
                        href={selectedCurriculumSubject.bookSource}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-emerald-300/40 bg-emerald-50/50 px-3 py-1.5 text-[10px] font-bold text-emerald-800"
                      >
                        <FileText aria-hidden="true" className="h-3 w-3" />
                        {isArabic
                          ? 'الأبواب من فهرس كتاب الوزارة'
                          : 'Topics from the ministry book index'}
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/50 bg-amber-50/50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                        <AlertTriangle aria-hidden="true" className="h-3 w-3" />
                        {isArabic
                          ? 'تقديري: مفيش فهرس كتاب من الوزارة للمادة دي'
                          : 'Estimated: no ministry book index for this subject'}
                      </span>
                    )}
                    {selectedSubject.chapters.length === 0 ? (
                      <p className="rounded-2xl border border-dashed border-slate-300 px-3 py-4 text-center text-xs leading-relaxed text-slate-500">
                        {isArabic
                          ? 'المادة دي لسه ما لهاش أبواب مسجلة في بيانات المنهج.'
                          : 'This subject has no chapters recorded in the curriculum data yet.'}
                      </p>
                    ) : (
                      selectedSubject.chapters.map(chapterBlock)
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}

      {/* ملاحظات الطالب على دروسه: بتظهر حتى لو المنهج لسه
          ما اتحمّلش، لأنها كتابته هو ومش مربوطة بتحميل المنهج */}
      <LessonNotesCard
        notes={student.lessonNotes}
        isArabic={isArabic}
        onSaveNotes={onSaveLessonNotes}
      />

      <MinistryLinks isArabic={isArabic} />
    </div>
  );
};

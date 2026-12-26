import React, { useEffect, useMemo, useState } from 'react';
import { GraduationCap, LogOut, Search } from 'lucide-react';
import { Button } from '../ui/button';
import { loadBank, loadManifest } from '../../data/questions';
import { applyReviews } from '../../lib/reviewMerge';
import { analyzeBankQuestions, orderQueueByQuality, type LessonQuality } from '../../lib/questionQuality';
import { lessonViews, type BankMeta, type LessonView, type Manifest } from '../../lib/questionIndex';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import { bookParts, subjectLabel, systemLabel, languageLabel } from '../../lib/subjects';
import { getTeacherProfile, type TeacherProfile } from '../../lib/teachersService';
import { fetchBookReviews } from '../../lib/questionReviews';
import type { QuestionReview } from '../../lib/reviewMerge';
import {
  buildLessonQueue,
  filterLessonQueue,
  inBookOrder,
  summarizeQueue,
  type LessonQueueFilter,
  type LessonQueueItem
} from '../../lib/teacherReviewQueue';
import { TeacherLessonReview } from './TeacherLessonReview';

interface TeacherWorkspaceProps {
  isArabic: boolean;
  uid: string;
  onLogout: () => void;
  /** اسم صاحب الحساب لما يفتح الشاشة كإدارة (مفيش ملف مدرس) */
  displayName?: string;
  /**
   * وضع الإدارة: نفس الشاشة بالحرف، بس من غير ملف مدرس وكل المواد متاحة.
   * المسار واحد عن قصد: نفس questionReviews ونفس questionChanges، فاللي
   * بيعمله السوبر أدمن بيتسجل ويتنشر ويتعمله رجوع زي المدرس بالظبط.
   */
  adminMode?: boolean;
}

/**
 * شاشة المدرس: كتبه هو بس (حسب المواد اللي اختارها)، مفلترة بالمرحلة والنظام
 * والبحث، وبعدها دروس الكتاب، وبعدها الدرس نفسه للمراجعة.
 *
 * المدرس بيشوف كل المراحل في مادته: الفلتر مش محدود بمرحلة واحدة.
 */
export const TeacherWorkspace: React.FC<TeacherWorkspaceProps> = ({
  isArabic,
  uid,
  onLogout,
  displayName,
  adminMode = false
}) => {
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [stage, setStage] = useState('all');
  const [system, setSystem] = useState('all');
  const [language, setLanguage] = useState('all');
  const [search, setSearch] = useState('');
  const [openBank, setOpenBank] = useState<BankMeta | null>(null);
  const [openLesson, setOpenLesson] = useState<LessonView | null>(null);
  const [bankReviews, setBankReviews] = useState<QuestionReview[]>([]);
  const [reviewsState, setReviewsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reviewsAttempt, setReviewsAttempt] = useState(0);
  const [lessonSearch, setLessonSearch] = useState('');
  const [lessonFilter, setLessonFilter] = useState<LessonQueueFilter | 'quality'>('all');
  const [qualityByLesson, setQualityByLesson] = useState<Map<string, LessonQuality> | null>(null);
  const [qualityState, setQualityState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [lessonSort, setLessonSort] = useState<'priority' | 'book'>('priority');

  useEffect(() => {
    if (adminMode) {
      setProfile(null);
      setProfileLoaded(true);
      return;
    }
    let live = true;
    getTeacherProfile(uid).then(found => {
      if (live) {
        setProfile(found);
        setProfileLoaded(true);
      }
    });
    return () => {
      live = false;
    };
  }, [uid, adminMode]);

  useEffect(() => {
    let live = true;
    setLoadError(false);
    loadManifest()
      .then(loaded => {
        if (live) setManifest(loaded);
      })
      .catch(() => {
        if (live) setLoadError(true);
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!openBank) {
      setBankReviews([]);
      return;
    }
    let live = true;
    setReviewsState('loading');
    fetchBookReviews(openBank.bookKey)
      .then(found => {
        if (live) {
          setBankReviews(found);
          setReviewsState('ready');
        }
      })
      .catch(() => {
        // الخطأ ما يتعرضش كأنه صفر مراجعات: العدّاد الغلط أخطر من غيابه
        if (live) setReviewsState('error');
      });
    return () => {
      live = false;
    };
  }, [openBank, reviewsAttempt]);

  // «/» بيودّي المؤشر لبحث الشاشة الحالية، طول ما المدرس مش بيكتب أصلًا
  useEffect(() => {
    if (openLesson) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const field = document.getElementById(openBank ? 'teacher-lesson-search' : 'teacher-search');
      if (field) {
        event.preventDefault();
        field.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openBank, openLesson]);

  const mySubjects = adminMode ? [] : profile?.subjects ?? [];
  // المدرس القديم اللي ملهوش مراحل متسجلة بيفضل شايف كل المراحل
  const myStages = adminMode ? [] : profile?.stages ?? [];

  const banks = useMemo(() => {
    if (!manifest) return [] as BankMeta[];
    const term = search.trim();
    return manifest.banks.filter(bank => {
      const parts = bookParts(bank.bookKey);
      if (!adminMode && !mySubjects.includes(parts.subject)) return false;
      if (!adminMode && myStages.length > 0 && !myStages.includes(parts.stage)) return false;
      if (stage !== 'all' && parts.stage !== stage) return false;
      if (system !== 'all' && parts.system !== system) return false;
      if (language !== 'all' && parts.language !== language) return false;
      if (!term) return true;
      const haystack = `${subjectLabel(parts.subject, isArabic)} ${parts.subject} ${languageLabel(parts.language, isArabic)} ${parts.language} ${bank.bookKey}`.toLowerCase();
      return haystack.includes(term.toLowerCase());
    }).sort((a, b) => {
      const partsA = bookParts(a.bookKey);
      const partsB = bookParts(b.bookKey);
      const stageA = ACADEMIC_STAGES.findIndex(item => item.id === partsA.stage);
      const stageB = ACADEMIC_STAGES.findIndex(item => item.id === partsB.stage);
      if (stageA !== stageB) return stageA - stageB;
      return subjectLabel(partsA.subject, isArabic).localeCompare(subjectLabel(partsB.subject, isArabic), 'ar');
    });
  }, [manifest, mySubjects, myStages, adminMode, stage, system, language, search, isArabic]);

  // إشارات جودة الكتاب: بنك الكتاب المفتوح بس (نفس البنك اللي شاشة الدرس
  // هتحتاجه وبيتكاش)، بعد تعديلات المدرسين. الإشارات عن الأسئلة نفسها
  // بس، وفشل تحميلها ما بيوقفش طابور المراجعة، بيخفي الشارات بس.
  useEffect(() => {
    if (!openBank) {
      setQualityByLesson(null);
      return;
    }
    let live = true;
    setQualityState('loading');
    loadBank(openBank.bookKey)
      .then(bank => {
        if (!live) return;
        setQualityByLesson(analyzeBankQuestions(applyReviews(bank, bankReviews).questions));
        setQualityState('ready');
      })
      .catch(() => {
        if (live) setQualityState('error');
      });
    return () => {
      live = false;
    };
  }, [openBank, bankReviews]);

  const lessonQueue = useMemo(
    () => (openBank ? buildLessonQueue(lessonViews(openBank), bankReviews) : []),
    [openBank, bankReviews]
  );
  const queueSummary = useMemo(() => summarizeQueue(lessonQueue), [lessonQueue]);
  const qualitySummary = useMemo(() => {
    if (!qualityByLesson) return { lessons: 0, questions: 0, serious: 0 };
    let lessons = 0;
    let questions = 0;
    let serious = 0;
    for (const quality of qualityByLesson.values()) {
      if (quality.needsFix > 0) lessons += 1;
      questions += quality.needsFix;
      serious += quality.serious;
    }
    return { lessons, questions, serious };
  }, [qualityByLesson]);
  const visibleLessons = useMemo(() => {
    const filtered =
      lessonFilter === 'quality'
        ? filterLessonQueue(lessonQueue, 'all', lessonSearch).filter(
            item => (qualityByLesson?.get(item.lesson.lessonId)?.needsFix ?? 0) > 0
          )
        : filterLessonQueue(lessonQueue, lessonFilter, lessonSearch);
    if (lessonSort === 'book') return inBookOrder(filtered);
    return qualityByLesson ? orderQueueByQuality(filtered, qualityByLesson) : filtered;
  }, [lessonQueue, lessonFilter, lessonSearch, lessonSort, qualityByLesson]);

  const lessonStateLabel = (item: LessonQueueItem): string => {
    if (item.state === 'attention') return isArabic ? 'محتاج رجوع' : 'Needs another look';
    if (item.state === 'untouched') return isArabic ? 'لسه ما اتفتحش' : 'Not started';
    if (item.state === 'in-progress') return isArabic ? 'بدأ ولسه باقي' : 'In progress';
    if (item.state === 'done') return isArabic ? 'خلص' : 'Done';
    return isArabic ? 'مفيهوش أسئلة' : 'No questions';
  };

  const header = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <GraduationCap aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
          <h1 className="text-base font-black text-ink">
            {adminMode
              ? isArabic ? 'تعديل الأسئلة (إدارة)' : 'Question editing (admin)'
              : isArabic ? 'مراجعة الأسئلة' : 'Question review'}
          </h1>
        </div>
        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
          {adminMode ? displayName || (isArabic ? 'الإدارة' : 'Admin') : profile?.name || profile?.email || ''}
          {mySubjects.length > 0 && (
            <span>
              {' · '}
              {mySubjects.map(subject => subjectLabel(subject, isArabic)).join(' · ')}
            </span>
          )}
          {myStages.length > 0 && (
            <span>
              {' · '}
              {myStages
                .map(stageId => ACADEMIC_STAGES.find(item => item.id === stageId))
                .filter(Boolean)
                .map(item => (isArabic ? item?.labelAr : item?.labelEn))
                .join(' · ')}
            </span>
          )}
        </p>
        {adminMode && (
          <p className="text-[11px] text-slate-500 mt-0.5">
            {isArabic
              ? 'نفس مسار المدرس: كل تعديل بيتسجل في «اللي اتغير» باسمك، وينزل على الطلبة على طول.'
              : 'Same path as teachers: every edit is logged under your name and goes live immediately.'}
          </p>
        )}
      </div>
      {!adminMode && (
        <Button variant="ghost" size="sm" onClick={onLogout}>
          <LogOut aria-hidden="true" className="w-4 h-4" />
          {isArabic ? 'خروج' : 'Sign out'}
        </Button>
      )}
    </div>
  );

  if (!profileLoaded) {
    return (
      <div className="min-h-screen bg-surface p-4 space-y-3" aria-busy="true">
        <div className="h-12 rounded-2xl border border-line bg-surface-raised" />
        <div className="h-24 rounded-2xl border border-line bg-surface-raised" />
      </div>
    );
  }

  if (!adminMode && !profile) {
    return (
      <div className="min-h-screen bg-surface p-4">
        <div className="max-w-2xl mx-auto rounded-2xl border border-line bg-surface-raised p-4 space-y-2">
          <h1 className="text-sm font-black text-ink">{isArabic ? 'مفيش ملف مدرس' : 'No teacher profile'}</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isArabic
              ? 'الحساب ده مش مربوط بدعوة مدرس. افتح لينك الدعوة اللي وصلك، أو كلّم الإدارة.'
              : 'This account is not linked to a teacher invite. Open the invite link you received, or contact the admin.'}
          </p>
          <Button variant="secondary" size="sm" onClick={onLogout}>
            {isArabic ? 'خروج' : 'Sign out'}
          </Button>
        </div>
      </div>
    );
  }

  if (!adminMode && profile && profile.status !== 'active') {
    // المدرس المسجّل من لينك الدعوة بيقف هنا لحد ما الإدارة تقبله
    const waiting = profile.status === 'pending';
    const rejected = profile.status === 'rejected';
    return (
      <div className="min-h-screen bg-surface p-4">
        <div
          className={`max-w-2xl mx-auto rounded-2xl border p-4 space-y-2 ${
            rejected ? 'border-rose-200 bg-rose-50' : 'border-amber-200 bg-amber-50'
          }`}
        >
          <h1 className="text-sm font-black text-ink">
            {waiting
              ? isArabic ? 'طلبك مستني موافقة الإدارة' : 'Your request is waiting for approval'
              : rejected
                ? isArabic ? 'طلبك اترفض' : 'Your request was rejected'
                : isArabic ? 'الحساب موقوف' : 'Account stopped'}
          </h1>
          <p className="text-xs text-slate-700 leading-relaxed">
            {waiting
              ? isArabic
                ? 'حسابك اتسجل وبياناتك وصلت للإدارة. أول ما يتم قبولك، الشاشة دي هتفتح لوحدها.'
                : 'Your account is created and your details reached the admin. Once you are accepted, this screen opens by itself.'
              : rejected
                ? isArabic
                  ? 'الإدارة رفضت طلبك، فمش هتقدر تعدّل أسئلة. كلّم الإدارة لو في حاجة اتغيّرت.'
                  : 'The admin rejected your request, so editing is off. Contact the admin if something changes.'
                : isArabic
                  ? 'الإدارة وقفت حسابك، فمش هتقدر تعدّل أسئلة لحد ما ترجع.'
                  : 'The admin stopped this account, so editing is off until it is restored.'}
          </p>
          <Button variant="secondary" size="sm" onClick={onLogout}>
            {isArabic ? 'خروج' : 'Sign out'}
          </Button>
        </div>
      </div>
    );
  }

  if (openLesson && openBank) {
    return (
      <div className="min-h-screen bg-surface p-3 sm:p-5">
        <div className="max-w-3xl mx-auto space-y-3">
          {header}
          <TeacherLessonReview
            isArabic={isArabic}
            teacherUid={uid}
            teacherName={
              adminMode
                ? displayName || (isArabic ? 'الإدارة' : 'Admin')
                : profile?.name || profile?.email || ''
            }
            actorRole={adminMode ? 'SUPER_ADMIN' : 'TEACHER'}
            bookKey={openBank.bookKey}
            lesson={openLesson}
            onBack={() => setOpenLesson(null)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface p-3 sm:p-5" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="max-w-3xl mx-auto space-y-3">
        {header}

        {openBank ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setOpenBank(null)}>
                {isArabic ? 'رجوع للكتب' : 'Back to books'}
              </Button>
              <p className="text-[11px] font-bold text-slate-600 truncate">
                {subjectLabel(bookParts(openBank.bookKey).subject, isArabic)}
                {' · '}
                {systemLabel(bookParts(openBank.bookKey).system, isArabic)}
                {languageLabel(bookParts(openBank.bookKey).language, isArabic) && (
                  <>
                    {' · '}
                    {languageLabel(bookParts(openBank.bookKey).language, isArabic)}
                  </>
                )}
              </p>
            </div>

            {reviewsState === 'error' ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 space-y-2">
                <p className="text-xs font-bold text-rose-700">
                  {isArabic
                    ? 'حالة المراجعة ماجاتش، فمش هنعرض عدّادات ممكن تكون غلط.'
                    : 'Review status did not load, so counts are hidden rather than wrong.'}
                </p>
                <Button variant="secondary" size="sm" onClick={() => setReviewsAttempt(prev => prev + 1)}>
                  {isArabic ? 'حاول تاني' : 'Try again'}
                </Button>
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-line bg-surface-raised p-3 space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs font-bold text-ink">
                      {reviewsState === 'loading'
                        ? isArabic ? 'بنجهّز حالة المراجعة…' : 'Loading review status…'
                        : isArabic
                          ? `اتأكد ${queueSummary.confirmed} من ${queueSummary.total} سؤال · باقي ${queueSummary.remaining}`
                          : `${queueSummary.confirmed} of ${queueSummary.total} confirmed · ${queueSummary.remaining} left`}
                    </p>
                    {reviewsState === 'ready' && (
                      <p className="text-[11px] text-slate-500">
                        {isArabic
                          ? `دروس خلصت ${queueSummary.lessonsDone} من ${queueSummary.lessonsTotal}`
                          : `${queueSummary.lessonsDone} of ${queueSummary.lessonsTotal} lessons done`}
                        {queueSummary.lessonsAttention > 0 &&
                          (isArabic
                            ? ` · ${queueSummary.lessonsAttention} درس محتاج رجوع`
                            : ` · ${queueSummary.lessonsAttention} need another look`)}
                        {queueSummary.customAdded > 0 &&
                          (isArabic
                            ? ` · ${queueSummary.customAdded} سؤال مضاف من المدرسين`
                            : ` · ${queueSummary.customAdded} teacher-added`)}
                        {qualityState === 'ready' && qualitySummary.questions > 0 &&
                          (isArabic
                            ? ` · ${qualitySummary.questions} سؤال محتاج إصلاح جودة في ${qualitySummary.lessons} درس`
                            : ` · ${qualitySummary.questions} questions need a quality fix in ${qualitySummary.lessons} lessons`)}
                        {qualityState === 'error' &&
                          (isArabic
                            ? ' · إشارات الجودة ماجاتش، الطابور شغال من غيرها'
                            : ' · Quality signals did not load, the queue works without them')}
                      </p>
                    )}
                  </div>
                  <div
                    className="h-2 rounded-full bg-slate-100 overflow-hidden"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={reviewsState === 'ready' ? queueSummary.percent : 0}
                    aria-label={isArabic ? 'نسبة اللي اتأكد في الكتاب' : 'Confirmed share of this book'}
                  >
                    <div
                      className="h-full rounded-full bg-brand-blue"
                      style={{ width: `${reviewsState === 'ready' ? queueSummary.percent : 0}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search aria-hidden="true" className="w-4 h-4 text-slate-400 absolute top-3.5 start-3" />
                    <input
                      id="teacher-lesson-search"
                      value={lessonSearch}
                      onChange={event => setLessonSearch(event.target.value)}
                      placeholder={isArabic ? 'دوّر على درس ( / )' : 'Find a lesson ( / )'}
                      aria-label={isArabic ? 'بحث في دروس الكتاب' : 'Search lessons in this book'}
                      className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised ps-9 pe-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                    />
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                    {isArabic ? 'الترتيب' : 'Order'}
                    <select
                      value={lessonSort}
                      onChange={event => setLessonSort(event.target.value as 'priority' | 'book')}
                      className="min-h-[44px] rounded-xl border border-line bg-surface-raised px-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                    >
                      <option value="priority">{isArabic ? 'الأولوية' : 'Priority'}</option>
                      <option value="book">{isArabic ? 'ترتيب الكتاب' : 'Book order'}</option>
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap gap-2" role="group" aria-label={isArabic ? 'فلترة الدروس' : 'Filter lessons'}>
                  {(
                    [
                      ['all', isArabic ? 'الكل' : 'All'],
                      ['remaining', isArabic ? 'لسه باقي' : 'Still left'],
                      ['attention', isArabic ? 'محتاج رجوع' : 'Needs another look'],
                      ['done', isArabic ? 'خلص' : 'Done'],
                      [
                        'quality',
                        qualityState === 'ready'
                          ? isArabic
                            ? `محتاج إصلاح جودة ${qualitySummary.lessons}`
                            : `Quality fix ${qualitySummary.lessons}`
                          : isArabic
                            ? 'محتاج إصلاح جودة'
                            : 'Quality fix'
                      ]
                    ] as [(LessonQueueFilter | 'quality'), string][]
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={lessonFilter === value}
                      onClick={() => setLessonFilter(value)}
                      className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 ${
                        lessonFilter === value
                          ? 'border-brand-blue bg-brand-blue/10 text-brand-blue-dark'
                          : 'border-line bg-surface-raised text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {lessonQueue.length === 0 && (
                  <p className="rounded-2xl border border-line bg-surface-raised p-3 text-xs text-slate-500">
                    {isArabic ? 'الكتاب ده مفيهوش دروس في الفهرس.' : 'This book has no lessons in the index.'}
                  </p>
                )}

                {lessonQueue.length > 0 && visibleLessons.length === 0 && (
                  <div className="rounded-2xl border border-line bg-surface-raised p-3 space-y-2">
                    <p className="text-xs text-slate-600">
                      {lessonFilter === 'quality' && qualityState === 'ready' && !lessonSearch
                        ? isArabic
                          ? 'مفيش دروس عليها ملاحظات جودة في الكتاب ده.'
                          : 'No lessons have quality notes in this book.'
                        : lessonFilter === 'quality' && qualityState !== 'ready'
                          ? isArabic
                            ? 'إشارات الجودة لسه ما جاتش، فمش هنعرض دروس على أساسها.'
                            : 'Quality signals are not in yet, so no lessons are shown on that basis.'
                          : isArabic
                            ? 'مفيش دروس مطابقة للبحث والفلتر دول.'
                            : 'No lessons match this search and filter.'}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setLessonSearch('');
                        setLessonFilter('all');
                      }}
                    >
                      {isArabic ? 'امسح البحث والفلتر' : 'Clear search and filter'}
                    </Button>
                  </div>
                )}

                <ul className="space-y-2">
                  {visibleLessons.map(item => (
                    <li key={item.lesson.lessonId}>
                      <button
                        type="button"
                        onClick={() => setOpenLesson(item.lesson)}
                        className="w-full min-h-[44px] rounded-2xl border border-line bg-surface-raised p-3 text-start transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 cursor-pointer"
                      >
                        <span className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-sm font-bold text-ink">{item.lesson.title}</span>
                          <span
                            className={`text-[10px] font-bold ${
                              item.state === 'attention'
                                ? 'text-amber-700'
                                : item.state === 'done'
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {reviewsState === 'ready' ? lessonStateLabel(item) : ''}
                          </span>
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-0.5">
                          {reviewsState !== 'ready'
                            ? isArabic
                              ? `${item.total} سؤال`
                              : `${item.total} questions`
                            : isArabic
                              ? `${item.total} سؤال · اتأكد ${item.confirmed} · باقي ${item.remaining}`
                              : `${item.total} questions · ${item.confirmed} confirmed · ${item.remaining} left`}
                          {reviewsState === 'ready' && item.flagged > 0 &&
                            (isArabic ? ` · ${item.flagged} فيه مشكلة` : ` · ${item.flagged} flagged`)}
                          {reviewsState === 'ready' && item.deleteRequested > 0 &&
                            (isArabic ? ` · ${item.deleteRequested} طلب حذف` : ` · ${item.deleteRequested} delete requests`)}
                          {reviewsState === 'ready' && item.customAdded > 0 &&
                            (isArabic ? ` · +${item.customAdded} مضاف` : ` · +${item.customAdded} added`)}
                          {qualityState === 'ready' &&
                            (qualityByLesson?.get(item.lesson.lessonId)?.needsFix ?? 0) > 0 && (
                              <span
                                className={
                                  (qualityByLesson?.get(item.lesson.lessonId)?.serious ?? 0) > 0
                                    ? 'font-bold text-rose-700'
                                    : 'font-bold text-amber-700'
                                }
                              >
                                {isArabic
                                  ? ` · جودة: ${qualityByLesson?.get(item.lesson.lessonId)?.needsFix} محتاج إصلاح`
                                  : ` · Quality: ${qualityByLesson?.get(item.lesson.lessonId)?.needsFix} to fix`}
                              </span>
                            )}
                        </span>
                        {item.total > 0 && (
                          <span className="mt-2 block h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                            <span
                              className={`block h-full rounded-full ${item.state === 'done' ? 'bg-emerald-600' : 'bg-brand-blue'}`}
                              style={{ width: `${reviewsState === 'ready' ? item.percent : 0}%` }}
                            />
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
              <div>
                <label htmlFor="teacher-stage" className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isArabic ? 'المرحلة' : 'Stage'}
                </label>
                <select
                  id="teacher-stage"
                  value={stage}
                  onChange={event => setStage(event.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                >
                  <option value="all">{isArabic ? 'كل المراحل' : 'All stages'}</option>
                  {(myStages.length > 0
                    ? ACADEMIC_STAGES.filter(item => myStages.includes(item.id))
                    : ACADEMIC_STAGES
                  ).map(item => (
                    <option key={item.id} value={item.id}>
                      {isArabic ? item.labelAr : item.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="teacher-system" className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isArabic ? 'النظام' : 'System'}
                </label>
                <select
                  id="teacher-system"
                  value={system}
                  onChange={event => setSystem(event.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                >
                  <option value="all">{isArabic ? 'كل الأنظمة' : 'All systems'}</option>
                  <option value="g">{systemLabel('g', isArabic)}</option>
                  <option value="b">{systemLabel('b', isArabic)}</option>
                  <option value="a">{systemLabel('a', isArabic)}</option>
                </select>
              </div>
              <div>
                <label htmlFor="teacher-language" className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isArabic ? 'اللغة' : 'Language'}
                </label>
                <select
                  id="teacher-language"
                  value={language}
                  onChange={event => setLanguage(event.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                >
                  <option value="all">{isArabic ? 'كل اللغات' : 'All languages'}</option>
                  <option value="ar">{languageLabel('ar', isArabic)}</option>
                  <option value="en">{languageLabel('en', isArabic)}</option>
                  <option value="fr">{languageLabel('fr', isArabic)}</option>
                </select>
              </div>
              <div>
                <label htmlFor="teacher-search" className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isArabic ? 'بحث' : 'Search'}
                </label>
                <div className="relative">
                  <Search aria-hidden="true" className="w-4 h-4 text-slate-400 absolute top-3.5 start-3" />
                  <input
                    id="teacher-search"
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    placeholder={isArabic ? 'اسم المادة' : 'Subject name'}
                    className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised ps-9 pe-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                  />
                </div>
              </div>
            </div>

            {loadError && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 space-y-2">
                <p className="text-xs font-bold text-rose-700">
                  {isArabic ? 'فهرس الكتب ماجاش. يمكن الشبكة قطعت.' : 'The book index did not load. The network may have dropped.'}
                </p>
                <Button variant="secondary" size="sm" onClick={() => setAttempt(prev => prev + 1)}>
                  {isArabic ? 'حاول تاني' : 'Try again'}
                </Button>
              </div>
            )}

            {!manifest && !loadError && (
              <div className="space-y-2" aria-busy="true">
                <div className="h-14 rounded-2xl border border-line bg-surface-raised" />
                <div className="h-14 rounded-2xl border border-line bg-surface-raised" />
              </div>
            )}

            {manifest && banks.length === 0 && (
              <p className="rounded-2xl border border-line bg-surface-raised p-3 text-xs text-slate-500">
                {isArabic
                  ? 'مفيش كتب مطابقة للفلتر ده. جرّب مرحلة تانية أو امسح البحث.'
                  : 'No books match this filter. Try another stage or clear the search.'}
              </p>
            )}

            {manifest && banks.length > 0 && (
              <ul className="space-y-2">
                {banks.map(bank => {
                  const parts = bookParts(bank.bookKey);
                  const stageLabel = ACADEMIC_STAGES.find(item => item.id === parts.stage);
                  return (
                    <li key={bank.bookKey}>
                      <button
                        type="button"
                        onClick={() => {
                          setLessonSearch('');
                          setLessonFilter('all');
                          setOpenBank(bank);
                        }}
                        className="w-full min-h-[44px] rounded-2xl border border-line bg-surface-raised p-3 text-start transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 cursor-pointer"
                      >
                        <span className="block text-sm font-bold text-ink">
                          {subjectLabel(parts.subject, isArabic)}
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-0.5">
                          {stageLabel ? (isArabic ? stageLabel.labelAr : stageLabel.labelEn) : parts.stage}
                          {' · '}
                          {systemLabel(parts.system, isArabic)}
                          {languageLabel(parts.language, isArabic) && (
                            <>
                              {' · '}
                              {languageLabel(parts.language, isArabic)}
                            </>
                          )}
                          {' · '}
                          {isArabic ? `${bank.questions} سؤال` : `${bank.questions} questions`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

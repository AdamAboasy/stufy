import React, { useEffect, useMemo, useState } from 'react';
import { GraduationCap, LogOut, Search } from 'lucide-react';
import { Button } from '../ui/button';
import { loadManifest } from '../../data/questions';
import { lessonViews, type BankMeta, type LessonView, type Manifest } from '../../lib/questionIndex';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import { bookParts, subjectLabel, systemLabel } from '../../lib/subjects';
import { getTeacherProfile, type TeacherProfile } from '../../lib/teachersService';
import { fetchBookReviews } from '../../lib/questionReviews';
import type { QuestionReview } from '../../lib/reviewMerge';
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
  const [search, setSearch] = useState('');
  const [openBank, setOpenBank] = useState<BankMeta | null>(null);
  const [openLesson, setOpenLesson] = useState<LessonView | null>(null);
  const [bankReviews, setBankReviews] = useState<QuestionReview[]>([]);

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
    fetchBookReviews(openBank.bookKey)
      .then(found => {
        if (live) setBankReviews(found);
      })
      .catch(() => {
        if (live) setBankReviews([]);
      });
    return () => {
      live = false;
    };
  }, [openBank]);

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
      if (!term) return true;
      const haystack = `${subjectLabel(parts.subject, isArabic)} ${parts.subject} ${bank.bookKey}`.toLowerCase();
      return haystack.includes(term.toLowerCase());
    }).sort((a, b) => {
      const partsA = bookParts(a.bookKey);
      const partsB = bookParts(b.bookKey);
      const stageA = ACADEMIC_STAGES.findIndex(item => item.id === partsA.stage);
      const stageB = ACADEMIC_STAGES.findIndex(item => item.id === partsB.stage);
      if (stageA !== stageB) return stageA - stageB;
      return subjectLabel(partsA.subject, isArabic).localeCompare(subjectLabel(partsB.subject, isArabic), 'ar');
    });
  }, [manifest, mySubjects, myStages, adminMode, stage, system, search, isArabic]);

  const reviewedByLesson = useMemo(() => {
    const map = new Map<string, number>();
    for (const review of bankReviews) {
      map.set(review.lessonId, (map.get(review.lessonId) ?? 0) + 1);
    }
    return map;
  }, [bankReviews]);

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
    return (
      <div className="min-h-screen bg-surface p-4">
        <div className="max-w-2xl mx-auto rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2">
          <h1 className="text-sm font-black text-ink">{isArabic ? 'الحساب موقوف' : 'Account stopped'}</h1>
          <p className="text-xs text-slate-700 leading-relaxed">
            {isArabic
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
              </p>
            </div>

            <ul className="space-y-2">
              {lessonViews(openBank).map(lesson => (
                <li key={lesson.lessonId}>
                  <button
                    type="button"
                    onClick={() => setOpenLesson(lesson)}
                    className="w-full min-h-[44px] rounded-2xl border border-line bg-surface-raised p-3 text-start transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 cursor-pointer"
                  >
                    <span className="block text-sm font-bold text-ink">{lesson.title}</span>
                    <span className="block text-[11px] text-slate-500 mt-0.5">
                      {isArabic
                        ? `${lesson.total} سؤال · اتشافت ${reviewedByLesson.get(lesson.lessonId) ?? 0}`
                        : `${lesson.total} questions · ${reviewedByLesson.get(lesson.lessonId) ?? 0} reviewed`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                        onClick={() => setOpenBank(bank)}
                        className="w-full min-h-[44px] rounded-2xl border border-line bg-surface-raised p-3 text-start transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 cursor-pointer"
                      >
                        <span className="block text-sm font-bold text-ink">
                          {subjectLabel(parts.subject, isArabic)}
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-0.5">
                          {stageLabel ? (isArabic ? stageLabel.labelAr : stageLabel.labelEn) : parts.stage}
                          {' · '}
                          {systemLabel(parts.system, isArabic)}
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

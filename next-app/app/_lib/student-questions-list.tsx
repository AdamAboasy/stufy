'use client';

/**
 * «أسئلتي» للطالب: مواد ودروس اللي عندها أسئلة، مفلترة على مرحلته ونظامه.
 * الفهرس بيتحمّل مرة، وبنك الدرس بيتحمّل لما الطالب يفتحه (مش هنا).
 */
import { useQuery } from '@tanstack/react-query';
import { ListChecks } from 'lucide-react';
import { loadManifest } from '../../../src/data/questions';
import { lessonViews } from '../../../src/lib/questionIndex';
import { PLAN_LIMITS, isUnlimited } from '../../../src/lib/plans';
import type { LanguageTrack, StudyLanguage, SubscriptionPlan } from '../../../src/types';
import {
  banksForStudent,
  partsOf,
  type BacTrackKey,
  type EducationSystemKey,
  type ReligiousEducationKey
} from '../../../src/lib/studentBanks';

const SUBJECT_AR: Record<string, string> = {
  arabic: 'اللغة العربية', english: 'اللغة الإنجليزية', math: 'الرياضيات',
  'math-pure': 'رياضيات بحتة', 'math-applied': 'رياضيات تطبيقية', biology: 'الأحياء',
  chemistry: 'الكيمياء', physics: 'الفيزياء', science: 'العلوم',
  'integrated-science': 'العلوم المتكاملة', history: 'التاريخ', geography: 'الجغرافيا',
  philosophy: 'الفلسفة', psychology: 'علم النفس', 'usul-din': 'أصول الدين',
  'fiqh-hanafi': 'الفقه الحنفي', 'fiqh-shafii': 'الفقه الشافعي', 'fiqh-maliki': 'الفقه المالكي',
  'islamic-culture': 'الثقافة الإسلامية', 'tawhid-tafsir': 'التوحيد والتفسير',
  'hadith-sira': 'الحديث والسيرة', nahw: 'النحو', balagha: 'البلاغة', arud: 'العروض',
  mirath: 'الميراث', mantiq: 'المنطق', 'arabic-grammar': 'قواعد العربية',
  ict: 'الحاسب والإنترنت', programming: 'البرمجة', accounting: 'المحاسبة',
  'business-admin': 'إدارة الأعمال', economics: 'الاقتصاد', 'financial-literacy': 'الثقافة المالية',
  citizenship: 'المواطنة', 'religion-islamic': 'التربية الدينية الإسلامية',
  'religion-christian': 'التربية الدينية المسيحية',
  social: 'الدراسات الاجتماعية',
  'national-ed': 'التربية الوطنية',
  statistics: 'الإحصاء',
  hadith: 'الحديث',
  tawhid: 'التوحيد',
  'tarikh-adab': 'تاريخ الأدب',
  mutalaa: 'المطالعة',
  firaq: 'الفرق',
  'second-english': 'لغة ثانية: إنجليزي',
  'second-french': 'لغة ثانية: فرنسي',
  'second-german': 'لغة ثانية: ألماني',
  'second-italian': 'لغة ثانية: إيطالي',
  'second-spanish': 'لغة ثانية: إسباني',
  'second-chinese': 'لغة ثانية: صيني',
  'agri-skills': 'مهارات الزراعة',
  'industry-skills': 'مهارات الصناعة',
  library: 'المكتبة'
};

export function StudentQuestionsList({
  stageId,
  system,
  languageTrack,
  studyLanguage,
  secondLanguage,
  bacTrack,
  religiousEducation,
  subjectIds,
  plan = 'Free'
}: {
  stageId: string;
  system: EducationSystemKey;
  /** لغات ولا عربي — بتختار نسخة الكتاب الواحدة (عربي/إنجليزي/فرنسي) */
  languageTrack?: LanguageTrack | null;
  /** لغة دراسة طالب «لغات» (إنجليزي/فرنساوي) — بتحدد النسخة */
  studyLanguage?: StudyLanguage | null;
  secondLanguage?: string | null;
  bacTrack?: BacTrackKey | null;
  religiousEducation?: ReligiousEducationKey | null;
  /** المواد اللي الطالب اختار يذاكرها. فاضية = كل مواد المرحلة */
  subjectIds?: string[] | null;
  /** الباقة الفعلية: منها حد الأسئلة اللي بيتحسب في العدّاد اللي تحت */
  plan?: SubscriptionPlan;
}) {
  const manifestQuery = useQuery({
    queryKey: ['question-manifest'],
    queryFn: loadManifest,
    staleTime: 60 * 60 * 1000
  });

  if (manifestQuery.isError) {
    return <p className="text-xs text-rose-700 px-1">فهرس الأسئلة ما نزلش. جرّب تحديث الصفحة.</p>;
  }
  if (!manifestQuery.data) {
    return <p className="text-xs text-slate-500 px-1">بنجهّز الأسئلة…</p>;
  }

  const banks = banksForStudent(manifestQuery.data.banks, {
    stageId,
    system,
    languageTrack,
    studyLanguage,
    secondLanguage,
    bacTrack,
    religiousEducation,
    subjectIds,
    maxSubjects: PLAN_LIMITS[plan].maxSubjects
  });
  const bySubject = new Map<string, { lessons: number; questions: number }>();
  // نفس حد `PLAN_LIMITS` اللي البوابة بتقصّ بيه وقت العرض، فالعدّاد هنا ما يوعدش
  // الطالب بأسئلة مش هتوصله (مثال: مجاني = أول 10 أسئلة من كل درس).
  const perLesson = PLAN_LIMITS[plan].maxQuestionsPerLesson;
  for (const bank of banks) {
    const { subject } = partsOf(bank.bookKey);
    const lessons = lessonViews(bank);
    const questions = lessons.reduce((sum, lesson) => sum + Math.min(lesson.total, perLesson), 0);
    const current = bySubject.get(subject) ?? { lessons: 0, questions: 0 };
    bySubject.set(subject, { lessons: current.lessons + lessons.length, questions: current.questions + questions });
  }
  const totalQuestions = [...bySubject.values()].reduce((n, item) => n + item.questions, 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface-raised px-3 py-2.5">
        <ListChecks className="w-4 h-4 text-brand-blue" aria-hidden="true" />
        <p className="text-xs font-bold text-slate-800">
          {bySubject.size} مادة · {banks.length} كتاب · {totalQuestions} سؤال
        </p>
        <span className="ms-auto text-[11px] text-slate-500">{stageId} · {system}</span>
      </div>

      {bySubject.size === 0 && (
        <p className="text-xs text-slate-500 px-1">مفيش مواد لمرحلتك في النظام ده.</p>
      )}

      {!isUnlimited(perLesson) && (
        <p className="text-[11px] text-slate-500 px-1">
          العدّاد بيحسب أول {perLesson} أسئلة من كل درس حسب باقتك.
        </p>
      )}

      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface-raised overflow-hidden">
        {[...bySubject.entries()]
          .sort((a, b) => b[1].questions - a[1].questions)
          .map(([subject, info]) => (
            <li key={subject} className="flex items-center justify-between gap-2 px-3 py-2.5">
              <span className="text-xs font-bold text-slate-800">{SUBJECT_AR[subject] || subject}</span>
              <span className="text-[11px] text-slate-500">{info.lessons} درس · {info.questions} سؤال</span>
            </li>
          ))}
      </ul>
    </div>
  );
}

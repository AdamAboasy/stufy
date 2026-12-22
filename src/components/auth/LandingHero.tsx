import { CalendarCheck, CheckCircle2, ChevronDown } from 'lucide-react';
import totals from '../../data/siteTotals.json';

interface LandingHeroProps {
  isArabic: boolean;
  /** يبدّل لتبويب «تسجيل دخول مسجل» (اللي فيه الباقات) وينزّل لقسم الأسعار */
  onShowPlans: () => void;
}

/** أرقام المحتوى الحية — من totals.json اللي بيولّده build-question-index مع كل بناء */
const num = (value: number): string => value.toLocaleString('en-US');

/** صف في المعاينة المصغّرة للجدول الأسبوعي (زينة — aria-hidden) */
const mockRows: { dayAr: string; dayEn: string; subjectAr: string; subjectEn: string; minutes: number; fill: number }[] = [
  { dayAr: 'الأحد', dayEn: 'Sun', subjectAr: 'أحياء', subjectEn: 'Biology', minutes: 60, fill: 86 },
  { dayAr: 'الاثنين', dayEn: 'Mon', subjectAr: 'كيمياء', subjectEn: 'Chemistry', minutes: 45, fill: 64 },
  { dayAr: 'الثلاثاء', dayEn: 'Tue', subjectAr: 'لغة عربية', subjectEn: 'Arabic', minutes: 30, fill: 42 }
];

/**
 * قسم التعريفية في شاشة الدخول — للزائر الطالب بس (مش لدخول الإدارة ولا ولي الأمر).
 * بيدي أول انطباع عن المنتج: العنوان، أرقام المحتوى الحية، معاينة للجدول
 * الأسبوعي، و٣ خطوات إزاي يشتغل — والنموذج التسجيلي فاضل جنبه على الديسكتوب.
 */
export const LandingHero = ({ isArabic, onShowPlans }: LandingHeroProps): React.ReactElement => {
  const steps: string[] = isArabic
    ? [
        'سجّل واختار مرحلتك وساعات مذاكرتك اليومية',
        'استلم خطتك الأسبوعية وذاكر على جدول واضح',
        'علّم «اتأكد» على كل درس — وولي الأمر يتلقى تقريره أسبوعيًا'
      ]
    : [
        'Sign up, pick your stage and daily study hours',
        'Get your weekly plan and study on a clear schedule',
        'Tick “confirmed” on each lesson — guardians get a weekly report'
      ];

  const stats: { value: string; labelAr: string; labelEn: string }[] = [
    { value: num(totals.questions), labelAr: 'سؤال', labelEn: 'Questions' },
    { value: num(totals.lessons), labelAr: 'درس', labelEn: 'Lessons' },
    { value: num(totals.banks), labelAr: 'كتاب', labelEn: 'Books' }
  ];

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {/* شارة التجربة المجانية */}
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
        <CalendarCheck aria-hidden="true" className="w-3.5 h-3.5" />
        {isArabic ? 'جرّب ٣ أيام مجانًا' : 'Free 3-day trial'}
      </span>

      <h1 className="text-3xl sm:text-4xl font-black leading-[1.4] text-slate-900">
        {isArabic ? 'ذاكر بخطة تمشي معاك كل أسبوع' : 'A study plan that moves with you every week'}
      </h1>

      <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
        {isArabic
          ? 'خطتك الأسبوعية على مقاس مرحلتك وساعاتك، بنك أسئلة لكل درس، ومتابعة تتأكد إنت فين — مع تقرير أسبوعي لولي الأمر.'
          : 'A weekly plan sized to your stage and hours, a question bank for every lesson, progress check-ins, and a weekly report for your guardian.'}
      </p>

      {/* أرقام المحتوى — حية من مانيفست المناهج */}
      <dl className="grid grid-cols-3 gap-2 sm:gap-3 max-w-xl">
        {stats.map(stat => (
          <div key={stat.labelEn} className="rounded-2xl border border-slate-200 bg-white px-2 py-3 text-center shadow-sm">
            <dt className="text-lg sm:text-2xl font-black text-brand-blue-dark tabular-nums">{stat.value}</dt>
            <dd className="text-[11px] font-semibold text-slate-500 mt-0.5">{isArabic ? stat.labelAr : stat.labelEn}</dd>
          </div>
        ))}
      </dl>

      {/* معاينة مصغّرة للجدول الأسبوعي — زينة على الشاشات الكبيرة فقط */}
      <div aria-hidden="true" className="hidden lg:block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm max-w-xl">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-black text-slate-900">{isArabic ? 'خطتك الأسبوعية' : 'Your weekly plan'}</span>
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
            {isArabic ? 'جاهزة' : 'Ready'}
          </span>
        </div>
        <div className="space-y-2.5">
          {mockRows.map(row => (
            <div key={row.dayEn} className="flex items-center gap-3">
              <span className="w-16 shrink-0 text-[11px] font-bold text-slate-500">{isArabic ? row.dayAr : row.dayEn}</span>
              <span className="w-24 shrink-0 text-[11px] font-bold text-slate-800">{isArabic ? row.subjectAr : row.subjectEn}</span>
              <span className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                <span className="block h-full rounded-full bg-brand-blue" style={{ width: `${row.fill}%` }} />
              </span>
              <span className="w-12 shrink-0 text-[11px] font-semibold text-slate-500 text-left tabular-nums">
                {row.minutes} {isArabic ? 'د' : 'm'}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-1.5">
          <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600" />
          <span className="text-[11px] font-bold text-slate-600">
            {isArabic ? '٥ من ٦ مهام الأسبوع مكتملة' : '5 of 6 weekly tasks done'}
          </span>
        </div>
      </div>

      {/* الخطوات — مخفية على الموبايل الصغير عشان نموذج التسجيل يفضل قريب */}
      <ol className="hidden sm:flex flex-col gap-2.5 max-w-xl">
        {steps.map((step, index) => (
          <li key={step} className="flex items-start gap-2.5">
            <span className="mt-0.5 w-5 h-5 shrink-0 rounded-full bg-brand-blue/10 border border-brand-blue/30 flex items-center justify-center text-[10px] font-black text-brand-blue-dark">
              {index + 1}
            </span>
            <span className="text-xs sm:text-sm text-slate-600 leading-relaxed">{step}</span>
          </li>
        ))}
      </ol>

      {/* رابط الأسعار — الباقات موجودة في تبويب «تسجيل دخول مسجل» */}
      <button
        type="button"
        onClick={onShowPlans}
        className="w-fit min-h-[44px] px-4 rounded-xl border border-brand-blue/40 bg-brand-blue/5 hover:bg-brand-blue/10 text-brand-blue-dark text-xs font-bold flex items-center gap-1.5 transition-colors"
      >
        {isArabic ? 'شوف الباقات والأسعار' : 'See plans & pricing'}
        <ChevronDown aria-hidden="true" className="w-4 h-4" />
      </button>
    </div>
  );
};

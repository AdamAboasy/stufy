import { CalendarCheck, CheckCircle2, ChevronDown, Mail } from 'lucide-react';
import { SUPPORT_EMAIL, TRIAL_DAYS, supportMailtoUrl } from '../../lib/plans';
import totals from '../../data/siteTotals.json';

interface LandingHeroProps {
  isArabic: boolean;
  /** يبدّل لتبويب «تسجيل دخول مسجل» (اللي فيه الباقات) وينزّل لقسم الأسعار */
  onShowPlans: () => void;
  /** يفتح إنشاء الحساب الحالي (بدء التجربة) */
  onStart?: () => void;
}

/** أرقام المحتوى الحية — من totals.json اللي بيولّده build-question-index مع كل بناء */
const num = (value: number): string => value.toLocaleString('en-US');

/**
 * عدد الأسئلة على الصفحة الرئيسية بيتعرض «+200,000» مش رقم دقيق: بنقرّب لتحت
 * لأقرب ١٠٠ ألف ونحط قبله +. الرقم الدقيق فضل زي ما هو في siteTotals.json
 * لأي استخدام داخلي (تقارير، لوحة الإدارة، إلخ).
 */
const QUESTIONS_MILESTONE = 100_000;
const questionsHeadline = (value: number): string => `+${num(Math.floor(value / QUESTIONS_MILESTONE) * QUESTIONS_MILESTONE)}`;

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
export const LandingHero = ({ isArabic, onShowPlans, onStart }: LandingHeroProps): React.ReactElement => {
  const steps: string[] = isArabic
    ? [
        'سجّل واختار مرحلتك وساعات مذاكرتك اليومية',
        'استلم خطتك الأسبوعية وذاكر على جدول واضح',
        'راجع في الوقت الصح: بعد 3 أيام، وبعد أسبوع، وبعد 3 أسابيع'
      ]
    : [
        'Sign up, pick your stage and daily study hours',
        'Get your weekly plan and study on a clear schedule',
        'Review at the right time: after 3 days, a week, and 3 weeks'
      ];

  const stats: { value: string; labelAr: string; labelEn: string }[] = [
    { value: questionsHeadline(totals.questions), labelAr: 'سؤال', labelEn: 'Questions' },
    { value: num(totals.lessons), labelAr: 'درس', labelEn: 'Lessons' },
    { value: num(totals.banks), labelAr: 'كتاب', labelEn: 'Books' }
  ];

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {/* شارة التجربة المجانية */}
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
        <CalendarCheck aria-hidden="true" className="w-3.5 h-3.5" />
        {isArabic ? `جرّب ${TRIAL_DAYS} يوم مجانًا` : `Free ${TRIAL_DAYS}-day trial`}
      </span>

      <h1 className="text-3xl sm:text-4xl font-black leading-[1.4] text-slate-900">
        {isArabic ? 'منهجك متقسم على قد وقتك، ولو فاتك يوم الخطة بتتظبط لوحدها' : 'Your curriculum, split to fit your time. Miss a day and the plan adjusts itself'}
      </h1>

      <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
        {isArabic
          ? 'اختار صفك ونظامك، عام أو أزهري أو بكالوريا، وقول بتذاكر كام ساعة، وخد جلسات يومية من منهجك وبنك أسئلة لكل درس. وحساب ولي الأمر والتقارير في باقة البطل.'
          : 'Pick your grade and system, general, Azhar or baccalaureate, say how many hours you study, and get daily sessions from your curriculum with a question bank for every lesson. The guardian account and reports are in the Batal plan.'}
      </p>

      {/* أرقام المحتوى — حية من مانيفست المناهج */}
      <dl className="grid grid-cols-3 gap-2 sm:gap-3 max-w-xl">
        {stats.map(stat => (
          <div key={stat.labelEn} className="rounded-2xl border border-slate-200 bg-white px-2 py-3 text-center shadow-sm">
            {/* dir=ltr عشان علامة + تفضل على شمال الرقم حتى جوّه صفحة RTL */}
            <dt dir="ltr" className="text-lg sm:text-2xl font-black text-brand-blue-dark tabular-nums">{stat.value}</dt>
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


      {onStart && (
        <button
          type="button"
          onClick={onStart}
          className="w-fit min-h-[48px] px-6 rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-sm font-black transition-colors"
        >
          {isArabic ? `جرّب ${TRIAL_DAYS} يوم مجاناً` : `Try ${TRIAL_DAYS} days free`}
        </button>
      )}

      {/* أسئلة شائعة */}
      <div className="max-w-xl space-y-2">
        {[
          {
            q: isArabic ? 'المنهج اللي عندكم بتاع أنهي نظام؟' : 'Which systems do you cover?',
            a: isArabic ? 'عام وأزهري وبكالوريا، والخطة بتتبني على صفك ونظامك وساعات مذاكرتك.' : 'General, Azhar and baccalaureate, built around your grade, system and study hours.'
          },
          {
            q: isArabic ? 'لو فاتني يوم مذاكرة، الخطة بتبوظ؟' : 'What if I miss a study day?',
            a: isArabic ? 'لا، اللي اتأجل بيتوزّع على الأيام الجاية ومهام النهاردة بتفضل لوحدها.' : 'No. What slipped is spread over the coming days, and today stays today.'
          },
          {
            q: isArabic ? 'ولي الأمر بيشوف إيه؟' : 'What does the guardian see?',
            a: isArabic ? 'حساب ولي الأمر والتقارير في باقة البطل بس. نتائج الكويز والتنبيهات بتروح لولي الأمر لو الباقة فيها تقارير، أو للطالب نفسه لو مش فيها.' : 'The guardian account and reports are in the Batal plan only. Quiz results and alerts go to the guardian when the plan includes reports, or to the student when it does not.'
          },
          {
            q: isArabic ? 'أبدأ إزاي؟' : 'How do I start?',
            a: isArabic ? `اعمل حساب وجرّب ${TRIAL_DAYS} يوم مجاناً، ولو عايز باقة معينة كلّمنا على الإيميل من زرار الباقة نفسها.` : `Create an account and try ${TRIAL_DAYS} days free. For a specific plan, email us from that plan card.`
          }
        ].map(item => (
          <details key={item.q} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <summary className="cursor-pointer text-sm font-black text-slate-900 min-h-[44px] flex items-center">{item.q}</summary>
            <p className="text-sm text-slate-600 leading-relaxed pb-1">{item.a}</p>
          </details>
        ))}
      </div>

      {/* الدعم بالإيميل */}
      <div className="max-w-xl rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
        <p className="text-sm font-black text-slate-900">{isArabic ? 'محتاج مساعدة؟ كلّم تيم الدعم' : 'Need help? Talk to the support team'}</p>
        <p className="text-sm text-slate-600 leading-relaxed">
          {isArabic ? 'ابعت لنا على الإيميل واكتب اسمك وصفك والمشكلة، وهنراجع رسالتك ونرد عليك.' : 'Email us with your name, grade and the issue, and we will review it and reply.'}
        </p>
        <a
          href={supportMailtoUrl(isArabic)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white hover:bg-brand-blue-dark transition-colors"
        >
          <Mail aria-hidden="true" className="w-4 h-4" />
          {isArabic ? 'ابعت إيميل للدعم' : 'Email support'}
        </a>
        <p className="text-sm text-slate-600">
          {isArabic ? 'أو انسخ الإيميل:' : 'Or copy the email:'}
        </p>
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          dir="ltr"
          className="inline-flex min-h-[44px] w-fit items-center font-bold text-brand-blue-dark underline select-all"
        >
          {SUPPORT_EMAIL}
        </a>
        {/* روابط التواصل: كل رابط بمساحة لمس ٤٤px. كانت inline جوّه فقرة
            صغيرة، فكانت ٢٠px على الموبايل وبيصعّب الضغط. */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">{isArabic ? 'تابعنا كمان:' : 'Follow us:'}</span>
          <a
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-surface px-3 text-xs font-bold text-slate-700 hover:border-brand-blue/40 hover:text-brand-blue-dark transition-colors"
            target="_blank"
            rel="noopener noreferrer"
            href="https://whatsapp.com/channel/0029Vb9QZii0G0Xe61T83G1r"
          >
            {isArabic ? 'قناة واتساب' : 'WhatsApp channel'}
          </a>
          <a
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-surface px-3 text-xs font-bold text-slate-700 hover:border-brand-blue/40 hover:text-brand-blue-dark transition-colors"
            target="_blank"
            rel="noopener noreferrer"
            href="https://www.youtube.com/@smartstudyplanner-p5x"
          >
            {isArabic ? 'يوتيوب' : 'YouTube'}
          </a>
          <a
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-surface px-3 text-xs font-bold text-slate-700 hover:border-brand-blue/40 hover:text-brand-blue-dark transition-colors"
            target="_blank"
            rel="noopener noreferrer"
            href="https://www.facebook.com/profile.php?id=61597503031436"
          >
            {isArabic ? 'فيسبوك' : 'Facebook'}
          </a>
        </div>
      </div>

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

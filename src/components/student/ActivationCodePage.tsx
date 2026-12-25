import { passwordIssue, passwordIssueMessage } from '../../lib/passwordPolicy';
import { priceFor } from '../../lib/pricing';
import React, { useState } from 'react';
import { Logo } from '../brand/Logo';
import { WhatsAppButton } from '../whatsapp/WhatsAppButton';
import { 
  KeyRound, 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle, 
  HelpCircle, 
  ArrowRight, 
  ArrowLeft,
  User,
  Mail,
  Lock,
  Home
} from 'lucide-react';
import { GeneratedActivationCode } from '../../types';
import { ContactField } from '../ui/ContactField';
import { contactError, emailIssue } from '../../lib/contact';

interface ActivationCodePageProps {
  isArabic: boolean;
  activeCodes?: GeneratedActivationCode[];
  /** بيرجع نتيجة التفعيل — لو فشل بنعرض الرسالة جوه الصفحة */
  onActivateSuccess?: (
    code: string,
    matchedPlan?: string,
    studentName?: string,
    studentEmail?: string,
    studentPassword?: string
  ) => Promise<{ success: boolean; error?: string }>;
  onBackToDashboard?: () => void;
  isLoggedIn?: boolean;
  /** كود جاهز من شاشة متابعة طلب الدفع */
  initialCode?: string;
}

export const ActivationCodePage: React.FC<ActivationCodePageProps> = ({
  isArabic,
  activeCodes = [],
  onActivateSuccess,
  onBackToDashboard,
  isLoggedIn = false,
  initialCode = ''
}) => {
  const [code, setCode] = useState(initialCode);
  const [studentName, setStudentName] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** الإيميل اتأكدنا منه إنه غلط عند الإرسال */
  const [badContact, setBadContact] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      setError(isArabic ? 'يرجى إدخال كود التفعيل أولاً' : 'Please enter an activation code');
      return;
    }

    if (cleanCode.length < 6) {
      setError(isArabic ? 'كود التفعيل غير صالح، تأكد من كتابته بشكل صحيح' : 'Invalid code format. Please check and try again.');
      return;
    }

    // التسجيل محتاج اسم + إيميل + كلمة مرور (حساب دخول حقيقي)
    if (!isLoggedIn) {
      if (!studentName.trim()) {
        setError(isArabic ? 'اكتب اسمك بالكامل.' : 'Please enter your full name.');
        return;
      }
      if (emailIssue(studentEmail)) {
        setBadContact(true);
        setError(contactError(emailIssue(studentEmail), 'email', isArabic, studentEmail).text);
        return;
      }
      const pwIssue = passwordIssue(studentPassword);
      if (pwIssue) {
        setError(passwordIssueMessage(pwIssue, isArabic));
        return;
      }
    }

    setLoading(true);

    // التفعيل الحقيقي: النجاح بيتعرض بس بعد ما قاعدة البيانات تأكّد.
    // الخطة والمدة بتتقرأ من مستند الكود على السيرفر، مش من الواجهة.
    let result: { success: boolean; error?: string } | undefined;
    try {
      result = await onActivateSuccess?.(cleanCode, undefined, studentName, studentEmail, studentPassword);
    } catch {
      result = { success: false };
    }
    setLoading(false);

    if (!result || !result.success) {
      setError(
        result?.error ||
          (isArabic ? 'تعذّر إكمال التفعيل. تأكد من الكود وحاول مرة أخرى.' : 'Could not complete activation. Check the code and try again.')
      );
      return;
    }
    setSuccess(
      isArabic
        ? '🎉 تم التفعيل بنجاح! جاري تحويلك للصفحة الرئيسية...'
        : '🎉 Activation successful! Redirecting to your home page...'
    );
    setRedirecting(true);
  };

  return (
    <div className="min-h-screen bg-surface text-slate-800 flex flex-col justify-between p-4 sm:p-6 lg:p-8 relative overflow-hidden font-sans">
      {/* Top Bar */}
      <header className="max-w-5xl mx-auto w-full flex items-center justify-between py-4 border-b border-slate-200/80">
        <Logo variant="main" size="md" isArabic={isArabic} />
        {onBackToDashboard && (
          <button
            onClick={onBackToDashboard}
            className="inline-flex min-h-[44px] items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-slate-50 hover:bg-slate-200 text-slate-600 border border-slate-300/60 transition-colors"
          >
            {isArabic ? <ArrowRight aria-hidden="true" className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            <span>{isArabic ? 'العودة للرئيسية' : 'Back to Dashboard'}</span>
          </button>
        )}
      </header>

      {/* Main Activation Container */}
      <main className="max-w-3xl mx-auto w-full my-8">
        <div className="panel rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-md relative">
          
          {/* Card Header */}
          <div className="text-center max-w-lg mx-auto mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-brand-blue text-white mb-4 ">
              <KeyRound aria-hidden="true" className="w-8 h-8" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              {isArabic ? 'تفعيل حساب الطالب والدخول للصفحة الرئيسية' : 'Activate Account & Enter Home Page'}
            </h1>
            <p className="text-sm sm:text-base text-slate-500 mt-2">
              {isArabic 
                ? 'أدخل كود التفعيل المخصص لك لفتح جدول المذاكرة الذكي، وتحليل الكتب بصيغة PDF، وخطة المراجعة النهائية.'
                : 'Enter your activation code to unlock AI study schedules, PDF book analysis, and final revision planners.'}
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleActivate} className="max-w-xl mx-auto space-y-4">
            
            {/* If user is not logged in, ask for their name & email to bind */}
            {!isLoggedIn && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
                <div>
                  <label htmlFor="activation-name" className="block text-xs font-semibold text-slate-600 mb-1">
                    {isArabic ? 'اسمك بالكامل' : 'Full Name'}
                  </label>
                  <div className="relative">
                    <input
                      id="activation-name"
                      type="text"
                      autoComplete="name"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder={isArabic ? 'مثال: يوسف منصور' : 'e.g. Youssef'}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs pl-9 rtl:pl-3 rtl:pr-9"
                    />
                    <User aria-hidden="true" className="w-3.5 h-3.5 text-slate-500 absolute top-3 left-3 rtl:left-auto rtl:right-3" />
                  </div>
                </div>

                <ContactField
                  kind="email"
                  id="activation-email"
                  label={isArabic ? 'البريد الإلكتروني' : 'Email'}
                  value={studentEmail}
                  onChange={v => {
                    setStudentEmail(v);
                    if (badContact) setBadContact(false);
                  }}
                  forceError={badContact}
                  isArabic={isArabic}
                  autoComplete="email"
                  placeholder="student@example.com"
                  inputClassName="bg-slate-50 pl-9 rtl:pl-3 rtl:pr-9"
                  icon={<Mail aria-hidden="true" className="w-3.5 h-3.5 text-slate-500 absolute top-3 left-3 rtl:left-auto rtl:right-3" />}
                />

                <div className="sm:col-span-2">
                  <label htmlFor="activation-password" className="block text-xs font-semibold text-slate-600 mb-1">
                    {isArabic ? 'كلمة مرور الحساب (٦ أحرف على الأقل)' : 'Account password (6+ characters)'}
                  </label>
                  <div className="relative">
                    <input
                      id="activation-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      value={studentPassword}
                      onChange={(e) => setStudentPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs pl-9 rtl:pl-3 rtl:pr-9"
                    />
                    <Lock aria-hidden="true" className="w-3.5 h-3.5 text-slate-500 absolute top-3 left-3 rtl:left-auto rtl:right-3" />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="activation-code" className="block text-sm font-semibold text-slate-600 mb-2">
                {isArabic ? 'رمز / كود التفعيل المعتمد' : 'Activation Code'}
              </label>
              <div className="relative">
                <input
                  id="activation-code"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  required
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'activation-error' : undefined}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder={isArabic ? 'مثال: SSP-PRO-2026-XXXX' : 'e.g. SSP-PRO-2026-XXXX'}
                  className="w-full px-5 py-4 rounded-2xl bg-slate-50/90 border-2 border-slate-300 focus:border-brand-blue-dark focus:ring-4 focus:ring-brand-blue-dark/20 text-slate-900 placeholder-slate-500 font-mono text-center text-lg tracking-wider transition-all"
                  dir="ltr"
                />
                <div className="absolute inset-y-0 right-4 rtl:right-auto rtl:left-4 flex items-center pointer-events-none text-slate-500">
                  <ShieldCheck aria-hidden="true" className="w-6 h-6 text-brand-blue-dark" />
                </div>
              </div>
            </div>

            {error && (
              <div id="activation-error" role="alert" className="p-4 rounded-xl bg-red-50/60 border border-red-300/40 text-red-800 text-sm flex items-start gap-3">
                <AlertCircle aria-hidden="true" className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div role="status" className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-300/50 text-emerald-800 text-sm flex items-start gap-3">
                <CheckCircle2 aria-hidden="true" className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">{success}</div>
                  {redirecting && (
                    <div className="text-xs text-emerald-700/80 mt-1 flex items-center gap-2">
                      <span className="w-3 h-3 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                      <span>{isArabic ? 'جاري فتح صفحتك الرئيسية...' : 'Launching your home dashboard...'}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || redirecting}
              className="w-full py-4 rounded-xl font-bold text-base text-white bg-brand-blue hover:bg-brand-blue-dark transition-all duration-300  active:scale-[0.99] flex items-center justify-center gap-2"
            >
              {loading || redirecting ? (
                <span className="inline-block w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <KeyRound aria-hidden="true" className="w-5 h-5" />
                  <span>{isArabic ? 'تأكيد الكود والدخول للصفحة الرئيسية' : 'Verify Code & Enter Home Page'}</span>
                </>
              )}
            </button>
          </form>

          {/* HIGHLY VISIBLE WHATSAPP ACTIVATION SECTION */}
          <div className="mt-10 pt-8 border-t border-slate-200/80">
            <div className="bg-slate-50/80 rounded-2xl p-6 border border-brand-whatsapp/30 flex flex-col items-center text-center">
              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-brand-whatsapp/20 text-emerald-700 border border-brand-whatsapp/40 mb-3">
                <HelpCircle aria-hidden="true" className="w-3.5 h-3.5 mr-1 rtl:mr-0 rtl:ml-1" />
                {isArabic ? 'مساعدة فورية 24/7' : 'Instant 24/7 Help'}
              </span>

              <h3 className="text-lg font-bold text-slate-900 mb-1">
                {isArabic ? 'معندكش كود تفعيل حتى الآن؟' : "Don't have an activation code yet?"}
              </h3>
              <p className="text-sm text-slate-600 max-w-md mb-5">
                {isArabic
                  ? 'تقدر تتواصل مباشرة مع فريق الدعم الفني وتستلم كودك في خلال دقائق عبر الإيميل للاشتراك في الباقات الشهرية أو السنوية.'
                  : 'You can directly contact our support team by email to get your code within minutes for monthly or annual plans.'}
              </p>

              {/* Required High Visibility Official WhatsApp Button */}
              <div className="w-full sm:w-auto">
                <WhatsAppButton isArabic={isArabic} variant="prominent" />
              </div>
            </div>
          </div>

          {/* Plans Summary Cards */}
          {/* الأسعار بتتقري من `lib/pricing` (نفس مصدر شاشة الباقات) بدل أرقام ثابتة بتقدم */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-8">
            <div className="p-4 rounded-2xl bg-slate-50/40 border border-slate-200 text-center">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{isArabic ? 'شاطر' : 'Shater'}</span>
              <div className="text-lg font-bold text-slate-900 mt-1">{priceFor('Basic', 1)} EGP / {isArabic ? 'شهرياً' : 'mo'}</div>
              <p className="text-xs text-slate-500 mt-1">{isArabic ? 'لحد ٤ مواد + خطة أسبوعية' : 'Up to 4 subjects + weekly plan'}</p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-100 border border-brand-blue/30 text-center ">
              <span className="text-xs font-bold text-brand-blue-dark uppercase tracking-wider">{isArabic ? 'دحيح (الأكثر طلباً)' : 'Daheeh (Popular)'}</span>
              <div className="text-lg font-bold text-slate-900 mt-1">{priceFor('Pro', 1)} EGP / {isArabic ? 'شهرياً' : 'mo'}</div>
              <p className="text-xs text-slate-600 mt-1">{isArabic ? 'كل المواد + خطة من كتاب الوزارة' : 'All subjects + ministry-book plan'}</p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50/40 border border-blue-300/30 text-center ">
              <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">{isArabic ? 'بطل' : 'Batal'}</span>
              <div className="text-lg font-bold text-slate-900 mt-1">{priceFor('Elite', 1)} EGP / {isArabic ? 'شهرياً' : 'mo'}</div>
              <p className="text-xs text-slate-600 mt-1">{isArabic ? 'كل المواد + حساب ولي الأمر والتقارير' : 'All subjects + parent account and reports'}</p>
            </div>
          </div>

        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-5xl mx-auto w-full text-center text-xs text-slate-500 py-4 border-t border-slate-200/60">
        © 2026 SSP. All rights reserved.
      </footer>
    </div>
  );
};

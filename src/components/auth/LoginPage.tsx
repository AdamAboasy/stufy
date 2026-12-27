import { passwordIssue, passwordIssueMessage } from '../../lib/passwordPolicy';
import { useModalEscape } from '../../lib/useModalEscape';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { clampDailyHours, DEFAULT_DAILY_HOURS, formatHours, hoursHint, STUDY_HOUR_OPTIONS } from '../../lib/studyHours';
import React, { useEffect, useState } from 'react';
import { Logo } from '../brand/Logo';
import { track } from '../../lib/analytics';
import { UserRole, GeneratedActivationCode, Gender, AcademicPath } from '../../types';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import {
  QUESTION_ERRORS,
  finalizePath,
  firstMissingQuestion,
  sanitizePath,
  type PathDraft
} from '../../data/academicPath';
import { PathQuestions } from '../student/PathQuestions';
import { PlansSection } from '../plans/PlansSection';
import type { RegistrationPayload } from './RegistrationWizard';
import { LandingHero } from './LandingHero';
// معالج التسجيل (٤ خطوات) بيتحمّل لما الطالب يختار «حساب جديد» بس،
// مش مع شاشة الدخول اللي أغلب الزوار بيقفوا عندها.
const RegistrationWizard = React.lazy(() =>
  import('./RegistrationWizard').then(m => ({ default: m.RegistrationWizard }))
);
import { verifyCaptcha, captchaMessage, preloadCaptcha } from '../../lib/recaptcha';
import { ContactField } from '../ui/ContactField';
import { contactError, emailIssue, phoneIssue } from '../../lib/contact';
import { 
  Lock, 
  Mail, 
  ShieldCheck, 
  KeyRound, 
  AlertCircle, 
  CheckCircle2, 
  ShieldAlert,
  UserCheck,
  User,
  UserPlus,
  ArrowRight,
  ArrowLeft,
  Phone,
  GraduationCap,
  Users,
  Eye,
  EyeOff
} from 'lucide-react';

export interface LoginPageProps {
  isArabic: boolean;
  activeCodes?: GeneratedActivationCode[];
  /** تسجيل دخول الطالب من قاعدة البيانات المشتركة */
  onStudentSignIn?: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  /** دخول سوبر أدمن عبر Firebase Auth */
  onAdminAuthSignIn?: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  /** إعادة تعيين كلمة مرور حساب الإدارة */
  onAdminPasswordReset?: (email: string) => Promise<{ success: boolean; error?: string }>;
  onRegisterStudent: (data: {
    fullName: string;
    email: string;
    password: string;
    activationCode: string;
    stage?: string;
    academicPath?: AcademicPath;
    preferredDailyHours?: number;
    gender?: Gender;
    phoneNumber?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  /** تسجيل بالمعالج: ينشئ الحساب «مستني كود التفعيل» ويبعت الإيميل */
  onRegisterPending?: (p: RegistrationPayload) => Promise<{ success: boolean; error?: string }>;
  onGoToActivation: () => void;
  /** ولي الأمر: صفحة استخدام كود الدعوة */
  onGoToParent?: () => void;
  onToggleLanguage?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  isArabic,
  activeCodes = [],
  onStudentSignIn,
  onAdminAuthSignIn,
  onAdminPasswordReset,
  onRegisterStudent,
  onRegisterPending,
  onGoToParent,
  onToggleLanguage
}) => {
  // دخول الإدارة مش معلن على الشاشة العامة: نفس الشاشة ونفس الصلاحيات،
  // وتتفتح من /?admin=1 بدل زرار ظاهر لكل طالب.
  // البداية محايدة (طالب) والرابط بيتقرا بعد التركيب: في Next الصفحة بتترندر على
  // السيرفر الأول وwindow مش موجود، فقراءة الرابط جوه الـinitializer بتضيع
  // ?admin=1. في Vite نفس النتيجة (تحديث بعد أول رسم).
  const [role, setRole] = useState<UserRole>('STUDENT');
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get('admin') === '1') setRole('SUPER_ADMIN');
    } catch {
      /* رابط غريب: نفضل على الطالب */
    }
  }, []);

  useEffect(() => {
    void track('entry_view', { lang: isArabic ? 'ar' : 'en' });
  }, [isArabic]);
  const [studentAuthMode, setStudentAuthMode] = useState<'register' | 'signin'>('register');
  
  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [stage, setStage] = useState('');
  const [path, setPath] = useState<PathDraft>({});
  const [dailyHours, setDailyHours] = useState<number>(DEFAULT_DAILY_HOURS);
  const [gender, setGender] = useState<Gender | ''>('');
  const [showPassword, setShowPassword] = useState(false);
  
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  /** خانة اتأكدنا منها إن she's غلط عند الإرسال — بتتعلّم بالخطأ على طول */
  const [badContact, setBadContact] = useState<'email' | 'phone' | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  
  // Forgot Password Modal
  const [showForgotModal, setShowForgotModal] = useState(false);
  useModalEscape(showForgotModal, () => setShowForgotModal(false));
  const forgotRef = useDialogFocus<HTMLDivElement>(showForgotModal);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);

  /** تصنيف الخطأ عشان نعرض خطوة تالية واضحة بدل رسالة جافة */
  const errorLower = (errorMessage || '').toLowerCase();
  const isMissingAccountError =
    errorLower.includes('user-not-found') ||
    errorLower.includes('invalid-credential') ||
    errorLower.includes('wrong-password') ||
    errorLower.includes('غير صحيحة') ||
    errorLower.includes('لا يوجد حساب');
  const isEmailPasswordDisabled = errorLower.includes('operation-not-allowed');
  const isNetworkError = errorLower.includes('network');
  const isDomainError = errorLower.includes('unauthorized-domain') || errorLower.includes('غير مصرح');

  React.useEffect(() => preloadCaptcha(), []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);

    setTimeout(async () => {
      setLoading(false);
      const cleanEmail = email.trim().toLowerCase();

      // CASE 1: ADMIN LOGIN (Firebase Auth — مفيش كلمة سر في الكود)
      if (role === 'SUPER_ADMIN') {
        if (emailIssue(cleanEmail)) {
          setBadContact('email');
          setErrorMessage(contactError(emailIssue(cleanEmail), 'email', isArabic, cleanEmail).text);
          return;
        }
        if (password.length < 6) {
          setErrorMessage(
            isArabic ? 'أدخل بريدك الإلكتروني وكلمة المرور (٦ أحرف على الأقل).' : 'Enter your email and password (6+ characters).'
          );
          return;
        }

        if (!onAdminAuthSignIn) {
          setErrorMessage(
            isArabic ? 'خدمة المصادقة غير متاحة حالياً.' : 'Authentication service is unavailable.'
          );
          return;
        }

        const cap = await verifyCaptcha('login');
        if (!cap.ok) {
          setErrorMessage(captchaMessage(cap, isArabic));
          return;
        }
        const result = await onAdminAuthSignIn(cleanEmail, password);
        if (!result.success) {
          setErrorMessage(result.error || (isArabic ? 'بيانات الدخول غير صحيحة.' : 'Invalid credentials.'));
        }
        return;
      }

      // CASE 2: STUDENT PORTAL - REGISTER WITH ACTIVATION CODE
      if (studentAuthMode === 'register') {
        if (!fullName.trim()) {
          setErrorMessage(isArabic ? 'يرجى كتابة الاسم بالكامل للطالب.' : 'Please enter the student full name.');
          return;
        }

        if (emailIssue(cleanEmail)) {
          setBadContact('email');
          setErrorMessage(
            contactError(emailIssue(cleanEmail), 'email', isArabic, cleanEmail).text
          );
          return;
        }

        const pwIssue = passwordIssue(password);
        if (pwIssue) {
          setErrorMessage(passwordIssueMessage(pwIssue, isArabic));
          return;
        }

        const cleanCode = activationCode.trim().toUpperCase();
        if (!cleanCode) {
          setErrorMessage(isArabic ? 'يرجى إدخال كود التفعيل لتفعيل حسابك.' : 'Please enter your activation code to unlock your account.');
          return;
        }

        if (!stage) {
          setErrorMessage(isArabic ? 'يرجى اختيار المرحلة الدراسية.' : 'Please select your academic stage.');
          return;
        }

        const missingQuestion = firstMissingQuestion(stage, path);
        const academicPath = finalizePath(stage, path);
        if (missingQuestion || !academicPath) {
          const msg = QUESTION_ERRORS[missingQuestion || 'languageTrack'];
          setErrorMessage(isArabic ? msg.ar : msg.en);
          return;
        }

        if (!gender) {
          setErrorMessage(isArabic ? 'يرجى تحديد الجنس (ذكر / أنثى).' : 'Please select your gender.');
          return;
        }

        const cleanPhone = phoneNumber.replace(/[\s-]/g, '');
        if (phoneIssue(cleanPhone)) {
          setBadContact('phone');
          setErrorMessage(
            contactError(phoneIssue(cleanPhone), 'phone', isArabic, cleanPhone).text
          );
          return;
        }

        // Call parent register handler
        const result = await onRegisterStudent({
          fullName: fullName.trim(),
          email: cleanEmail,
          password,
          activationCode: cleanCode,
          stage,
          academicPath,
          preferredDailyHours: clampDailyHours(dailyHours),
          gender: gender as Gender,
          phoneNumber: cleanPhone
        });

        if (!result.success) {
          setErrorMessage(result.error || (isArabic ? 'كود التفعيل غير صالح.' : 'Invalid activation code.'));
        } else {
          setSuccessMessage(
            isArabic 
              ? '🎉 تم تفعيل الكود وإنشاء الحساب بنجاح! جاري توجيهك إلى صفحتك الرئيسية...' 
              : '🎉 Account activated successfully! Redirecting to your home page...'
          );
        }
        return;
      }

      // CASE 3: STUDENT PORTAL - SIGN IN
      if (studentAuthMode === 'signin') {
        if (cleanEmail && password.length >= 6) {
          if (onStudentSignIn) {
            const cap = await verifyCaptcha('login');
            if (cap.ok === false) {
              setErrorMessage(captchaMessage(cap, isArabic));
              return;
            }
            const result = await onStudentSignIn(cleanEmail, password);
            if (!result.success) {
              setErrorMessage(result.error || (isArabic ? 'تعذّر تسجيل الدخول.' : 'Sign in failed.'));
            } else {
              setSuccessMessage(
                isArabic ? '✅ تم تسجيل الدخول بنجاح، جاري فتح صفحتك...' : '✅ Signed in successfully, opening your page...'
              );
            }
          }
        } else {
          setErrorMessage(
            isArabic
              ? 'يرجى إدخال البريد الإلكتروني وكلمة المرور المسجلة (٦ أحرف على الأقل).'
              : 'Please enter your registered student email and password (6+ characters).'
          );
        }
      }
    }, 450);
  };

  /** فتح قسم الباقات: نفس المسار من الهيرو ومن شريط الأدوات فوق */
  const showPlans = () => {
    setStudentAuthMode('signin');
    setErrorMessage(null);
    window.setTimeout(
      () => document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      150
    );
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // الإيميل لازم يبقى مظبوط قبل ما نبعث رابط الاستعادة
    if (emailIssue(forgotEmail)) {
      setBadContact('email');
      setErrorMessage(
        contactError(emailIssue(forgotEmail), 'email', isArabic, forgotEmail).text
      );
      return;
    }
    if (onAdminPasswordReset) {
      const result = await onAdminPasswordReset(forgotEmail);
      if (!result.success) {
        setErrorMessage(result.error || (isArabic ? 'تعذّر إرسال البريد.' : 'Could not send the email.'));
        return;
      }
    }
    setForgotSent(true);
    setTimeout(() => {
      setForgotSent(false);
      setShowForgotModal(false);
    }, 2500);
  };

  return (
    <div className="min-h-screen bg-surface text-slate-800 relative overflow-x-clip font-sans">

      <div className="wrap relative mx-auto flex min-h-[100svh] flex-col px-4 py-0 sm:px-6 lg:flex lg:min-h-[100svh] lg:flex-col lg:px-8">
      
      {/* Background Decorative Auras */}
      <div className="hidden sm:block absolute -top-32 -right-32 w-[550px] h-[550px] bg-brand-blue/15 rounded-full blur-[110px] pointer-events-none" />
      <div className="hidden sm:block absolute -bottom-32 -left-32 w-[550px] h-[550px] bg-brand-blue/15 rounded-full blur-[110px] pointer-events-none" />

      {/* Top Bar */}
      <header className="absolute inset-x-0 top-0 z-10 py-2 pb-4 border-b border-slate-200/60 px-4 sm:px-6 lg:border-none lg:px-0 lg:py-6">
        <div className="wrap flex items-center justify-between w-full max-w-7xl mx-auto">
        <Logo variant="main" size="md" isArabic={isArabic} />
        
        {/* أدوات الصفحة في landmark تنقّل: اللغة والأسعار */}
        <nav aria-label={isArabic ? 'أدوات الصفحة' : 'Page tools'} className="flex items-center gap-2">
          {onToggleLanguage && (
            <button
              type="button"
              onClick={onToggleLanguage}
              className="min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold bg-surface text-slate-900 shadow-sm border border-slate-200 transition-colors"
            >
              {isArabic ? 'English' : 'عربي'}
            </button>
          )}

          {role === 'STUDENT' && (
            <button
              type="button"
              onClick={showPlans}
              className="min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold bg-surface text-slate-900 shadow-sm border border-slate-200 transition-colors"
            >
              {isArabic ? 'الباقات' : 'Plans'}
            </button>
          )}
        </nav>
        </div>
      </header>

      {/* Main Login / Registration Card */}
      <main className="band-main flex flex-1 flex-col">
      <section className="band flex flex-1 flex-col lg:justify-center">
      <div className="wrap w-full max-w-7xl mx-auto flex flex-col flex-1 min-h-full pt-24 lg:pt-0">

      {/* صف عمودين على الديسكتوب: قسم التعريفية (يمين في RTL) + نموذج الدخول */}
      <div className="flex flex-1 flex-col justify-center lg:flex-row lg:items-center lg:justify-center lg:gap-10 xl:gap-16">

      {/* قسم التعريفية — للزائر الطالب بس؛ مخفي لدخول الإدارة ولي الأمر */}
      {role === 'STUDENT' && (
        <aside className="order-1 w-full max-w-xl mx-auto mt-4 lg:my-0 shrink-0">
          <LandingHero
            isArabic={isArabic}
            onStart={() => {
              setStudentAuthMode('register');
              setErrorMessage(null);
              window.setTimeout(() => document.getElementById('auth-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
            }}
            onShowPlans={showPlans}
          />
        </aside>
      )}

      <div className="order-2 hero-text flex-1 flex flex-col justify-center mx-auto my-4 w-full max-w-md lg:my-0 lg:max-w-none">
        <div id="auth-card" className="panel rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md relative lg:w-full lg:[&>*]:mx-auto lg:[&>*]:max-w-md">
          
          {/* Official Brand Identity Hero on Login Page */}
          <div className="mb-6">
            <Logo variant="login" size={72} isArabic={isArabic} />
          </div>

          {/* في وضع الإدارة مفيش هيرو، فمحتاجين عنوان واضح للصفحة */}
          {role === 'SUPER_ADMIN' && (
            <h1 className="mb-3 text-lg font-black text-slate-900">
              {isArabic ? 'لوحة الإدارة العليا' : 'Super Admin Console'}
            </h1>
          )}

          {/* مبدّل الدور: يظهر فقط وإنت داخل وضع الإدارة، عشان الطالب يشوف بوابة الطلاب بس */}
          {/* Role Switcher: Student Portal vs Super Admin */}
          {role === 'SUPER_ADMIN' && (
          <div className="p-1 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-1 mb-5">
            <button
              type="button"
              onClick={() => {
                setRole('STUDENT');
                setEmail('');
                setPassword('');
                setErrorMessage(null);
              }}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck aria-hidden="true" className="w-3.5 h-3.5" />
              <span>{isArabic ? 'بوابة الطلاب' : 'Student Portal'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRole('SUPER_ADMIN');
                setEmail('');
                setPassword('');
                setErrorMessage(null);
              }}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
'bg-brand-blue/15 text-brand-blue-dark'
              }`}
            >
              <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5" />
              <span>{isArabic ? 'الإدارة العليا' : 'Super Admin'}</span>
            </button>
          </div>
          )}

          {/* Student Sub-Tabs: Register (Name + Email + Password + Code) vs Sign In */}
          {role === 'STUDENT' && (
            <div className="grid grid-cols-2 gap-2 mb-5 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
              <button
                type="button"
                onClick={() => {
                  setStudentAuthMode('register');
                  setErrorMessage(null);
                }}
                className={`min-h-[44px] py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  studentAuthMode === 'register'
                    ? 'bg-surface text-slate-900 shadow-sm border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus aria-hidden="true" className="w-3.5 h-3.5 text-brand-blue-dark" />
                <span>{isArabic ? 'إنشاء حساب جديد' : 'Create account'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStudentAuthMode('signin');
                  setErrorMessage(null);
                }}
                className={`min-h-[44px] py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  studentAuthMode === 'signin'
                    ? 'bg-surface text-slate-900 shadow-sm border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <User aria-hidden="true" className="w-3.5 h-3.5" />
                <span>{isArabic ? 'تسجيل دخول مسجل' : 'Sign In'}</span>
              </button>
            </div>
          )}

          {/* Security Alert Notice for Super Admin Role */}
          {role === 'SUPER_ADMIN' && (
            <div className="mb-4 p-3 rounded-2xl bg-blue-50/40 border border-blue-300/30 text-[11px] text-blue-800 flex items-start gap-2">
              <ShieldAlert aria-hidden="true" className="w-4 h-4 text-brand-blue-dark shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                {isArabic
                  ? 'منطقة محمية: الدخول بحساب Firebase Auth آمن (كلمة المرور مشفّرة ولا تُخزَّن في الكود).'
                  : 'Protected area: sign-in uses Firebase Auth (passwords are hashed, never stored in code).'}
              </span>
            </div>
          )}

          {/* Error Alert + سبب واضح وخطوة تالية */}
          {errorMessage && (
            <div role="alert" aria-live="assertive" className="mb-4 p-3.5 rounded-2xl bg-red-50/70 border border-red-300/50 text-red-800 text-xs space-y-2 animate-in fade-in">
              <div className="flex items-start gap-2.5">
                <AlertCircle aria-hidden="true" className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMessage}</span>
              </div>

              {/* الحساب مش موجود ⇒ الحساب بيتعمل من Firebase Console مرة واحدة */}
              {isMissingAccountError && (
                <p className="text-[11px] text-red-800/90 bg-red-900/40 rounded-xl p-2 leading-relaxed">
                  {isArabic
                    ? 'حساب الإدارة واحد وثابت، التطبيق مش بيعمل حسابات إدارة. لو الحساب مش موجود، اتعمله مرة واحدة من Firebase Console → Authentication → Users، وبعدها يقدر يدخل من هنا. مفيش خطوة «إنشاء» جوه التطبيق.'
                    : 'There is exactly one admin account and the app never creates admin accounts. If it is missing, create it once in Firebase Console → Authentication → Users, then sign in here. There is no “create” step inside the app.'}
                </p>
              )}

              {/* Email/Password مقفول في Console */}
              {isEmailPasswordDisabled && (
                <p className="text-[11px] text-red-800/90 bg-red-900/40 rounded-xl p-2 leading-relaxed font-mono">
                  Console → Authentication → Sign-in method → Email/Password → Enable
                </p>
              )}

              {/* الشبكة / الدومين */}
              {(isNetworkError || isDomainError) && (
                <p className="text-[11px] text-red-800/90 bg-red-900/40 rounded-xl p-2 leading-relaxed">
                  {isArabic
                    ? 'افتح أداة التشخيص: /docs/diagnostics/auth-check.html، بتقولك هل الإيميل/الباسورد مفعّل والدومين مسموح.'
                    : 'Open /docs/diagnostics/auth-check.html, it reports whether Email/Password is enabled and the domain is authorized.'}
                </p>
              )}
            </div>
          )}

          {/* Success Alert */}
          {successMessage && (
            <div role="status" aria-live="polite" className="mb-4 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-300/50 text-emerald-800 text-xs flex items-start gap-2.5 animate-in fade-in">
              <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* معالج التسجيل (٤ خطوات) */}
          {role === 'STUDENT' && studentAuthMode === 'register' && onRegisterPending ? (
            <React.Suspense
              fallback={
                <p className="text-xs text-slate-500 px-1 py-4" aria-busy="true">
                  {isArabic ? 'بنجهّز إنشاء الحساب…' : 'Loading sign-up…'}
                </p>
              }
            >
              <RegistrationWizard isArabic={isArabic} onSubmit={onRegisterPending} />
            </React.Suspense>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            
            {/* Field 1: Full Name (Student Register Mode Only) */}
            {role === 'STUDENT' && studentAuthMode === 'register' && (
              <div>
                <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-600 mb-1">
                  {isArabic ? 'اسم الطالب بالكامل' : 'Full Student Name'}
                </label>
                <div className="relative">
                  <input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={isArabic ? 'مثال: يوسف أحمد منصور' : 'e.g., Youssef Ahmed'}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50/90 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs pl-10 rtl:pl-4 rtl:pr-10"
                  />
                  <User aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />
                </div>
              </div>
            )}

            {/* Field: Academic Stage (Register Mode Only) */}
            {role === 'STUDENT' && studentAuthMode === 'register' && (
              <div>
                <label htmlFor="reg-stage" className="block text-xs font-semibold text-slate-600 mb-1">
                  {isArabic ? 'المرحلة الدراسية' : 'Academic Stage'}
                </label>
                <div className="relative">
                  <select
                    id="reg-stage"
                    required
                    value={stage}
                    onChange={(e) => {
                      setStage(e.target.value);
                      setPath(prev => sanitizePath(e.target.value, prev));
                    }}
                    className="w-full appearance-none px-4 py-2.5 rounded-xl bg-slate-50/90 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs pl-10 rtl:pl-4 rtl:pr-10"
                  >
                    <option value="">{isArabic ? 'اختر مرحلتك الدراسية...' : 'Select your stage...'}</option>
                    {ACADEMIC_STAGES.map(st => (
                      <option key={st.id} value={st.id}>
                        {isArabic ? st.labelAr : st.labelEn}
                      </option>
                    ))}
                  </select>
                  <GraduationCap aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5 pointer-events-none" />
                </div>
              </div>
            )}

            {/* Academic path questions (Register Mode Only) */}
            {role === 'STUDENT' && studentAuthMode === 'register' && stage && (
              <div className="p-3 rounded-2xl bg-slate-50/60 border border-slate-200">
                <PathQuestions stageId={stage} value={path} onChange={setPath} isArabic={isArabic} />
              </div>
            )}

            {/* Daily study hours (Register Mode Only) */}
            {role === 'STUDENT' && studentAuthMode === 'register' && (
              <div className="p-3 rounded-2xl bg-slate-50/60 border border-slate-200">
                <p className="text-sm font-bold text-slate-900 mb-1">
                  {isArabic ? 'هتذاكر كام ساعة في اليوم؟' : 'How many hours will you study per day?'}
                </p>
                <p className="text-xs text-slate-500 mb-3">
                  {isArabic ? 'اختار رقم تقدر تلتزم بيه. تقدر تغيّره بعدين.' : 'Pick a number you can really keep. You can change it later.'}
                </p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={isArabic ? 'ساعات المذاكرة اليومية' : 'Daily study hours'}>
                  {STUDY_HOUR_OPTIONS.map(h => (
                    <button
                      key={h}
                      type="button"
                      role="radio"
                      aria-checked={dailyHours === h}
                      onClick={() => setDailyHours(h)}
                      className={`min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-bold border transition-colors ${
                        dailyHours === h
                          ? 'bg-brand-blue text-white border-brand-blue'
                          : 'bg-slate-50 text-slate-600 border-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {formatHours(h, isArabic)}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-emerald-700 mt-3">{hoursHint(dailyHours, isArabic)}</p>
              </div>
            )}

            {/* Field: Gender (Register Mode Only) */}
            {role === 'STUDENT' && studentAuthMode === 'register' && (
              <div>
                <p id="login-gender-label" className="block text-xs font-semibold text-slate-600 mb-1">
                  {isArabic ? 'الجنس' : 'Gender'}
                </p>
                <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="login-gender-label">
                  <button
                    type="button"
                    aria-pressed={gender === 'male'}
                    onClick={() => setGender('male')}
                    className={`min-h-[44px] py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                      gender === 'male'
                        ? 'bg-brand-blue/20 text-brand-blue-dark border-brand-blue/50'
                        : 'bg-slate-50/90 text-slate-500 border-slate-300'
                    }`}
                  >
                    {isArabic ? '👦 ذكر' : '👦 Male'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={gender === 'female'}
                    onClick={() => setGender('female')}
                    className={`min-h-[44px] py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                      gender === 'female'
                        ? 'bg-brand-blue/20 text-brand-blue-dark border-brand-blue/50'
                        : 'bg-slate-50/90 text-slate-500 border-slate-300'
                    }`}
                  >
                    {isArabic ? '👧 أنثى' : '👧 Female'}
                  </button>
                </div>
              </div>
            )}

            {/* Field: Phone (Register Mode Only) */}
            {role === 'STUDENT' && studentAuthMode === 'register' && (
              <ContactField
                kind="phone"
                id="reg-phone"
                label={isArabic ? 'رقم التليفون' : 'Phone Number'}
                value={phoneNumber}
                onChange={v => {
                  setPhoneNumber(v);
                  if (badContact === 'phone') setBadContact(null);
                }}
                forceError={badContact === 'phone'}
                isArabic={isArabic}
                autoComplete="tel"
                required
                placeholder="01012345678"
                inputClassName="bg-slate-50/90 font-mono"
                icon={<Phone aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />}
              />
            )}

            {/* Field 2: Email */}
            <ContactField
              kind="email"
              id="auth-email"
              label={
                role === 'SUPER_ADMIN'
                  ? (isArabic ? 'البريد الإلكتروني المعتمد للمشرف' : 'Authorized Admin Email')
                  : (isArabic ? 'البريد الإلكتروني للطالب' : 'Student Email Address')
              }
              value={email}
              onChange={v => {
                setEmail(v);
                if (badContact === 'email') setBadContact(null);
              }}
              forceError={badContact === 'email'}
              isArabic={isArabic}
              autoComplete="email"
              required
              placeholder="name@example.com"
              inputClassName="bg-slate-50/90"
              icon={<Mail aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />}
            />

            {/* Field 3: Password */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="auth-password" className="text-xs font-semibold text-slate-600">
                  {isArabic ? 'كلمة المرور' : 'Password'}
                </label>
                {studentAuthMode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(true)}
                    className="inline-flex min-h-[44px] items-center px-1 text-xs text-brand-blue-dark hover:underline font-medium"
                  >
                    {isArabic ? 'نسيت كلمة المرور؟' : 'Forgot Password?'}
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={role === 'STUDENT' && studentAuthMode === 'register' ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50/90 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs pl-10 pr-10 rtl:pl-10 rtl:pr-10"
                />
                <Lock aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? (isArabic ? 'إخفاء كلمة المرور' : 'Hide password') : (isArabic ? 'إظهار كلمة المرور' : 'Show password')}
                  className="absolute top-1/2 -translate-y-1/2 right-0.5 rtl:right-auto rtl:left-0.5 w-11 h-11 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900"
                >
                  {showPassword ? <EyeOff aria-hidden="true" className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* الباقات: اختار وابعت طلبك، وبعدها اكتب الكود اللي هيوصلك في الخانة اللي تحت */}
            {role === 'STUDENT' && studentAuthMode === 'register' && (
              <div className="pt-2 space-y-3" id="plans">
                <div>
                  <h2 className="text-lg font-black text-slate-900">{isArabic ? 'الباقات' : 'Plans'}</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {isArabic
                      ? 'معندكش كود؟ اختار باقتك ومدتها وابعت على smartstudyplanner641@gmail.com، وهو هيبعتلك الكود، وبعدها اكتبه تحت.'
                      : 'No code yet? Pick a plan and length, send your request on WhatsApp, then enter the code you receive below.'}
                  </p>
                </div>
                <PlansSection isArabic={isArabic} />
              </div>
            )}

            {/* Field 4: Activation Code (Student Register Mode Only) */}
            {role === 'STUDENT' && studentAuthMode === 'register' && (
              <div className="p-3 rounded-2xl bg-brand-blue/10 border border-brand-blue/30 space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="reg-activation" className="block text-xs font-bold text-brand-blue-dark flex items-center gap-1.5">
                    <KeyRound aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>{isArabic ? 'كود التفعيل (Activation Code)' : 'Activation Code'}</span>
                  </label>
                  <span className="text-[10px] text-slate-500 font-medium">
                    {isArabic ? 'إلزامي لتفعيل الحساب' : 'Required'}
                  </span>
                </div>
                <div className="relative">
                  <input
                    id="reg-activation"
                    type="text"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    required
                    value={activationCode}
                    onChange={(e) => setActivationCode(e.target.value.toUpperCase())}
                    placeholder="SSP-PRO-2026-XXXX"
                    className="w-full px-4 py-2.5 rounded-xl bg-surface border border-brand-blue/40 focus:border-brand-blue-dark text-slate-900 font-mono text-xs pl-10 rtl:pl-4 rtl:pr-10 uppercase tracking-wider"
                  />
                  <KeyRound aria-hidden="true" className="w-4 h-4 text-brand-blue-dark absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />
                </div>
                <p className="text-[11px] text-slate-500">
                  {isArabic 
                    ? 'أدخل كود الاشتراك الذي حصلت عليه لتفعيل خطتك الدراسية ومزامنة المناهج.' 
                    : 'Enter your voucher code to activate your syllabus and personalized schedule.'}
                </p>
              </div>
            )}

            {/* Submit Action Button */}
            <button
              type="submit"
              disabled={loading}
              className={`min-h-[44px] w-full px-3 py-2.5 rounded-xl font-bold text-xs text-white transition-all  active:scale-[0.99] flex items-center justify-center gap-2 mt-4 ${
                role === 'SUPER_ADMIN'
                  ? 'bg-brand-blue hover:bg-brand-blue-dark '
                  : 'bg-brand-blue hover:bg-brand-blue-dark '
              }`}
            >
              {loading ? (
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : role === 'SUPER_ADMIN' ? (
                <>
                  <ShieldCheck aria-hidden="true" className="w-4 h-4" />
                  <span>{isArabic ? 'دخول لوحة المشرف العام' : 'Sign In as Super Admin'}</span>
                </>
              ) : studentAuthMode === 'register' ? (
                <>
                  <KeyRound aria-hidden="true" className="w-4 h-4" />
                  <span>{isArabic ? 'تفعيل الكود والدخول للصفحة الرئيسية' : 'Activate Code & Enter Home Page'}</span>
                </>
              ) : (
                <>
                  <UserCheck aria-hidden="true" className="w-4 h-4" />
                  <span>{isArabic ? 'تسجيل الدخول إلى حسابي' : 'Sign In to My Account'}</span>
                </>
              )}
            </button>

            {/* ولي الأمر: بيدخل بكود الدعوة اللي وصله من ابنه، ويحدد كلمة مروره بنفسه */}
            {role === 'STUDENT' && studentAuthMode === 'signin' && onGoToParent && (
              <button
                type="button"
                onClick={onGoToParent}
                className="w-full min-h-[44px] rounded-xl border border-brand-blue/40 bg-brand-blue/5 hover:bg-brand-blue/10 text-brand-blue-dark text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Users aria-hidden="true" className="w-3.5 h-3.5" />
                <span>
                  {isArabic ? 'ولي أمر؟ عندك كود دعوة — ادخل من هنا' : 'A parent? Enter your invite code here'}
                </span>
              </button>
            )}
          </form>
          )}

          {/* الباقات للزائر في تسجيل الدخول (في التسجيل بتظهر قبل خانة الكود) */}
          {!(role === 'STUDENT' && studentAuthMode === 'register') && role === 'STUDENT' && (
            <div className="mt-5 pt-4 border-t border-slate-200/80 space-y-3" id="plans">
              <div>
                <h2 className="text-lg font-black text-slate-900">{isArabic ? 'الباقات' : 'Plans'}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  {isArabic ? 'اختار باقتك ومدتها، وابعت على smartstudyplanner641@gmail.com.' : 'Pick your plan and length, then email smartstudyplanner641@gmail.com.'}
                </p>
              </div>
              <PlansSection isArabic={isArabic} />
            </div>
          )}

</div>
      </div>

      {/* Forgot Password Workflow Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 layer-modal bg-slate-50/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            ref={forgotRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="forgot-password-title"
            className="panel max-w-md w-full rounded-3xl p-6 border border-slate-200 bg-slate-50 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="forgot-password-title" className="font-bold text-slate-900 text-base">
                {isArabic ? 'استعادة كلمة المرور المشفرة' : 'Secure Password Recovery'}
              </h2>
              <button
                onClick={() => setShowForgotModal(false)}
                aria-label={isArabic ? 'إغلاق' : 'Close'}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900"
              >
                ✕
              </button>
            </div>
            
            <p className="text-xs text-slate-500">
              {isArabic 
                ? 'لا نقوم بحفظ كلمات المرور بشكل مقروء نهائياً. أدخل بريدك الإلكتروني وسيصلك رابط مشفر أحادي الاستخدام.'
                : 'Passwords are never stored in plaintext. Enter your email to receive a single-use encrypted reset link.'}
            </p>

            <form onSubmit={handleForgotSubmit} className="space-y-3">
              <ContactField
                kind="email"
                id="forgot-email"
                label={isArabic ? 'البريد الإلكتروني' : 'Email'}
                value={forgotEmail}
                onChange={v => {
                  setForgotEmail(v);
                  if (badContact === 'email') setBadContact(null);
                }}
                forceError={badContact === 'email'}
                isArabic={isArabic}
                autoComplete="email"
                required
                placeholder="name@example.com"
              />
              {forgotSent ? (
                <div role="status" className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs flex items-center gap-2">
                  <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
                  <span>{isArabic ? 'تم إرسال رابط إعادة الضبط لبريدك الإلكتروني بنجاح!' : 'Encrypted reset token dispatched to your email!'}</span>
                </div>
              ) : (
                <button
                  type="submit"
                  className="min-h-[44px] w-full py-2.5 rounded-xl font-bold text-xs bg-brand-blue text-white border border-brand-blue hover:bg-brand-blue-dark"
                >
                  {isArabic ? 'إرسال رابط إعادة الضبط' : 'Send Encrypted Reset Link'}
                </button>
              )}
            </form>
          </div>
        </div>
      )}

      </div>

      {/* Footer */}
      <footer className="order-3 flex w-full flex-col items-center gap-1 pt-1 pb-2 lg:mt-6 lg:flex-row lg:justify-between lg:pb-0">
        <span className="text-xs text-slate-600">SSP</span>
        <span className="hidden lg:inline text-xs text-slate-600">
          {isArabic ? 'مخطط الدراسة' : 'SSP'}
        </span>
      </footer>
      </div>
      </section>
    </main>
      </div>

    </div>
  );
};

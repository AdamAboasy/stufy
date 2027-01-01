import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, GraduationCap, KeyRound, Mail, Phone, User } from 'lucide-react';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import { QUESTION_ERRORS, finalizePath, firstMissingQuestion, sanitizePath, type PathDraft } from '../../data/academicPath';
import { PathQuestions } from '../student/PathQuestions';
import { PlansSection } from '../plans/PlansSection';
import { formatHours, hoursHint, STUDY_HOUR_OPTIONS } from '../../lib/studyHours';
import { monthLabel, priceFor } from '../../lib/pricing';
import { PLAN_CATALOG, TRIAL_DAYS, planDisplayName } from '../../lib/plans';
import { ERROR_TEXT, cleanActivationCode, cleanPhone, emptyDraft, firstStepError, parseRegStep, type RegStep, type RegistrationDraft } from '../../lib/registration';
import { ContactField } from '../ui/ContactField';
import { contactError, emailIssue, phoneIssue } from '../../lib/contact';
import { track } from '../../lib/analytics';
import { setWizardOpen } from '../../lib/uiFlags';
import { passwordIssue } from '../../lib/passwordPolicy';
import { preloadCaptcha } from '../../lib/recaptcha';
import type { AcademicPath, Gender, SubscriptionPlan } from '../../types';

export interface RegistrationPayload {
  nameAr: string;
  nameEn: string;
  gender: Gender;
  phone: string;
  email: string;
  password: string;
  stage: string;
  academicPath: AcademicPath;
  hours: number;
  plan: SubscriptionPlan;
  months: number;
  price: number;
  /** كود التفعيل لو الطالب كتبه في آخر خطوة — فاضي = تجربة ٣ أيام */
  activationCode?: string;
}

interface Props {
  isArabic: boolean;
  /** codeRejected: الكود اللي الطالب كتبه مش صالح ⇒ نعرض له «كمّل من غير كود» */
  onSubmit: (p: RegistrationPayload) => Promise<{ success: boolean; error?: string; codeRejected?: boolean }>;
}

const INPUT = 'w-full px-4 py-2.5 rounded-xl bg-slate-50/90 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs';
const BTN_MAIN = 'min-h-[44px] flex-1 px-3 py-2.5 rounded-lg font-bold text-xs text-white bg-brand-blue hover:bg-brand-blue-dark inline-flex items-center justify-center gap-2 disabled:opacity-60';
const BTN_BACK = 'min-h-[44px] px-4 py-2.5 rounded-xl font-bold text-xs text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 inline-flex items-center justify-center gap-2';

const SAVE_KEY = 'ssp.signup.draft';

/** الخطوة اللي في الرابط، لو موجودة وصالحة: عشان اللينك المباشر يفتح على خطوته */
const stepFromUrl = (): RegStep | null => {
  try {
    return parseRegStep(new URLSearchParams(window.location.search).get('step'));
  } catch {
    return null;
  }
};

const KNOWN_STAGE = (id?: string) => !!id && ACADEMIC_STAGES.some(s => s.id === id);

/**
 * الخطوة اللي نرجع لها فعلاً.
 *
 * المسودة ممكن تكون ناقصة أو قديمة أو مكتوبة غلط (تخزين اتقطع، أو شكل قديم)،
 * فمش بنرجع لخطوة محتاجة بيانات مش موجودة: بننزل لأقرب خطوة ليها معنى.
 */
const restoreStep = (rawStep: unknown, draft?: Partial<RegistrationDraft>, path?: PathDraft): RegStep => {
  // لينك مباشر فيه الخطوة: بنحترمها، بس بعد نفس شروط الاسترجاع تحت
  const url = stepFromUrl();
  const asked: RegStep = url ?? parseRegStep(rawStep) ?? 1;
  if (asked >= 2 && !KNOWN_STAGE(draft?.stage)) return 1;
  if (asked >= 3 && !finalizePath(draft?.stage, path || {})) return 2;
  // الباقة آخر خطوة: مفيش باقة في المسودة ⇒ الخطوة اللي قبلها
  if (asked >= 4 && !draft?.plan) return 3;
  return asked;
};

/** المسودة المحفوظة: الخطوة والإجابات، من غير كلمة المرور */
const savedDraft = (): { step?: RegStep; d?: Partial<RegistrationDraft>; path?: PathDraft } => {
  try {
    const raw = sessionStorage.getItem(SAVE_KEY);
    const saved = raw ? JSON.parse(raw) : {};
    if (saved?.d) {
      delete saved.d.password;
      delete saved.d.password2;
    }
    return saved || {};
  } catch {
    return {};
  }
};

export const RegistrationWizard: React.FC<Props> = ({ isArabic, onSubmit }) => {
  const saved = React.useMemo(savedDraft, []);
  // أول رسم دايمًا من الخطوة الأولى، والاسترجاع بيحصل بعد كده قبل الرسم نفسه.
  // السبب: رسم خطوة متأخرة من أول مرة بيخلي شجرة المكوّنات تتغيّر تحت React
  // في نفس اللحظة، وده اللي بيطلع React #310 (hooks أكتر من الرسم اللي فات).
  const [step, setStep] = useState<RegStep>(1);
  const [d, setD] = useState<RegistrationDraft>(() => ({ ...emptyDraft(), ...(saved.d || {}), password: '', password2: '' }));
  const [path, setPath] = useState<PathDraft>(() => saved.path || {});
  const [error, setError] = useState<string | null>(null);
  /** خانة (إيميل/تليفون) اتأكدنا منها إنها غلط — الخطأ يظهر على طول */
  const [badContact, setBadContact] = useState<'email' | 'phone' | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  /** الكود اللي الطالب كتبه اترفض ⇒ نعرض له زر «كمّل من غير كود» */
  const [codeRejected, setCodeRejected] = useState(false);
  const started = React.useRef(false);
  const errorRef = React.useRef<HTMLDivElement | null>(null);

  // الرسالة بتتعرض فوق الفورم؛ لو الطالب نازل لآخر الصفحة (زرار التسجيل) كان بيشوف
  // الزرار بيلف ويرجع من غير سبب. بنجيب الرسالة في وسط الشاشة أول ما تظهر.
  useEffect(() => {
    if (!error) return;
    errorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [error]);

  /** كل رسالة خطأ بقت تمر من هنا، فالقياس ما بيفوتش حالة */
  const fail = (message: string, kind: string) => {
    setError(message);
    if (kind === 'email' || kind === 'phone') setBadContact(kind);
    void track('signup_error', { step, kind });
  };

  useEffect(() => preloadCaptcha(), []);

  // استرجاع الخطوة بعد أول تركيب: نفس عدد الـhooks في كل رسم، ومفيش وميض
  // لأن useLayoutEffect بيشتغل قبل ما المتصفح يرسم.
  const restored = React.useRef(false);
  React.useLayoutEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const target = restoreStep(saved.step, saved.d, saved.path);
    if (target !== 1) setStep(target);
  }, [saved]);

  const set = (patch: Partial<RegistrationDraft>) => setD(prev => ({ ...prev, ...patch }));
  const Next = isArabic ? ArrowLeft : ArrowRight;
  const Prev = isArabic ? ArrowRight : ArrowLeft;

  // المسودة والخطوة بيفضلوا في sessionStorage، فالريفريش مش بيرجّعه لأول خطوة.
  // كلمة المرور مش بتتخزّن، فالطالب بيكتبها تاني لو ريفريش على خطوة الباقة.
  useEffect(() => {
    try {
      const rest: Partial<RegistrationDraft> = { ...d };
      delete rest.password;
      delete rest.password2;
      sessionStorage.setItem(SAVE_KEY, JSON.stringify({ step, d: rest, path }));
    } catch {
      /* التخزين مقفول في بعض المتصفحات، والشاشة بتشتغل عادي */
    }
  }, [step, d, path]);

  // شريط «ثبّت التطبيق» بيتأجّل لحد ما الطالب يخلص التسجيل
  useEffect(() => {
    setWizardOpen(true);
    return () => setWizardOpen(false);
  }, []);

  const go = (to: RegStep) => {
    setError(null);
    setStep(to);
    // الرابط بيشيل الخطوة، فاللينك يفتح على نفس المكان
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('step', String(to));
      window.history.replaceState(null, '', url.toString());
    } catch {
      /* ignore */
    }
    void track('signup_step', { step: to, lang: isArabic ? 'ar' : 'en' });
    window.scrollTo?.({ top: 0 });
  };

  /**
   * إرسال الطلب فعلاً. الكود بيتبعت زي ما هو (أو فاضي = تجربة)، والتحقق الحقيقي
   * من الكود بيحصل في `handleRegisterPending` **قبل** إنشاء الحساب.
   */
  const submit = async (activationCode: string, planOverride?: SubscriptionPlan) => {
    setError(null);
    const plan = planOverride || (d.plan as SubscriptionPlan);
    const academicPath = finalizePath(d.stage, path);
    if (!academicPath) {
      setStep(1);
      return;
    }
    setBusy(true);
    let res: { success: boolean; error?: string; codeRejected?: boolean };
    try {
      res = await onSubmit({
        nameAr: d.nameAr.trim(),
        nameEn: d.nameEn.trim(),
        gender: d.gender as Gender,
        phone: cleanPhone(d.phone),
        email: d.email.trim().toLowerCase(),
        password: d.password,
        stage: d.stage,
        academicPath,
        hours: d.hours,
        plan,
        months: d.months,
        price: priceFor(plan, d.months) ?? 0,
        activationCode
      });
    } catch {
      // الشبكة وقعت أو الخادم مش بيرد: الطالب لازم يشوف ده ويقدر يعيد، مش يقعد مستني
      setBusy(false);
      fail(isArabic ? 'الاتصال اتقطع قبل ما نكمّل التسجيل. جرّب تاني.' : 'The connection dropped before signup finished. Try again.', 'network');
      return;
    }
    setBusy(false);
    if (res.success) {
      // الحساب اتعمل: المسودة خلصت، ومش عايزين خطوة قديمة تفضل معلّقة
      try {
        sessionStorage.removeItem(SAVE_KEY);
      } catch {
        /* ignore */
      }
      // الرابط كان بيفضل /register?step=4 بعد النجاح، فأي ريفريش كان بيرجّع
      // المعالج تاني بدل ما يفتح حساب الطالب. بننضّفه من غير ما نعمل reload.
      try {
        const url = new URL(window.location.href);
        if (url.pathname === '/register' || url.searchParams.has('step')) {
          window.history.replaceState(null, '', '/');
        }
      } catch {
        /* ignore */
      }
      return;
    }
    // الكود اترفض ⇒ الكود مش بيمنع التجربة: بنعرض زر «كمّل من غير كود»
    setCodeRejected(!!res.codeRejected);
    fail(res.error || (isArabic ? 'تعذّر إنشاء الحساب.' : 'Could not create the account.'), res.codeRejected ? 'code' : 'submit');
  };

  /**
   * الباقة الافتراضية لو الطالب دوس «ابدأ تجربة» من غير ما يختار: الأقل سعرًا
   * (المجاني لو متاح). قبل كده كان بيطلع أليرت «اختار باقة.» والفورم واقف،
   * رغم إن النص بيقول «مفيش دفع هنا» — طالب جديد كان بيتلخبط ويقفل.
   */
  const defaultPlan = (): SubscriptionPlan => {
    const free = PLAN_CATALOG.find(p => p.id === 'Free');
    if (free) return 'Free';
    const cheapest = [...PLAN_CATALOG].sort(
      (a, b) => (priceFor(a.id, 3) ?? 0) - (priceFor(b.id, 3) ?? 0)
    )[0];
    return (cheapest?.id as SubscriptionPlan) || 'Basic';
  };

  const next = async () => {
    setError(null);
    // خطوة الباقة: لو مفيش باقة مختارة بنختارها له بدل ما نوقفه
    if (step === 4 && !d.plan) {
      const picked = defaultPlan();
      set({ plan: picked, months: d.months || 3 });
      await submit(cleanActivationCode(d.activationCode), picked);
      return;
    }
    const e = firstStepError(step, d);
    if (e) {
      // الإيميل/التليفون: نوريه سبب الرفض بالظبط (غلط نطاق؟ رقم ناقص؟)
      if (e === 'phone') {
        fail(contactError(phoneIssue(d.phone), 'phone', isArabic, d.phone).text, e);
        return;
      }
      if (e === 'email') {
        fail(contactError(emailIssue(d.email), 'email', isArabic, d.email).text, e);
        return;
      }
      fail(isArabic ? ERROR_TEXT[e].ar : ERROR_TEXT[e].en, e);
      return;
    }
    if (step === 1) {
      const missing = firstMissingQuestion(d.stage, path);
      if (missing || !finalizePath(d.stage, path)) {
        const m = QUESTION_ERRORS[missing || 'languageTrack'];
        fail(isArabic ? m.ar : m.en, missing || 'path');
        return;
      }
    }
    if (step === 4) {
      // كلمة المرور مش بتتخزّن في المسودة: بعد ريفريش على خطوة الباقة بنرجّعه
      // لخطوة البيانات بدل ما نبعت طلب من غير كلمة مرور
      const issue = passwordIssue(d.password);
      if (issue) {
        go(3);
        fail(isArabic ? 'اكتب كلمة المرور تاني بعد تحديث الصفحة، وبعدها اختار الباقة.' : 'Enter your password again after the page refresh, then pick your plan.', issue);
        return;
      }
      await submit(cleanActivationCode(d.activationCode));
      return;
    }
    go((step + 1) as RegStep);
  };

  const selectedPrice = d.plan ? priceFor(d.plan as SubscriptionPlan, d.months) ?? 0 : 0;

  const titles = isArabic
    ? ['المرحلة والمسار', 'ساعات المذاكرة', 'بياناتك', 'الباقة والكود']
    : ['Stage & path', 'Study hours', 'Your details', 'Plan & code'];

  const markStarted = () => {
    if (started.current) return;
    started.current = true;
    void track('signup_start', { lang: isArabic ? 'ar' : 'en' });
  };

  return (
    <div className="space-y-4" onClick={markStarted} onKeyDown={markStarted}>
      {/* progress */}
      <div>
        <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 mb-1.5">
          <span role="status">{isArabic ? `الخطوة ${step} من 4: ${titles[step - 1]}` : `Step ${step} of 4: ${titles[step - 1]}`}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4].map(n => (
            <div key={n} className={`h-1.5 rounded-full ${n <= step ? 'bg-brand-blue' : 'bg-slate-200'}`} />
          ))}
        </div>
      </div>

      {error && (
        <div ref={errorRef} role="alert" className="p-3 rounded-xl bg-red-50 border border-red-300/60 text-red-800 text-xs leading-relaxed scroll-mt-24">
          {error}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3.5">
          <div>
            <label htmlFor="reg-stage" className="block text-xs font-semibold text-slate-600 mb-1">
              {isArabic ? 'المرحلة الدراسية' : 'Academic stage'}
            </label>
            <div className="relative">
              <select
                id="reg-stage"
                value={d.stage}
                onChange={e => {
                  set({ stage: e.target.value });
                  setPath(prev => sanitizePath(e.target.value, prev));
                }}
                className={`${INPUT} appearance-none pl-10 rtl:pl-4 rtl:pr-10`}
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
          {d.stage && (
            <div className="p-3 rounded-2xl bg-slate-50/60 border border-slate-200">
              {(d.stage === 'sec-2' || d.stage === 'sec-3') && (
                <p className="mb-2.5 text-[11px] leading-relaxed text-slate-600">
                  {isArabic
                    ? 'البكالوريا نظام دراسي جوه تانية وتالتة ثانوي، مش مرحلة لوحدها، فبتختارها هنا في نفس الخطوة.'
                    : 'Baccalaureate is a study system inside second and third secondary, not a stage of its own, so you pick it here in the same step.'}
                </p>
              )}
              <PathQuestions stageId={d.stage} value={path} onChange={setPath} isArabic={isArabic} />
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="p-3 rounded-2xl bg-slate-50/60 border border-slate-200">
          <p className="text-sm font-bold text-slate-900 mb-1">{isArabic ? 'هتذاكر كام ساعة في اليوم؟' : 'How many hours will you study per day?'}</p>
          <p className="text-xs text-slate-500 mb-3">
            {isArabic ? 'من ساعة لعشر ساعات. اختار رقم تقدر تلتزم بيه، وتقدر تغيّره بعدين.' : 'From 1 to 10 hours. Pick a number you can keep; you can change it later.'}
          </p>
          <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label={isArabic ? 'ساعات المذاكرة اليومية' : 'Daily study hours'}>
            {STUDY_HOUR_OPTIONS.map(h => (
              <button
                key={h}
                type="button"
                role="radio"
                aria-checked={d.hours === h}
                onClick={() => set({ hours: h })}
                className={`min-h-[44px] rounded-xl text-sm font-black border transition-colors ${
                  d.hours === h ? 'bg-brand-blue text-white border-brand-blue' : 'bg-slate-50 text-slate-700 border-slate-300 hover:border-slate-500'
                }`}
              >
                {h}
              </button>
            ))}
          </div>
          {d.hours > 0 && (
            <p className="text-xs text-emerald-700 mt-3">
              <b>{formatHours(d.hours, isArabic)}</b>, {hoursHint(d.hours, isArabic)}
            </p>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3.5">
          <div>
            <label htmlFor="reg-name-ar" className="block text-xs font-semibold text-slate-600 mb-1">{isArabic ? 'الاسم بالعربي' : 'Name in Arabic'}</label>
            <div className="relative">
              <input id="reg-name-ar" type="text" autoComplete="name" dir="rtl" value={d.nameAr} onChange={e => set({ nameAr: e.target.value })} placeholder="يوسف أحمد منصور" className={`${INPUT} pl-10 rtl:pl-4 rtl:pr-10`} />
              <User aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />
            </div>
          </div>
          <div>
            <label htmlFor="reg-name-en" className="block text-xs font-semibold text-slate-600 mb-1">{isArabic ? 'الاسم بالإنجليزي' : 'Name in English'}</label>
            <div className="relative">
              <input id="reg-name-en" type="text" dir="ltr" value={d.nameEn} onChange={e => set({ nameEn: e.target.value })} placeholder="Youssef Ahmed Mansour" className={`${INPUT} pl-10 rtl:pl-4 rtl:pr-10`} />
              <User aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />
            </div>
          </div>
          <div>
            <span id="reg-gender-label" className="block text-xs font-semibold text-slate-600 mb-1">{isArabic ? 'الجنس' : 'Gender'}</span>
            <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="reg-gender-label">
              {(['male', 'female'] as const).map(g => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={d.gender === g}
                  onClick={() => set({ gender: g })}
                  className={`min-h-[44px] py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                    d.gender === g ? 'bg-brand-blue/20 text-brand-blue-dark border-brand-blue/50' : 'bg-slate-50/90 text-slate-500 border-slate-300'
                  }`}
                >
                  {g === 'male' ? (isArabic ? '👦 ذكر' : '👦 Male') : isArabic ? '👧 أنثى' : '👧 Female'}
                </button>
              ))}
            </div>
          </div>
          <ContactField
            kind="phone"
            id="reg-phone"
            label={isArabic ? 'رقم التليفون' : 'Phone number'}
            value={d.phone}
            onChange={v => {
              set({ phone: v });
              if (badContact === 'phone') setBadContact(null);
            }}
            forceError={badContact === 'phone'}
            isArabic={isArabic}
            autoComplete="tel"
            placeholder="01012345678"
            inputClassName="bg-slate-50/90 font-mono"
            icon={<Phone aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />}
          />
          <ContactField
            kind="email"
            id="reg-email"
            label={isArabic ? 'البريد الإلكتروني' : 'Email'}
            value={d.email}
            onChange={v => {
              set({ email: v });
              if (badContact === 'email') setBadContact(null);
            }}
            forceError={badContact === 'email'}
            isArabic={isArabic}
            autoComplete="email"
            placeholder="name@example.com"
            inputClassName="bg-slate-50/90"
            icon={<Mail aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />}
          />
          <div>
            <label htmlFor="reg-pw" className="block text-xs font-semibold text-slate-600 mb-1">{isArabic ? 'كلمة المرور (للدخول بيها بعدين)' : 'Password (to sign in later)'}</label>
            <div className="relative">
              <input id="reg-pw" type={showPw ? 'text' : 'password'} autoComplete="new-password" dir="ltr" value={d.password} onChange={e => set({ password: e.target.value })} className={`${INPUT} pr-12`} />
              <button
                type="button"
                onClick={() => setShowPw(v => !v)}
                aria-label={showPw ? (isArabic ? 'إخفاء كلمة المرور' : 'Hide password') : isArabic ? 'إظهار كلمة المرور' : 'Show password'}
                className="absolute top-1/2 -translate-y-1/2 right-0.5 w-11 h-11 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900"
              >
                {showPw ? <EyeOff aria-hidden="true" className="w-4 h-4" /> : <Eye aria-hidden="true" className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="reg-pw2" className="block text-xs font-semibold text-slate-600 mb-1">{isArabic ? 'تأكيد كلمة المرور' : 'Confirm password'}</label>
            <input id="reg-pw2" type={showPw ? 'text' : 'password'} autoComplete="new-password" dir="ltr" value={d.password2} onChange={e => set({ password2: e.target.value })} className={INPUT} />
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {isArabic
              ? `بعد ما تكمّل هتختار الباقة في الخطوة الأخيرة، وهناك تقدر تكتب كود التفعيل لو معاك. من غير كود تجربتك ${TRIAL_DAYS} يوم تبدأ على طول. محمي بـ Google reCAPTCHA.`
              : `Next you pick your plan on the last step, where you can also enter an activation code if you have one. Without a code your ${TRIAL_DAYS}-day trial starts right away. Protected by Google reCAPTCHA.`}
          </p>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500 leading-relaxed">
            {isArabic
              ? `آخر خطوة: اختار الباقة والمدة، مفيش دفع هنا. معاك كود تفعيل؟ اكتبه تحت وهيتفعّل على طول. مش معاك؟ سيب الخانة فاضية وهتبدأ تجربة ${TRIAL_DAYS} يوم على الباقة اللي اخترتها.`
              : `Last step: pick a plan and a length, nothing is charged here. Have an activation code? Enter it below and it activates right away. No code? Leave it empty and your ${TRIAL_DAYS}-day trial starts on the plan you picked.`}
          </p>
          <PlansSection
            isArabic={isArabic}
            selected={d.plan ? { plan: d.plan, months: d.months } : null}
            onSelect={(plan, months) => set({ plan, months })}
          />
          {d.plan && (
            <p className="text-xs font-bold text-brand-blue-dark">
              {isArabic
                ? `اخترت: ${planDisplayName(d.plan, true)}${selectedPrice ? `، ${monthLabel(d.months, true)}، ${selectedPrice} جنيه` : '، مجانًا'}`
                : `Selected: ${planDisplayName(d.plan, false)}${selectedPrice ? `, ${monthLabel(d.months, false)}, ${selectedPrice} EGP` : ', free'}`}
            </p>
          )}

          {/* كود التفعيل في نفس صفحة الباقة: اختياري، ومش شرط للتسجيل */}
          <div className="p-3 rounded-2xl bg-slate-50/60 border border-slate-200 space-y-2">
            <label htmlFor="reg-code" className="block text-xs font-semibold text-slate-600">
              {isArabic ? 'كود التفعيل (اختياري)' : 'Activation code (optional)'}
            </label>
            <div className="relative">
              <input
                id="reg-code"
                type="text"
                dir="ltr"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={d.activationCode}
                onChange={e => {
                  set({ activationCode: e.target.value.toUpperCase() });
                  setCodeRejected(false);
                }}
                placeholder="SSP-XXXX-XXXX"
                className={`${INPUT} font-mono tracking-wider pl-10 rtl:pl-4 rtl:pr-10`}
              />
              <KeyRound aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {isArabic
                ? `الكود بيفعّل الباقة المكتوبة عليه هو، مش اللي اخترتها فوق. لو الكود مش صح، الحساب مش هيتعمل وتقدر تكمّل بتجربة ${TRIAL_DAYS} يوم من غير كود.`
                : `A code activates the plan written on it, not the one you picked above. If the code is not valid, no account is created and you can still continue on the ${TRIAL_DAYS}-day trial without a code.`}
            </p>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        {step > 1 && (
          <button type="button" onClick={() => go((step - 1) as RegStep)} disabled={busy} className={BTN_BACK}>
            <Prev aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'رجوع' : 'Back'}
          </button>
        )}
        <button type="button" onClick={next} disabled={busy} className={BTN_MAIN}>
          {busy ? (
            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : step === 4 ? (
            <>
              <Check aria-hidden="true" className="w-4 h-4" />
              {cleanActivationCode(d.activationCode)
                ? isArabic
                  ? 'فعّل الكود وابدأ'
                  : 'Activate code & start'
                : isArabic
                ? `ابدأ تجربة ${TRIAL_DAYS} يوم`
                : `Start ${TRIAL_DAYS}-day trial`}
            </>
          ) : (
            <>
              {isArabic ? 'استكمال' : 'Continue'}
              <Next aria-hidden="true" className="w-4 h-4" />
            </>
          )}
        </button>
      </div>

      {/* الكود اترفض: التجربة مش مربوطة بالكود، فالطريق ده مفتوح على طول */}
      {step === 4 && codeRejected && !busy && (
        <button
          type="button"
          onClick={() => {
            set({ activationCode: '' });
            setCodeRejected(false);
            void submit('');
          }}
          className={`${BTN_BACK} w-full`}
        >
          {isArabic ? `كمّل بتجربة ${TRIAL_DAYS} يوم من غير الكود` : `Continue on the ${TRIAL_DAYS}-day trial without the code`}
        </button>
      )}
    </div>
  );
};

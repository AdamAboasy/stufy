import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, ListChecks, MinusCircle, X } from 'lucide-react';
import type { GeneratedPlan, Student } from '../../types';
import {
  buildOnboardingChecklist,
  emptyOnboardingDismissState,
  onboardingDismissKey,
  parseOnboardingDismissState,
  serializeOnboardingDismissState,
  type OnboardingAction,
  type OnboardingDismissState,
  type OnboardingStep
} from '../../lib/onboardingChecklist';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const readDismiss = (studentId: string | undefined): OnboardingDismissState => {
  const key = onboardingDismissKey(studentId);
  if (!key) return emptyOnboardingDismissState();
  try {
    return parseOnboardingDismissState(window.localStorage.getItem(key));
  } catch {
    return emptyOnboardingDismissState();
  }
};

const isStandalone = (): boolean =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

const stateLabel = (step: OnboardingStep, ar: boolean): string =>
  step.state === 'done'
    ? ar
      ? 'خلصت'
      : 'Done'
    : step.state === 'skipped'
      ? ar
        ? 'أجّلتها'
        : 'Postponed'
      : step.state === 'not-needed'
        ? ar
          ? 'مش محتاجها دلوقتي'
          : 'Not needed now'
        : ar
          ? 'لسه'
          : 'Still to do';

export interface OnboardingChecklistCardProps {
  student: Student;
  plan: GeneratedPlan | null;
  today: string;
  isArabic: boolean;
  /** تقارير ولي الأمر مشمولة في الباقة؟ من غيرها مفيش خطوة ولي أمر */
  guardianInPlan: boolean;
  /** أفعال بتودي لتابات ومسارات موجودة أصلاً في اللوحة */
  onAction?: (action: Exclude<OnboardingAction, 'install'>) => void;
}

/**
 * كارت قائمة إكمال البداية على شاشة النهاردة: بيظهر لحد ما الخطوات
 * تكمل أو الطالب يخفيه على الجهاز ده. كل خطوة من حالة حقيقية، وزرارها
 * بيودي للمسار الموجود أصلاً (إعداد الخطة، جلسات النهاردة، كارت تحديد
 * المستوى، الأسئلة، الإعدادات، أو تثبيت المتصفح). مفيش درجات هنا.
 */
export const OnboardingChecklistCard: React.FC<OnboardingChecklistCardProps> = ({
  student,
  plan,
  today,
  isArabic,
  guardianInPlan,
  onAction
}) => {
  const [dismiss, setDismiss] = useState<OnboardingDismissState>(() => readDismiss(student.id));
  const [notice, setNotice] = useState('');
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);

  // طالب تاني على نفس الجهاز: حالة الإخفاء بتتبدل في نفس الـrender،
  // مش في effect بعده، عشان إخفاء الطالب اللي قبله ما يخفيش قائمة غيره
  const [dismissStudentId, setDismissStudentId] = useState(student.id);
  if (dismissStudentId !== student.id) {
    setDismissStudentId(student.id);
    setDismiss(readDismiss(student.id));
    setNotice('');
  }

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const checklist = buildOnboardingChecklist({
    sessions: plan?.sessions ?? null,
    placement: student.placementDiagnostic,
    quizResults: student.quizResults,
    guardianInPlan,
    parentInvite: student.parentInvite,
    installPromptAvailable: Boolean(installEvent),
    appInstalled: installed,
    reminder: student.reminder,
    dismissed: Boolean(dismiss.dismissedAt),
    startedOn: plan?.startDate || student.registrationDate,
    today
  });

  if (!checklist.visible) {
    // الإخفاء نجح في الذاكرة بس التخزين مقفول: بنقول كده بدل ما نختفي ساكتين
    return notice ? (
      <p role="status" className="rounded-2xl border border-amber-300/50 bg-amber-50/50 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
        {notice}
      </p>
    ) : null;
  }

  const hide = () => {
    const next = { version: 1 as const, dismissedAt: new Date().toISOString() };
    setDismiss(next);
    const key = onboardingDismissKey(student.id);
    let saved = false;
    if (key) {
      try {
        window.localStorage.setItem(key, serializeOnboardingDismissState(next));
        saved = true;
      } catch {
        saved = false;
      }
    }
    if (!saved) {
      setNotice(
        isArabic
          ? 'التخزين على الجهاز مش متاح دلوقتي، فالقائمة هترجع لما تفتح الصفحة تاني.'
          : 'Storage on this device is unavailable right now, so the list will return when you reopen the page.'
      );
    }
  };

  const install = async () => {
    if (!installEvent) return;
    // prompt() بيرمي لو الحدث اتستخدم قبل كده: ما نسيبش الزرار ميت
    await installEvent.prompt().catch(() => undefined);
    const choice = await installEvent.userChoice.catch(() => null);
    setInstallEvent(null);
    if (choice?.outcome === 'accepted') setInstalled(true);
  };

  const runAction = (step: OnboardingStep) => {
    if (step.action === 'install') {
      void install();
      return;
    }
    onAction?.(step.action);
  };

  const guidance = checklist.nextStep
    ? checklist.phase === 'setup'
      ? isArabic
        ? 'نبدأ بالخطة، وبعدها كل خطوة هتتقدم من شغلك الحقيقي.'
        : 'Start with the plan, then each step moves from your real work.'
      : checklist.firstWeekDay !== null
        ? isArabic
          ? `إنت في اليوم ${checklist.firstWeekDay} من أول أسبوع. الخطوة الجاية: ${checklist.nextStep.labelAr}.`
          : `You are on day ${checklist.firstWeekDay} of your first week. Next step: ${checklist.nextStep.labelEn}.`
        : isArabic
          ? `الخطوة الجاية: ${checklist.nextStep.labelAr}.`
          : `Next step: ${checklist.nextStep.labelEn}.`
    : '';

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="onboarding-checklist-title"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
          <ListChecks aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="onboarding-checklist-title" className="text-sm font-bold text-slate-900">
              {isArabic ? 'كمّل بداية حسابك' : 'Finish setting up'}
            </h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
              {isArabic
                ? `${checklist.resolvedCount} من ${checklist.totalCount} · ${checklist.percent}%`
                : `${checklist.resolvedCount} of ${checklist.totalCount} · ${checklist.percent}%`}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{guidance}</p>
        </div>
        <button
          type="button"
          onClick={hide}
          aria-label={isArabic ? 'إخفاء قائمة إكمال البداية على الجهاز ده' : 'Hide the setup list on this device'}
          className="shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

      <div
        className="h-2 rounded-full bg-slate-100 overflow-hidden"
        role="progressbar"
        aria-label={isArabic ? 'تقدم إكمال البداية' : 'Setup progress'}
        aria-valuemin={0}
        aria-valuemax={checklist.totalCount}
        aria-valuenow={checklist.resolvedCount}
        aria-valuetext={
          isArabic
            ? `${checklist.resolvedCount} من ${checklist.totalCount}`
            : `${checklist.resolvedCount} of ${checklist.totalCount}`
        }
      >
        <div
          className="h-full rounded-full bg-brand-blue"
          style={{ width: `${checklist.percent}%` }}
        />
      </div>

      <ul className="space-y-2">
        {checklist.steps.map(step => {
          const isNext = checklist.nextStep?.id === step.id;
          const canAct = !step.resolved && (step.action === 'install' ? Boolean(installEvent) : Boolean(onAction));
          return (
            <li
              key={step.id}
              className={`rounded-2xl border p-3 ${
                isNext ? 'border-brand-blue/40 bg-brand-blue/5' : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {step.state === 'done' ? (
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 w-5 h-5 shrink-0 text-emerald-600" />
                ) : step.resolved ? (
                  <MinusCircle aria-hidden="true" className="mt-0.5 w-5 h-5 shrink-0 text-slate-400" />
                ) : (
                  <Circle aria-hidden="true" className="mt-0.5 w-5 h-5 shrink-0 text-slate-300" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs sm:text-sm font-bold ${
                        step.state === 'done' ? 'text-slate-500 line-through' : 'text-slate-900'
                      }`}
                    >
                      {isArabic ? step.labelAr : step.labelEn}
                    </span>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-slate-600 border border-slate-200">
                      {stateLabel(step, isArabic)}
                    </span>
                    {isNext && (
                      <span className="rounded-full bg-brand-blue px-2 py-0.5 text-[10px] font-bold text-white">
                        {isArabic ? 'الخطوة الجاية' : 'Next step'}
                      </span>
                    )}
                  </div>
                  {!step.resolved && (
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                      {isArabic ? step.hintAr : step.hintEn}
                    </p>
                  )}
                  {canAct && (
                    <button
                      type="button"
                      onClick={() => runAction(step)}
                      className={`mt-2 inline-flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-xs font-bold ${
                        isNext
                          ? 'bg-brand-blue text-white hover:bg-brand-blue-dark'
                          : 'border border-brand-blue/40 bg-surface text-brand-blue-dark hover:bg-brand-blue/10'
                      }`}
                    >
                      {isArabic ? step.actionLabelAr : step.actionLabelEn}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <p className="text-[11px] leading-relaxed text-slate-500">
        {isArabic
          ? 'القائمة بتتقدم من شغلك المسجل بس، وبتختفي لما تكمل. لو أخفيتها مش هتظهر تاني على الجهاز ده.'
          : 'The list moves only from your recorded work and disappears when complete. Hiding it keeps it hidden on this device.'}
      </p>
    </section>
  );
};

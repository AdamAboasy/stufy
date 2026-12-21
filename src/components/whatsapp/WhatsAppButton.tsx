import React from 'react';
import { Mail } from 'lucide-react';
import { SUPPORT_EMAIL } from '../../lib/plans.ts';

interface WhatsAppButtonProps {
  isArabic?: boolean;
  variant?: 'prominent' | 'floating' | 'banner' | 'pill';
  customClass?: string;
}

export const WhatsAppButton: React.FC<WhatsAppButtonProps> = ({
  isArabic = true,
  variant = 'prominent',
  customClass = ''
}) => {
  const prefilledText = isArabic
    ? 'مرحباً، أود الاستفسار والحصول على كود تفعيل لتطبيق SSP'
    : 'Hello, I would like to get an activation code for SSP';

  const supportUrl = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(isArabic ? 'كود تفعيل SSP' : 'SSP activation code')}&body=${encodeURIComponent(prefilledText)}`;

  const MailIcon = ({ className = 'w-6 h-6' }: { className?: string }) => (
    <Mail aria-hidden="true" className={className} strokeWidth={2} />
  );

  if (variant === 'pill') {
    return (
      <a
        href={supportUrl}
        className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-full font-bold text-sm text-white bg-brand-blue hover:bg-brand-blue-dark transition-all duration-300  active:scale-95 ${customClass}`}
      >
        <MailIcon className="w-5 h-5" />
        <span>{isArabic ? 'معندكش كود؟ راسلنا على الإيميل' : "Don't have an activation code? Email us"}</span>
      </a>
    );
  }

  if (variant === 'banner') {
    return (
      <div className={`p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4  ${customClass}`}>
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-brand-blue flex items-center justify-center text-white shadow-md shrink-0">
            <MailIcon className="w-7 h-7" />
          </div>
          <div>
            <h4 className="font-bold text-slate-900 text-base">
              {isArabic ? 'معندكش كود تفعيل؟' : "Don't have an activation code?"}
            </h4>
            <p className="text-xs text-slate-600 mt-0.5">
              {isArabic 
                ? 'فريق الدعم متاح 24/7 عبر الإيميل لتسليمك كود التفعيل فوراً وتفعيل باقتك'
                : 'Our support team is online 24/7 by email to issue your activation code instantly.'}
            </p>
          </div>
        </div>

        <a
          href={supportUrl}
          className="inline-flex min-h-[44px] items-center gap-2.5 px-5 py-2.5 rounded-xl font-bold text-sm text-white bg-brand-blue hover:bg-brand-blue-dark transition-all duration-200 shadow-md active:scale-95 shrink-0"
        >
          <MailIcon className="w-5 h-5" />
          <span>{isArabic ? 'راسلنا على الإيميل' : 'Email us'}</span>
        </a>
      </div>
    );
  }

  // Default: Prominent Button with high visibility
  return (
    <a
      href={supportUrl}
      className={`group relative inline-flex items-center justify-center gap-3 w-full sm:w-auto px-6 py-4 rounded-xl font-bold text-base text-white bg-brand-blue hover:bg-brand-blue-dark transition-all duration-300 shadow-md shadow-blue-500/20  active:scale-[0.98] overflow-hidden ${customClass}`}
    >
      <span className="p-1.5 rounded-lg bg-white/15 group-hover:scale-110 transition-transform duration-300">
        <MailIcon className="w-6 h-6 text-white" />
      </span>

      <span className="tracking-tight text-center">
        {isArabic ? 'معندكش كود؟ راسلنا على الإيميل' : "Don't have an activation code? Email us"}
      </span>
    </a>
  );
};

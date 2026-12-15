import React from 'react';

export type LogoVariant = 
  | 'main' 
  | 'symbol' 
  | 'app-icon' 
  | 'favicon' 
  | 'login' 
  | 'student-dash' 
  | 'admin-dash' 
  | 'loading' 
  | 'mobile';

interface LogoProps {
  variant?: LogoVariant;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
  theme?: 'dark' | 'light' | 'auto';
  animated?: boolean;
  showText?: boolean;
  isArabic?: boolean;
  className?: string;
  onClick?: () => void;
}

export const Logo: React.FC<LogoProps> = ({
  variant = 'main',
  size = 'md',
  theme = 'dark',
  animated = false,
  showText = true,
  isArabic = false,
  className = '',
  onClick
}) => {
  // Dimension mapping
  const sizeMap: Record<string, { height: number; width?: number }> = {
    xs: { height: 24 },
    sm: { height: 32 },
    md: { height: 42 },
    lg: { height: 56 },
    xl: { height: 72 },
  };

  const currentHeight = typeof size === 'number' ? size : sizeMap[size]?.height || 42;

  // Brand mark: the climb (السلّم) - a stepped line rising to a blue dot.
  // Vector from the brand kit (c1/mark.svg): 96x96, two colours, no gradients.
  const renderSymbol = (symbolSize: number) => (
    <svg
      width={symbolSize}
      height={symbolSize}
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      style={{ aspectRatio: '1 / 1' }}
      role="img"
      aria-label="SSP"
    >
      <path
        d="M 19 76 H 45 V 50 H 71 V 24"
        stroke="#0A1128"
        strokeWidth="15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="71" cy="24" r="8.5" fill="#2563EB" className={animated ? 'animate-pulse' : undefined} />
    </svg>
  );

  // Variant: Symbol only
  if (variant === 'symbol') {
    return (
      <div 
        onClick={onClick}
        className={`inline-flex items-center justify-center ${onClick ? 'cursor-pointer' : ''} ${className}`}
        style={{ height: currentHeight, width: currentHeight }}
        title="SSP"
      >
        {renderSymbol(currentHeight)}
      </div>
    );
  }

  // Variant: App Icon (Squircle)
  if (variant === 'app-icon' || variant === 'mobile') {
    return (
      <div 
        onClick={onClick}
        className={`relative inline-flex items-center justify-center rounded-2xl p-2 bg-gradient-to-br from-white to-slate-50 border border-brand-blue/30  overflow-hidden ${onClick ? 'cursor-pointer' : ''} ${className}`}
        style={{ height: currentHeight, width: currentHeight }}
      >
        {renderSymbol(currentHeight * 0.85)}
      </div>
    );
  }

  // Variant: Favicon
  if (variant === 'favicon') {
    return (
      <div 
        className={`inline-flex items-center justify-center ${className}`}
        style={{ height: currentHeight, width: currentHeight }}
      >
        <img 
          src="/brand/favicon.svg" 
          alt="Favicon" 
          className="w-full h-full object-contain" 
        />
      </div>
    );
  }

  // Variant: Loading Screen Logo
  if (variant === 'loading') {
    return (
      <div className={`flex flex-col items-center justify-center gap-4 ${className}`}>
        <div className="relative">
          <div className="absolute inset-0 rounded-full bg-brand-blue/20 blur-xl animate-pulse" />
          {renderSymbol(currentHeight || 90)}
        </div>
        {showText && (
          <div className="text-center">
            <h3 className="text-xl font-bold text-slate-900">
              SSP
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-1">
              {isArabic ? 'جاري تحميل نظام المتابعة الذكي...' : 'Loading Smart Academic Planner...'}
            </p>
          </div>
        )}
      </div>
    );
  }

  // Variant: Super Admin Dashboard Logo
  if (variant === 'admin-dash') {
    return (
      <div 
        onClick={onClick}
        className={`inline-flex items-center gap-3 select-none ${onClick ? 'cursor-pointer hover:opacity-95' : ''} ${className}`}
        style={{ height: currentHeight }}
      >
        {renderSymbol(currentHeight)}
        {showText && (
          <div className="flex flex-col justify-center">
            <div className="flex items-center gap-2">
              <span className={`font-black text-lg tracking-tight ${theme === 'light' ? 'text-slate-900' : 'text-slate-900'}`}>
                Smart Study
              </span>
              <span className="font-black text-lg text-slate-900">
                Planner
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-blue-50/80 text-blue-700 border border-blue-300/30">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 mr-1 rtl:mr-0 rtl:ml-1 animate-pulse" />
                {isArabic ? 'الإدارة العليا' : 'Super Admin'}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Variant: Student Dashboard Logo
  if (variant === 'student-dash') {
    return (
      <div 
        onClick={onClick}
        className={`inline-flex items-center gap-3 select-none ${onClick ? 'cursor-pointer hover:opacity-95' : ''} ${className}`}
        style={{ height: currentHeight }}
      >
        {renderSymbol(currentHeight)}
        {showText && (
          <div className="flex flex-col justify-center">
            <div className="flex items-center gap-2">
              <span className={`font-black text-lg tracking-tight ${theme === 'light' ? 'text-slate-900' : 'text-slate-900'}`}>
                Smart Study
              </span>
              <span className="font-black text-lg text-slate-900">
                Planner
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-blue-50/80 text-blue-700 border border-blue-300/30">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 mr-1 rtl:mr-0 rtl:ml-1" />
                {isArabic ? 'بوابة الطالب الذكية' : 'Student Portal'}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Variant: Login Page Logo (Hero)
  if (variant === 'login') {
    return (
      <div className={`flex flex-col items-center text-center ${className}`}>
        <div className="relative mb-3">
          {renderSymbol(currentHeight || 84)}
        </div>
        {showText && (
          <>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 flex items-center justify-center gap-2">
              <span>Smart Study</span>
              <span className="text-slate-900">
                Planner
              </span>
            </h1>
            <p className="text-sm font-semibold text-slate-600 mt-1">
              {isArabic ? 'مخطط الدراسة والامتحانات الذكي' : 'Intelligent Academic Study & Revision System'}
            </p>
          </>
        )}
      </div>
    );
  }

  // Default: Main Logo (Horizontal)
  return (
    <div 
      onClick={onClick}
      className={`inline-flex items-center gap-2 sm:gap-3 select-none ${onClick ? 'cursor-pointer hover:opacity-95' : ''} ${className}`}
    >
      {renderSymbol(currentHeight)}
      {showText && (
        <div className="flex flex-col justify-center min-w-0">
          <div className="flex items-center gap-1 sm:gap-1.5 leading-none whitespace-nowrap">
            <span className={`font-black text-[13px] sm:text-lg tracking-tight ${theme === 'light' ? 'text-slate-900' : 'text-slate-900'}`}>
              Smart Study
            </span>
            <span className="font-black text-[13px] sm:text-lg text-slate-900">
              Planner
            </span>
          </div>
          <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 mt-1 leading-none whitespace-nowrap">
            {isArabic ? 'مخطط الدراسة الذكي' : 'AI Academic Planner'}
          </p>
        </div>
      )}
    </div>
  );
};

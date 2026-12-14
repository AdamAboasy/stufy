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

  // Dedicated Core Symbol SVG element (sharp vectors with exact aspect ratio)
  const renderSymbol = (symbolSize: number) => (
    <svg
      width={symbolSize}
      height={symbolSize}
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 transition-transform duration-300"
      style={{ aspectRatio: '1 / 1' }}
    >
      <defs>
        <linearGradient id="sym-blue-g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id="sym-accent-g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id="sym-dial-border" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="50%" stopColor="#475569" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <radialGradient id="sym-shine" cx="50%" cy="45%" r="50%">
          <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.35" />
          <stop offset="60%" stopColor="#CBD5E1" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft radial backdrop */}
      <circle cx="100" cy="95" r="75" fill="url(#sym-shine)" />

      {/* Base Page Stack Shadow */}
      <path d="M100 148 C72 135 44 140 22 154 L22 96 C44 82 72 80 100 92 Z" fill="#E2E8F0" opacity="0.6" />
      <path d="M100 148 C128 135 156 140 178 154 L178 96 C156 82 128 80 100 92 Z" fill="#E2E8F0" opacity="0.6" />

      {/* Open Book Left Wing */}
      <path d="M100 142 C70 128 42 134 24 146 L24 90 C42 78 70 74 100 86 Z" fill="url(#sym-blue-g)" />
      <path d="M38 102 C55 94 76 92 92 98" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
      <path d="M38 114 C55 106 76 104 92 110" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
      <path d="M38 126 C55 118 76 116 92 122" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.4" />

      {/* Open Book Right Wing */}
      <path d="M100 142 C130 128 158 134 176 146 L176 90 C158 78 130 74 100 86 Z" fill="url(#sym-accent-g)" />
      <path d="M108 98 C124 92 145 94 162 102" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
      <path d="M108 110 C124 104 145 106 162 114" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
      <path d="M108 122 C124 116 145 118 162 126" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.4" />

      {/* Central Spine */}
      <path d="M100 86 L100 156" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />

      {/* Orbit Ring */}
      <circle cx="100" cy="74" r="46" stroke="url(#sym-dial-border)" strokeWidth="1.5" strokeDasharray="4 6" opacity="0.5" />

      {/* Central Clock */}
      <circle cx="100" cy="74" r="40" fill="#FFFFFF" stroke="url(#sym-dial-border)" strokeWidth="4.5" />
      <circle cx="100" cy="74" r="34" fill="#FFFFFF" />

      {/* Hour Marks */}
      <line x1="100" y1="42" x2="100" y2="47" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="132" y1="74" x2="127" y2="74" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="100" y1="106" x2="100" y2="101" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="68" y1="74" x2="73" y2="74" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" />

      {/* Hands at 10:10 (Focus & Peak Performance) */}
      <line 
        x1="100" y1="74" x2="84" y2="58" 
        stroke="#0F172A" strokeWidth="3.8" strokeLinecap="round" 
      />
      <line 
        x1="100" y1="74" x2="122" y2="54" 
        stroke="#0F172A" strokeWidth="2.8" strokeLinecap="round" 
        className={animated ? 'origin-[100px_74px] animate-spin-slow' : ''}
      />

      {/* Center hub */}
      <circle cx="100" cy="74" r="5" fill="#0F172A" />
      <circle cx="100" cy="74" r="2" fill="#FFFFFF" />

      {/* Academic Excellence Spark */}
      <path d="M100 18 L102 24 L108 26 L102 28 L100 34 L98 28 L92 26 L98 24 Z" fill="#0F172A" />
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

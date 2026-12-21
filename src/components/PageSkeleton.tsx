import React from 'react';

/** هيكل تحميل هادي بدل شاشة فاضية */
export const PageSkeleton: React.FC = () => (
  <div className="min-h-screen bg-surface p-4 sm:p-8" role="status" aria-label="جارٍ التحميل">
    <div className="max-w-3xl mx-auto space-y-4 animate-pulse" aria-hidden="true">
      <div className="h-8 w-40 rounded-xl bg-slate-100/70" />
      <div className="h-40 rounded-3xl bg-slate-100/50" />
      <div className="h-24 rounded-3xl bg-slate-100/40" />
      <div className="h-24 rounded-3xl bg-slate-100/40" />
    </div>
  </div>
);

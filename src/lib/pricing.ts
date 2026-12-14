/**
 * أسعار الاشتراك (جنيه مصري). السيرفر (api/_lib/pricing.mjs) هو اللي بيحسب السعر الفعلي؛
 * النسخة دي للعرض بس، وفيه اختبار بيتأكد إنهم متطابقين.
 */
import type { SubscriptionPlan } from '../types/index.ts';

export const DURATIONS = [1, 3, 6, 10, 12] as const;
export type DurationMonths = (typeof DURATIONS)[number];

export const PRICES: Record<Exclude<SubscriptionPlan, 'Free'>, Record<DurationMonths, number>> = {
  Basic: { 1: 20, 3: 50, 6: 100, 10: 185, 12: 220 },
  Pro: { 1: 35, 3: 90, 6: 150, 10: 250, 12: 365 },
  'Elite VIP': { 1: 50, 3: 120, 6: 270, 10: 400, 12: 450 },
  Elite: { 1: 80, 3: 230, 6: 450, 10: 750, 12: 950 }
};

export const priceFor = (plan: SubscriptionPlan, months: number): number | null => {
  if (plan === 'Free') return null;
  const row = PRICES[plan];
  return (row as Record<number, number>)[months] ?? null;
};

/** التوفير مقارنةً بدفع شهر بشهر (نسبة صحيحة) */
export const savingsPercent = (plan: SubscriptionPlan, months: number): number => {
  const total = priceFor(plan, months);
  const monthly = priceFor(plan, 1);
  if (!total || !monthly || months <= 1) return 0;
  return Math.max(0, Math.round((1 - total / (monthly * months)) * 100));
};

export const monthLabel = (months: number, isArabic: boolean): string => {
  if (!isArabic) return months === 12 ? '1 year' : `${months} month${months > 1 ? 's' : ''}`;
  if (months === 1) return 'شهر';
  if (months === 12) return 'سنة';
  return months <= 10 ? `${months} ${months <= 10 && months >= 3 ? 'شهور' : 'شهر'}` : `${months} شهر`;
};

/** رقم فودافون كاش/محفظة مصري: 01[0125] + 8 أرقام */
export const isEgyptianMobile = (v: string): boolean => /^01[0125][0-9]{8}$/.test(v.replace(/\s+/g, ''));

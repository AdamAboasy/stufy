// جدول الأسعار (جنيه مصري) — المصدر الوحيد على السيرفر. السعر بيتحسب هنا مش من العميل.
// نسخة العميل في src/lib/pricing.ts ومتأكدة بتست إنها مطابقة.
export const DURATIONS = [1, 3, 6, 10, 12];

export const PRICES = {
  Basic: { 1: 20, 3: 50, 6: 100, 10: 185, 12: 220 },
  Pro: { 1: 35, 3: 90, 6: 150, 10: 250, 12: 365 },
  'Elite VIP': { 1: 50, 3: 120, 6: 270, 10: 400, 12: 450 },
  Elite: { 1: 80, 3: 230, 6: 450, 10: 750, 12: 950 }
};

export const priceFor = (plan, months) => {
  const row = Object.prototype.hasOwnProperty.call(PRICES, plan) ? PRICES[plan] : null;
  const price = row && Object.prototype.hasOwnProperty.call(row, months) ? row[months] : null;
  return typeof price === 'number' ? price : null;
};

/**
 * الفانل: من زيارة لحد أول جلسة بتخلص، وأول رجوع في يوم تاني.
 * منطق نقي — الأرقام كلها بتتحسب من الأحداث، مفيش رقم مكتوب بإيد.
 */
import type { StoredEvent } from './eventsStore';

/** الخطوات اللي الطالب بيمشي فيها، بالترتيب */
export const FUNNEL_STEPS = [
  'entry_view',
  'signup_start',
  'account_created',
  'plan_created',
  'session_started',
  'session_done',
  'return_d1'
] as const;

export type FunnelStep = (typeof FUNNEL_STEPS)[number];

export interface FunnelRow {
  step: FunnelStep;
  /** عدد الحسابات (مش الأحداث) اللي وصلت الخطوة دي */
  accounts: number;
  /** نسبة من وصل للخطوة اللي قبلها */
  fromPrevious: number | null;
  /** عدد اللي وقفوا هنا (وصلوا اللي قبلها وماوصلوش دي) */
  dropped: number;
}

/** عدد الحسابات الفريدة لكل خطوة — الحساب بيتحسب مرة واحدة مهما كرر الحدث */
export const funnelCounts = (events: StoredEvent[]): FunnelRow[] => {
  const byStep = new Map<FunnelStep, Set<string>>(FUNNEL_STEPS.map(s => [s, new Set<string>()]));
  for (const e of events) {
    const set = byStep.get(e.event as FunnelStep);
    if (set) set.add(e.anonId);
  }
  return FUNNEL_STEPS.map((step, i) => {
    const accounts = byStep.get(step)!.size;
    if (i === 0) return { step, accounts, fromPrevious: null, dropped: 0 };
    const previous = byStep.get(FUNNEL_STEPS[i - 1])!.size;
    const fromPrevious = previous > 0 ? Math.round((accounts / previous) * 1000) / 10 : null;
    return { step, accounts, fromPrevious, dropped: Math.max(0, previous - accounts) };
  });
};

/** أكبر نزول بين خطوتين — ده اللي بيتحرك عليه الشغل الأسبوع الجاي */
export const biggestDrop = (rows: FunnelRow[]): { from: FunnelStep; to: FunnelStep; lost: number } | null => {
  let worst: { from: FunnelStep; to: FunnelStep; lost: number } | null = null;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].dropped > 0 && (!worst || rows[i].dropped > worst.lost)) {
      worst = { from: rows[i - 1].step, to: rows[i].step, lost: rows[i].dropped };
    }
  }
  return worst;
};

/** نفس الخطوات في نافذتين: الأسبوع الحالي واللي قبله */
export const compareWeeks = (
  events: StoredEvent[],
  today: Date
): { thisWeek: FunnelRow[]; lastWeek: FunnelRow[] } => {
  const iso = (d: Date) => `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;
  const start = new Date(today);
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 6);
  const twoWeeksAgo = new Date(today);
  twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 13);
  const lastEnd = new Date(today);
  lastEnd.setDate(lastEnd.getDate() - 7);

  const inRange = (day: string, from: Date, to: Date) => day >= iso(from) && day <= iso(to);
  const thisWeek = events.filter(e => inRange(e.day, weekAgo, start));
  const lastWeek = events.filter(e => inRange(e.day, twoWeeksAgo, lastEnd));
  return { thisWeek: funnelCounts(thisWeek), lastWeek: funnelCounts(lastWeek) };
};

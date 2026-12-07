/**
 * إعادة ترتيب الجلسات المتأجلة: بدل ما الخطة «تبوظ» لما الطالب يفوّت يوم،
 * بننقل الجلسات الناقصة اللي تاريخها عدّى لأيام الدراسة الجاية (قبل الامتحان)
 * في المساحة الفاضية بس، من غير ما نحمّل أي يوم فوق وقته اليومي.
 * بنستخدم أيام الخطة الأصلية فقط (فمانحطش جلسات في أيام الراحة).
 */
import type { GeneratedPlan, StudySession } from '../types/index.ts';

export interface RescheduleResult {
  plan: GeneratedPlan;
  moved: number;
  /** جلسات ملقيناش لها مكان قبل الامتحان (لازم نقولها للطالب بصراحة) */
  unplaced: number;
}

export const overdueSessions = (plan: GeneratedPlan | null | undefined, today: string): StudySession[] =>
  plan ? plan.sessions.filter(s => !s.isCompleted && s.date < today) : [];

export const rescheduleOverdue = (plan: GeneratedPlan, today: string): RescheduleResult => {
  const overdue = overdueSessions(plan, today).sort(
    (a, b) => a.date.localeCompare(b.date) || a.dayIndex - b.dayIndex
  );
  if (overdue.length === 0) return { plan, moved: 0, unplaced: 0 };

  const cap = Math.max(30, plan.dailyMinutes || 0);
  const overdueIds = new Set(overdue.map(s => s.id));
  const stay = plan.sessions.filter(s => !overdueIds.has(s.id));

  const lastDay = plan.examDate || '9999-12-31';
  const days = Array.from(new Set(plan.sessions.map(s => s.date)))
    .filter(d => d >= today && d < lastDay)
    .sort();
  const used = new Map<string, number>();
  for (const s of stay) used.set(s.date, (used.get(s.date) || 0) + s.durationMinutes);

  const dayIndexOf = (date: string): number => {
    const match = plan.sessions.find(s => s.date === date);
    return match ? match.dayIndex : 0;
  };

  const placed: StudySession[] = [];
  let unplaced = 0;
  for (const s of overdue) {
    const day = days.find(d => (used.get(d) || 0) + s.durationMinutes <= cap);
    if (!day) {
      unplaced += 1;
      placed.push(s); // تفضل في مكانها (متأجلة) بدل ما تختفي
      continue;
    }
    used.set(day, (used.get(day) || 0) + s.durationMinutes);
    placed.push({ ...s, date: day, dayIndex: dayIndexOf(day) });
  }

  const sessions = [...stay, ...placed].sort(
    (a, b) => a.date.localeCompare(b.date) || a.dayIndex - b.dayIndex || a.id.localeCompare(b.id)
  );
  return { plan: { ...plan, sessions }, moved: overdue.length - unplaced, unplaced };
};

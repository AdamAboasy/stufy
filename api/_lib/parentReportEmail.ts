/**
 * بناء نص تقرير ولي الأمر الأسبوعي — دوال نقية بتتختبر من غير سيرفر.
 * نفس قواعد `src/lib/parentReport.ts`: مبنعرضش رقم مالوش أصل في البيانات.
 * التقرير عربي (الجمهور أولياء أمور مصريين) والتاريخ باليوم المطلوب.
 */
import { buildPeriodReport, planSnapshot, formatMinutes } from '../../src/lib/parentReport.ts';
import type { Student } from '../../src/types/index.ts';

const line = (...parts: (string | number)[]): string => parts.join(' ');

/**
 * قسم طالب واحد في تقرير ولي الأمر — null لو مفيش أي أصل يتحكي عنه
 * (لا خطة ولا جلسة ولا اختبار في الأسبوع).
 */
export const buildStudentReportSection = (student: Student, today: string): string | null => {
  const name = student.fullNameAr || student.fullName || 'الطالب';
  const report = buildPeriodReport(student, 'week', today, true);
  const snap = planSnapshot(student, today);

  if (!snap.hasPlan && report.sessions === 0 && report.quizzes === null) return null;

  const rows: string[] = [];
  rows.push(`📊 تقرير ${name} — من ${report.from} إلى ${report.to}`);
  rows.push(
    line('• الجلسات:', `${report.done} من ${report.sessions}`, 'مكتملة', report.missed ? `— وفاتت ${report.missed}` : '')
  );
  rows.push(line('• وقت المذاكرة:', formatMinutes(report.minutes, true)));
  if (report.activeDays > 0) rows.push(line('• أيام المذاكرة:', `${report.activeDays} من ٧`));
  if (snap.streakDays > 0) rows.push(line('• أطول سلسلة:', `${snap.streakDays} يوم متتالي`));
  rows.push(
    report.quizzes
      ? line(
          '• الاختبارات:',
          `${report.quizzes.percent}%`,
          `(${report.quizzes.correct} من ${report.quizzes.total} — ${report.quizzes.count} اختبار)`
        )
      : '• الاختبارات: مفيش اختبارات في الفترة دي'
  );
  if (snap.hasPlan) {
    rows.push(line('• تقدم الخطة:', `${snap.progressPercent}%`, `(${snap.completedSessions} من ${snap.totalSessions} جلسة)`));
  }
  if (snap.examDate) {
    rows.push(
      line('• الامتحان:', snap.examDate, snap.daysToExam !== null ? `— باقي ${snap.daysToExam} يوم` : '')
    );
  }

  // المادة الأضعف: أقل نسبة إنجاز بين المواد اللي فيها جلسات فعلاً
  const withSessions = report.bySubject.filter(s => s.sessions > 0);
  if (withSessions.length > 0) {
    const weakest = [...withSessions].sort(
      (a, b) => a.done / a.sessions - b.done / b.sessions || b.sessions - a.sessions
    )[0];
    rows.push('');
    rows.push(line('🔎 المادة الأضعف:', `${weakest.name} — أنجز ${weakest.done} من ${weakest.sessions} جلسة`));
  }

  return rows.join('\n');
};

/** عنوان الرسالة لأكتر من طالب عند نفس ولي الأمر («أحمد وسارة» من غير مسافة قبل الواو) */
export const parentReportSubject = (names: string[]): string => {
  const list = names.slice(0, 3).join(' و');
  return `تقرير ${list}${names.length > 3 ? ` و${names.length - 3} آخرين` : ''} الأسبوعي — SSP`;
};

/** فاصل الأقسام في رسالة ولي الأمر اللي معاه أكتر من طالب */
export const SECTION_SEPARATOR = '\n\n━━━━━━━━━━━━━━\n\n';

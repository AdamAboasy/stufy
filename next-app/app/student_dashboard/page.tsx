'use client';

/**
 * لوحة الطالب على مسار مستقل.
 * ملاحظة: بتترندر ببيانات مؤقتة. الشاشة الحقيقية بتاخد student من جلسة
 * Firestore، ومفيش طبقة جلسة في next-app لسه. اللي بيتثبت هنا إن المسار
 * والشل شغالين، مش إن اللوحة بتعرض بيانات حقيقية.
 */
import { StudentDashboardView } from '../../../src/components/student/StudentDashboardView';
import type { Student } from '../../../src/types';

const PLACEHOLDER = {
  id: 'placeholder',
  fullName: 'طالب تجريبي',
  email: 'placeholder@example.invalid',
  phoneNumber: '',
  curriculumStageId: 'sec-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  isActive: true
} as unknown as Student;

export default function StudentDashboardPage() {
  return (
    <StudentDashboardView
      student={PLACEHOLDER}
      isArabic
      onGoToActivation={() => undefined}
      onSwitchToAdmin={() => undefined}
      onLogout={() => undefined}
    />
  );
}

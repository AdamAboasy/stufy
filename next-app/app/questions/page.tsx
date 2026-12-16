'use client';

/** أسئلتي على مسار مستقل: بيانات حقيقية من /data/questions، مش محتاجة Firestore. */
import { StudentQuestions } from '../../../src/components/student/StudentQuestions';

export default function QuestionsPage() {
  return <StudentQuestions isArabic stageId="sec-1" hiddenByLesson={new Map()} todaySessions={[]} />;
}

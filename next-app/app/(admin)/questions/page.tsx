'use client';

/** مراجعة الأسئلة (أدمن): إخفاء سؤال أو درس كامل. بيانات حقيقية من البنوك. */
import { QuestionsReview } from '../../../../src/components/admin/QuestionsReview';
import { useHiddenQuestions } from '../../_lib/live';

export default function QuestionsPage() {
  const { hidden, hiddenByLesson } = useHiddenQuestions();
  return <QuestionsReview isArabic hidden={hidden} hiddenByLesson={hiddenByLesson} />;
}

/**
 * أسئلة صفحة «غلطت فيها» على ورقة الطباعة: منطق نقي (بيتختبر بـ node --test).
 * الأسئلة جاية من دفتر الطالب نفسه، فمفيش حد باقة هنا: هي أسئلة شافها وغلط فيها.
 */
import type { MistakeViewGroup } from './mistakeNotebook.ts';
import type { GeneratedQuestion } from './questions.ts';
import type { PrintSection } from './printableQuestions.ts';

export const mistakeSections = (groups: MistakeViewGroup[]): PrintSection[] =>
  groups
    .filter(group => group.entries.length > 0)
    .map(group => ({
      title: group.lessonTitle,
      graded: group.entries.map(
        (entry): GeneratedQuestion => ({
          id: entry.questionId,
          lessonId: entry.lessonId,
          format: entry.format,
          prompt: entry.prompt,
          ...(entry.options ? { options: entry.options } : {}),
          answer: entry.answer,
          generated: true,
          sourcePage: 0
        })
      ),
      open: []
    }));

/** المجموعات بعد فلتر المادة. 'unknown' = الأسئلة اللي من غير مادة */
export const filterGroupsBySubject = (groups: MistakeViewGroup[], subject: string): MistakeViewGroup[] =>
  subject === 'all' ? groups : groups.filter(group => (group.subject || 'unknown') === subject);

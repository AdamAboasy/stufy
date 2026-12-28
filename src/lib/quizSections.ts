/**
 * أقسام أسئلة الدرس (المطبوع / التدريب) — مصدر واحد للكويز والطباعة.
 * =================================================================
 * الكويز وورقة الطباعة بيبنوا نفس الأقسام بنفس الترتيب بنفس القصّ بحد الباقة،
 * فالطالب بيطبع بالظبط اللي كان هيشوفه على الشاشة، لا أقل ولا أكتر.
 */
import { questionsBySourceForLesson, type GeneratedQuestion, type QuestionBank } from './questions.ts';
import { bankFileBookName, generatedSectionCopy, printedSectionCopy } from './questionSource.ts';
import { seededSort } from './seededOrder.ts';

export interface QuizSection {
  key: 'printed' | 'authored';
  title: string;
  note: string;
  graded: GeneratedQuestion[];
  open: GeneratedQuestion[];
}

export type OnlySource = 'printed' | 'authored' | undefined;

/** الأقسام الخام للدرس: المطبوع الأول بعدين التدريب، من غير ترتيب ولا قصّ */
export const lessonQuizSections = (
  bank: QuestionBank,
  lessonId: string,
  isArabic: boolean,
  onlySource?: OnlySource
): QuizSection[] => {
  const split = questionsBySourceForLesson(bank, lessonId);
  const bankName = bankFileBookName(bank);
  const out: QuizSection[] = [];
  const printedTotal = split.printed.graded.length + split.printed.reviewed.length;
  const authoredTotal = split.authored.graded.length + split.authored.reviewed.length;
  if (printedTotal > 0 && onlySource !== 'authored') {
    // القسم بيسمّي الكتاب اللي أسئلته جوّاه فعلًا، مش «الوزارة» على طول
    const copy = printedSectionCopy([...split.printed.graded, ...split.printed.reviewed], isArabic, bankName);
    out.push({
      key: 'printed',
      title: copy.title,
      note: copy.note,
      graded: split.printed.graded,
      open: split.printed.reviewed
    });
  }
  if (authoredTotal > 0 && onlySource !== 'printed') {
    const copy = generatedSectionCopy(isArabic);
    out.push({
      key: 'authored',
      title: copy.title,
      note: copy.note,
      graded: split.authored.graded,
      open: split.authored.reviewed
    });
  }
  return out;
};

/**
 * الترتيب ببذرة جوه كل قسم: المطبوعة بتفضل قبل التدريب، والمصحح قبل المراجعة،
 * والقصّ بعد كده بياخد مجموعة مختلفة كل يوم بدل نفس أول N سؤال.
 */
export const orderQuizSections = (sections: QuizSection[], seed?: string): QuizSection[] =>
  seed
    ? sections.map(section => ({
        ...section,
        graded: seededSort(section.graded, `${seed}|${section.key}`, q => q.id),
        open: seededSort(section.open, `${seed}|${section.key}`, q => q.id)
      }))
    : sections;

/**
 * توزيع حد الباقة على الأقسام بترتيب الدرس: المطبوعة الأول بعدين التدريب،
 * والمصحّح قبل المراجعة جوه كل قسم. اللي فاضل من الحد بينزل للقسم اللي بعده.
 */
export const capQuizSections = (sections: QuizSection[], maxQuestions: number): QuizSection[] => {
  let left = Number.isFinite(maxQuestions) ? Math.max(0, Math.floor(maxQuestions)) : Infinity;
  return sections.map(section => {
    const graded = section.graded.slice(0, Math.max(0, left));
    left -= graded.length;
    const open = section.open.slice(0, Math.max(0, left));
    left -= open.length;
    return { ...section, graded, open };
  });
};

export const sectionQuestionCount = (sections: QuizSection[]): number =>
  sections.reduce((n, s) => n + s.graded.length + s.open.length, 0);

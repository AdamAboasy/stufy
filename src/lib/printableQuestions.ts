/**
 * أسئلة الدرس على ورقة: منطق نقي (بيتختبر بـ node --test).
 * ===========================================================
 * الطالب بيطبع (أو يحفظ PDF) أسئلة الدرس ويحلها بإيده. الورقة بتتبني من
 * **نفس الأقسام اللي الكويز عارضها للطالب** بعد حد الباقة، فمستحيل الطباعة
 * تطلّع أسئلة أكتر من اللي باقته مديهاله (المجاني أول ١٠ من كل درس، وشاطر
 * في حدود اليوم، وهكذا). مفيش قراءة من البنك هنا ولا حد مكتوب بإيد.
 */
import type { GeneratedQuestion } from './questions.ts';
import { textDir } from './bidi.ts';

export interface PrintSection {
  title: string;
  graded: GeneratedQuestion[];
  open: GeneratedQuestion[];
}

export interface PrintItem {
  /** رقم السؤال على الورقة (متسلسل في كل الأقسام) */
  n: number;
  id: string;
  /** نص السؤال من غير رقمه المطبوع لو السؤال أصلاً بادئ برقم */
  prompt: string;
  dir: 'ltr' | 'rtl';
  kind: 'mcq' | 'blank' | 'open';
  options: { letter: string; text: string; dir: 'ltr' | 'rtl' }[];
  passage: string | null;
  /** الصورة بتتعرض مرة واحدة: عند أول سؤال بيستخدمها */
  image: string | null;
  sectionTitle: string;
  answer: string;
  /** حرف الإجابة الصح لو سؤال اختيار من متعدد وحرفها معروف */
  answerLetter: string | null;
}

export interface QuestionSheet {
  items: PrintItem[];
  total: number;
  /** عدد الأسئلة اللي الباقة سمحت بيها من إجمالي الدرس */
  lessonTotal: number;
  capped: boolean;
}

const AR_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const EN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** السؤال بادئ برقمه المطبوع ("1." أو "١-" أو "(2)")؟ نفس قاعدة الكويز */
const LEADING_NUMBER = /^\s*[(\[]?[0-9\u0660-\u0669]+[\.\-\)\]:]/;
export const stripLeadingNumber = (prompt: string): string => prompt.replace(LEADING_NUMBER, '').trimStart();

/** حروف الخيارات بلغة السؤال: عربي لو السؤال عربي، وإلا A B C D */
export const optionLetters = (dir: 'ltr' | 'rtl'): string[] => (dir === 'ltr' ? EN_LETTERS : AR_LETTERS);

export const buildQuestionSheet = (
  sections: PrintSection[],
  lessonTotal: number
): QuestionSheet => {
  const items: PrintItem[] = [];
  const seenImages = new Set<string>();
  let n = 0;

  const push = (q: GeneratedQuestion, sectionTitle: string, kind: PrintItem['kind']) => {
    n += 1;
    const dir = textDir(q.prompt);
    const letters = optionLetters(dir);
    const options =
      kind === 'mcq' && q.options
        ? q.options.map((text, i) => ({ letter: letters[i] ?? String(i + 1), text, dir: textDir(text) }))
        : [];
    const hit = options.findIndex(o => o.text.trim() === String(q.answer || '').trim());
    let image: string | null = null;
    if (q.image && !seenImages.has(q.image)) {
      seenImages.add(q.image);
      image = q.image;
    }
    items.push({
      n,
      id: q.id,
      prompt: stripLeadingNumber(q.prompt),
      dir,
      kind,
      options,
      passage: q.passage && q.passage.trim() ? q.passage.trim() : null,
      image,
      sectionTitle,
      answer: String(q.answer ?? ''),
      answerLetter: hit >= 0 ? options[hit].letter : null
    });
  };

  for (const s of sections) {
    for (const q of s.graded) push(q, s.title, q.format === 'mcq' && q.options?.length ? 'mcq' : 'blank');
    for (const q of s.open) push(q, s.title, q.format === 'mcq' && q.options?.length ? 'mcq' : 'open');
  }

  const total = items.length;
  const all = Number.isFinite(lessonTotal) ? Math.max(0, Math.floor(lessonTotal)) : total;
  return { items, total, lessonTotal: Math.max(all, total), capped: all > total };
};

/** سطر حد الباقة اللي بيتكتب على الورقة، أو فاضي لو الدرس كامل */
export const sheetCapLine = (sheet: QuestionSheet, isArabic: boolean): string => {
  if (!sheet.capped) return '';
  return isArabic
    ? `الورقة فيها ${sheet.total} سؤال من ${sheet.lessonTotal} متاح، حسب حد باقتك وحجم الورقة.`
    : `This sheet has ${sheet.total} of ${sheet.lessonTotal} available questions, per your plan limit and the sheet size.`;
};

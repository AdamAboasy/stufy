/**
 * مصدر السؤال: كتاب الوزارة، كتاب خارجي، ولا مولّد من نص الدرس.
 *
 * آدم ٢٤/١٢: «الطالب بيحب يختار عايز يحل منين كتاب الوزارة ولا كتب خارجية ولا
 * مولدة، عايز يبقى في بار الطالب يختار منه». وقبل كده الشاشة كانت بتكتب على كل
 * قسم مطبوع «منقولة من كتاب الوزارة كما هي»، وأسئلة الكتب الخارجية `source` بتاعها
 * `printed` برضه، فكانت بتقول وزارة على حاجة مش وزارية.
 *
 * الحقيقة كلها في البيانات، مش في تخمين:
 * - `sourceBook` على كل سؤال جاي من كتاب خارجي (كل أسئلة بنوك `ext` عندها الحقل ده).
 * - `source === 'printed'` معناها السؤال منسوخ من كتاب، و`authored`/`ocr-generated`
 *   معناها مولّد من نص الدرس.
 * - البنك الخارجي معروف من الجزء الرابع في مفتاحه: `ext` أو `ext-<اسم الكتاب>`.
 */
import { isPrintedQuestion, questionSourceBook, type GeneratedQuestion } from './questions.ts';

/** اللي الطالب بيختار منه في بار «أسئلتي» */
export type SourceChoice = 'all' | 'ministry' | 'external' | 'generated';

/** نوع البنك: كتاب وزارة ولا كتاب خارجي. الجزء الرابع `ext`/`ext-<كتاب>` = خارجي */
export const bankSourceKind = (bookKey: string): 'ministry' | 'external' => {
  const track = (bookKey.split('|')[3] ?? '').trim();
  return track === 'ext' || track.startsWith('ext-') ? 'external' : 'ministry';
};

export const isExternalBank = (bookKey: string): boolean => bankSourceKind(bookKey) === 'external';

/**
 * اسم الكتاب اللي البنك متجمّع منه، أو '' لو مش معروف.
 *
 * المانيفست بيحمل `sourceBook` للبنوك اللي عندها الحقل (بنوك الكتب الخارجية
 * الجديدة)، والقديمة عندها الاسم جوّه أول جملة في `sourceNoteAr`
 * («بنك خارجي: <اسم الكتاب>. السؤال منسوخ...»)، فبنقراها من هناك بدل ما نخمّن.
 */
export const bankBookName = (
  meta?: { sourceBook?: string; sourceNoteAr?: string } | null,
  /** اسم الكتاب من ملف البنك نفسه لما المانيفست مش شايله */
  fromBank?: string
): string => {
  const own = (fromBank ?? '').trim();
  if (own) return own;
  if (!meta) return '';
  const direct = (meta.sourceBook ?? '').trim();
  if (direct) return direct;
  const note = (meta.sourceNoteAr ?? '').trim();
  if (!note) return '';
  const after = note.replace(/^بنك\s+خارجي\s*:\s*/, '');
  const cut = after.indexOf('. ');
  return (cut > 0 ? after.slice(0, cut) : after).trim();
};

/** نفس الاسم من ملف البنك اللي الشاشة حاملاه (الكويز بياخد البنك مش المانيفست) */
export const bankFileBookName = (bank: {
  sourceBook?: string;
  meta?: { sourceBook?: string };
  sourceNoteAr?: string;
}): string =>
  bankBookName(
    { sourceNoteAr: bank.sourceNoteAr },
    (bank.sourceBook ?? '').trim() || (bank.meta?.sourceBook ?? '').trim()
  );

/**
 * السؤال ده من أنهي كتاب: الاسم، أو '' لو مالوش كتاب.
 *
 * مش بنشترط `source === 'printed'`: أسئلة الكتب الخارجية اللي بتتعدّل صياغتها
 * بتتسجل `authored` و`sourceBook` مع بعض (قرار آدم ٢٤/١٢)، ولو شرطنا المطبوع
 * كانت هتقع تحت «مولدة» وهي من كتاب.
 */
export const questionBook = (question: GeneratedQuestion, isArabic: boolean): string =>
  questionSourceBook(question, isArabic);

/** كلمة المصدر اللي بتتكتب تحت السؤال */
export const questionSourceLabel = (
  question: GeneratedQuestion,
  isArabic: boolean,
  /** اسم البنك اللي السؤال منه، للبنوك اللي أسئلتها من غير `sourceBook` */
  bankName = ''
): string => {
  const book = questionBook(question, isArabic);
  if (book) return book;
  if (!isPrintedQuestion(question)) return isArabic ? 'مولّد من نص الدرس' : 'Generated from the lesson text';
  const name = bankName.trim();
  if (name) return name;
  return isArabic ? 'كتاب الوزارة' : 'Ministry book';
};

/** عنوان قسم المصدر وسطره، مبنيّين على الأسئلة اللي جوّاه مش على افتراض */
export interface SourceSectionCopy {
  title: string;
  note: string;
}

/**
 * قسم الأسئلة المطبوعة: لو كل الأسئلة من كتاب واحد بنسمّيه، ولو من أكتر من
 * كتاب بنقول كده بصراحة (وكل سؤال مكتوب تحته كتابه)، ولو مفيش `sourceBook`
 * خالص بنرجع لاسم البنك، وبعده «كتاب الوزارة» لأن ده بنك وزارة.
 */
export const printedSectionCopy = (
  questions: GeneratedQuestion[],
  isArabic: boolean,
  bankName = ''
): SourceSectionCopy => {
  const books = new Set(questions.map(q => questionBook(q, isArabic)).filter(Boolean));
  if (books.size === 1) {
    const book = [...books][0];
    return {
      title: isArabic ? 'أسئلة من كتاب' : 'Questions from a book',
      note: isArabic ? `منقولة من «${book}» كما هي` : `Taken from “${book}” as they are`
    };
  }
  if (books.size > 1) {
    return {
      title: isArabic ? 'أسئلة من كتب مختلفة' : 'Questions from several books',
      note: isArabic
        ? 'كل سؤال مكتوب تحته اسم الكتاب اللي جه منه'
        : 'Each question names the book it came from'
    };
  }
  const name = bankName.trim();
  if (name) {
    return {
      title: isArabic ? 'أسئلة من كتاب' : 'Questions from a book',
      note: isArabic ? `منقولة من «${name}» كما هي` : `Taken from “${name}” as they are`
    };
  }
  return {
    title: isArabic ? 'أسئلة كتاب الوزارة' : 'Ministry book questions',
    note: isArabic ? 'منقولة من كتاب الوزارة كما هي' : 'Taken from the Ministry book as they are'
  };
};

/** قسم الأسئلة المولّدة: مفيش كتاب، فمفيش اسم كتاب */
export const generatedSectionCopy = (isArabic: boolean): SourceSectionCopy => ({
  title: isArabic ? 'تدريب إضافي' : 'Extra practice',
  note: isArabic ? 'أسئلة مولّدة من نص الدرس، مش من أي كتاب' : 'Generated from the lesson text, not from any book'
});

/** تسميات بار المصادر */
export const sourceChoiceLabel = (choice: SourceChoice, isArabic: boolean): string => {
  if (choice === 'ministry') return isArabic ? 'كتاب الوزارة' : 'Ministry book';
  if (choice === 'external') return isArabic ? 'كتب خارجية' : 'Other books';
  if (choice === 'generated') return isArabic ? 'مولدة' : 'Generated';
  return isArabic ? 'الكل' : 'All';
};

/* ------------------------------------------------------------------ */
/*  حفظ اختيار المصدر                                                  */
/* ------------------------------------------------------------------ */

/** مفتاح التخزين، على نفس نمط باقي مفاتيح `ssp.*` */
export const SOURCE_CHOICE_KEY = 'ssp.sourceChoice';

const SOURCE_CHOICES_ALL: SourceChoice[] = ['all', 'ministry', 'external', 'generated'];

export const isSourceChoice = (value: unknown): value is SourceChoice =>
  typeof value === 'string' && (SOURCE_CHOICES_ALL as string[]).includes(value);

/** أقل حاجة محتاجينها من التخزين، عشان الاختبار يشتغل من غير متصفح */
export interface SourceChoiceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const defaultStorage = (): SourceChoiceStorage | null => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    // التخزين مقفول (وضع خاص أو إعدادات المتصفح): الشاشة تشتغل من غير حفظ
    return null;
  }
};

/**
 * الاختيار اللي الطالب سابه آخر مرة. القيمة الغلط أو الغايبة بترجع «الكل»،
 * فمفيش حالة الشاشة تفضل على اختيار مش موجود.
 */
export const readSourceChoice = (storage?: SourceChoiceStorage | null): SourceChoice => {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return 'all';
  try {
    const raw = store.getItem(SOURCE_CHOICE_KEY);
    return isSourceChoice(raw) ? raw : 'all';
  } catch {
    return 'all';
  }
};

/** حفظ اختيار الطالب. الفشل ما بيكسرش الشاشة */
export const writeSourceChoice = (
  choice: SourceChoice,
  storage?: SourceChoiceStorage | null
): void => {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return;
  try {
    store.setItem(SOURCE_CHOICE_KEY, choice);
  } catch {
    /* التخزين مقفول: الاختيار بيفضل في الذاكرة بس */
  }
};

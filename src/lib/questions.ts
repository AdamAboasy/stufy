/**
 * بنك الأسئلة المولّدة من نص الدرس.
 *
 * القواعد اللي الكود ده بيحرسها:
 * - كل سؤال مولّد ومعاه `generated: true` ورقم صفحته في الكتاب.
 * - صيغتين للتصحيح الآلي (أكمل / اختر) وصيغة تالتة (مقال) للسؤال المطبوع اللي
 *   إجابته إجابة نموذجية من نص الدرس: بتتعرض وبعدها تنكشف إجابتها، وما بتتصححش آليًا.
 * - كل سؤال لازم يقول مصدره: 'printed' (منقول من الكتاب) أو 'authored' (مولّد)
 *   أو 'ocr-generated' (مولّد من نص الكتاب بعد استخراجه بالـOCR).
 * - الإجابة بتتقارن بعد تطبيع الحروف، فالطالب ما يتعاقبش على همزة أو تاء مربوطة.
 * - مفيش سؤال من غير إجابة، ومفيش إجابة من غير سؤال: البنك بيترفض لو ناقص.
 */

export type QuestionFormat = 'blank' | 'mcq' | 'open';

/**
 * السؤال ده جاي منين؟
 * - printed: منقول من الكتاب المطبوع زي ما هو (تمارين آخر الدرس، تقويم الوحدة).
 * - authored: مولّد من نص الدرس اللي كتبناه أو نقلناه بإيدينا.
 * - ocr-generated: مولّد من نص الكتاب اللي اتاستخرج بالـOCR، مش منقول من المطبوع.
 * الحقل اختياري في النوع عشان البنوك القديمة تفضل تقرا، والتحقق بيرفض أي سؤال
 * من غير تصنيف.
 */
export type QuestionSource = 'printed' | 'authored' | 'ocr-generated';

/** مصدر إجابة السؤال */
export type AnswerSource = 'generated' | 'printed' | 'printed_supplement';
const ANSWER_SOURCES: readonly string[] = ['generated', 'printed', 'printed_supplement'];

export interface GeneratedQuestion {
  id: string;
  lessonId: string;
  format: QuestionFormat;
  prompt: string;
  options?: string[];
  answer: string;
  generated: true;
  sourcePage: number;
  /** منقول من الكتاب ولا مولّد — إلزامي وقت التحقق */
  source?: QuestionSource;
  /**
   * مصدر الإجابة نفسها (مش مصدر نص السؤال): مولّدة، مطبوعة في الكتاب،
   * أو من ملحق إجابات. اختياري في البيانات القديمة، ومتحقَّق منه لو موجود.
   */
  answerSource?: AnswerSource;
  /**
   * نص الفقرة اللي السؤال بيتكلم عنها (فهم المقروء، القواعد من نص، النصوص).
   * بيتعرض في بلوك مميز فوق السؤال. اختياري، ومتحقَّق منه لو موجود.
   */
  passage?: string | null;
  /**
   * السؤال موجود في البنك بس مش بيتعرض للطالب ومش بيتعد في المانيفست.
   * بيتحط لما السؤال يعتمد على فقرة أو شكل لسه ما اتضافش، وأول ما يتضاف
   * العلامة بتتشال والعدد بيرجع لوحده من الفهرس.
   */
  hidden?: boolean;
  /**
   * قصّة الشكل من صفحة الكتاب، اختيارية: مسار ثابت تحت public/questions/
   * (مثال "/questions/g_sec-1_arabic_ar/t12-3.webp"). السؤال من غير صورة
   * بيتعرض زي ما هو بالظبط.
   */
  image?: string;
  /**
   * وصف الشكل اللي السؤال بيشاور عليه، اختياري: جملة بتقول إيه اللي في صورة
   * الكتاب. سجل داخلي عشان لو الصورة نفسها لسه ما اتقصّتش نعرف هنعمل إيه.
   * ما بيتعرضش للطالب.
   */
  figure?: string;
  /**
   * ملاحظة على الإجابة، اختيارية: بتظهر تحت الإجابة بعد كشفها. بتتستخدم لما
   * الإجابة تكون نموذجًا استرشاديًا من إعدادنا مش منقولًا من كتاب الوزارة.
   */
  answerNote?: string;
  /**
   * اسم الكتاب اللي السؤال متاخد منه، اختياري: بيتكتب زي ما هو مطبوع على
   * الكتاب ("المعاصر" · "الامتحان"). البنوك القديمة مفيهاش الحقل وبتتعرض
   * عادي من غير السطر خالص — الحقل مش شرط في التحقق.
   */
  sourceBook?: string;
  /**
   * نفس الاسم بالإنجليزي لما يختلف عن العربي (كتب اللغات أو طبعة إنجليزية).
   * اختياري: لو غاب، الواجهة الإنجليزية بتعرض العربي بدل ما تسيب السطر فاضي.
   */
  sourceBookEn?: string;
}

export interface LessonSummary {
  lessonId: string;
  title: string;
  count: number;
}

export interface LessonRange {
  lessonId: string;
  title: string;
  /** أول صفحة مطبوعة في الكتاب للدرس */
  printedPage: number;
  /** آخر صفحة مطبوعة (شاملة) */
  pageTo: number;
}

export interface QuestionBank {
  bookKey: string;
  /**
   * سجل تدقيق داخلي: كيف اتكتب محتوى الكتاب (نص مستخرج، OCR، ترجمة طبعة تانية).
   * ما بيتعرضش للطالب. اختياري.
   */
  sourceNoteAr?: string;
  /** نفس الملاحظة بالإنجليزي. سجل تدقيق داخلي، ما بيتعرضش للطالب. اختياري. */
  sourceNoteEn?: string;
  /** اسم الكتاب اللي البنك ده متجمّع منه (بنوك الكتب الخارجية). اختياري */
  sourceBook?: string;
  /** بيانات بناء البنك من خط الإنتاج: معرّف البنك واسم الكتاب. اختياري */
  meta?: { bankId?: string; sourceBook?: string };
  generated: true;
  questions: GeneratedQuestion[];
  perLesson: LessonSummary[];
  /** نطاق صفحات كل درس — بيه بنعرف جلسة الطالب تخص أنهي درس */
  lessons?: LessonRange[];
}

/**
 * السؤال جاي من الكتاب وعليه رقمه المطبوع في أوله؟ ("1." أو "١-" أو "(2)")
 * لو أيوه، الشاشة ما بتحطش رقمها هي كمان، عشان ما يتكتبش «1. 1. …».
 * الرقم لازم يتبعه فاصل وتبدأ بعده حروف، فالأسئلة اللي بتبدأ برقم حقيقي
 * زي "2.5 kg" مش بتتأثر.
 */
export const startsWithNumber = (prompt: string): boolean =>
  /^\s*(?:\(\s*)?[0-9\u0660-\u0669]{1,3}\s*[.)\-\u2013\u066B\u066C]\s*(?=[^\d\s])/.test(prompt);

/**
 * تطبيع للمقارنة بس: الهمزات والتاء المربوطة والتشكيل والمسافات.
 *
 * الإشارة السالبة كانت بتتشال مع الرموز، فـ`-1` و`1` بيتساووا: سؤال إجابته
 * `-1` كان بيتصحح صح لو الطالب كتب `1`. بنحفظ الإشارة في حالة واحدة بس:
 * أول حرف سالب واللي بعده رقم مباشرة (`-1` · `−2.5` · `–٣`).
 *
 * الحالة الضيقة دي مقصودة. الشرطة في أول الإجابة مش دايمًا سالب: `-COOH`
 * رابطة كيميائية، و`-o / -or` لاحقة إسبانية، و`-7 < x ≤ 1` مدى. في الحالات
 * دي اللي بعد الشرطة حرف أو علامة مش رقم، فالتطبيع بيفضل زي ما هو.
 * الشرطة اللي في النص (`20-24` · `10^-12`) مش متأثرة أصلًا.
 */
/**
 * تطبيع لمقارنة **الخيارات** ببعضها وللتحقق إن الإجابة واحدة منهم.
 *
 * زي `normalizeAnswer` بالظبط، بس **من غير** توحيد الهمزات (أ/إ/آ → ا) ولا
 * التاء المربوطة (ة → ه) ولا الألف المقصورة (ى → ي). في العربي الفرق ده هو
 * السؤال نفسه: «اختر الكتابة الصحيحة: فتاة / فتاه» سؤال سليم، وتوحيد الحرفين
 * بيخلّي الخيارين متطابقين ويترفض غلط.
 *
 * الإجابة نفسها بتفضل بتتطبّع بـ`normalizeAnswer` (الطالب مش مطالب يكتب الهمزة
 * بنفس الشكل)، لكن الخيارين اللي الطالب بيشوفهم لازم يكونوا مختلفين حقيقةً.
 */
/**
 * حماية العلامة العشرية قبل حذف الرموز: النقطة (`.` أو `٫`) بين رقمين
 * (1.5 · ١٫٥) أو في أول العدد قبل رقم (.5) مش زخرفة — من غيرها 1.5 و15
 * بيتساووا والإجابة الغلط بتتصحح صح. بنبدّلها بعلامة مؤقتة ونرجّعها
 * نقطة بعد الحذف. نقطة آخر الجملة (5.) أو بين حروف بتتشال زي ما هي.
 */
const protectDecimalPoint = (raw: string): string => raw
  .replace(/(?<=\p{N})[.\u066B](?=\p{N})/gu, '\uE000')
  .replace(/(^|[^\p{L}\p{N}])[.\u066B](?=\p{N})/gu, '$1\uE000');

const restoreDecimalPoint = (value: string): string => value.replace(/\uE000/g, '.');

export const normalizeOption = (value: string): string => {
  const raw = String(value ?? '').trim();
  const sign = /^[-\u2212\u2013\u2010\u2014]\s*(?:[0-9\u0660-\u0669\u06F0-\u06F9]|[.\u066B]\s*[0-9\u0660-\u0669\u06F0-\u06F9])/.test(raw) ? '-' : '';
  return sign + restoreDecimalPoint(protectDecimalPoint(raw)
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
    .replace(/[^\p{L}\p{N}\uE000]/gu, '')
    .trim());
};

/**
 * خيارين مختلفين بنصهم وبيتساووا بعد التطبيع (`R - {3}` و`R - {-3}`).
 *
 * التطبيع بيشيل الأقواس والإشارات، فالخيارين بيتحولوا لنفس النص: التحقق
 * العادي بيمرّهم، والطالب اللي يختار واحد منهم مش بيبقى فيه حاجة تفرّق بينهم
 * في أي مقارنة نصية. بترجّع نصوص الخيارات المتصادمة (فاضية لو مفيش).
 */
export const collidingOptions = (options: string[] | undefined): string[] => {
  if (!options || options.length < 2) return [];
  const seen = new Map<string, string[]>();
  for (const option of options) {
    const key = normalizeOption(option);
    seen.set(key, [...(seen.get(key) ?? []), option]);
  }
  return [...seen.values()].filter(group => group.length > 1).flat();
};

/**
 * مفتاح شبه حرفي للمقارنة: بيسامح في الإملاء بس، مش في الرموز.
 *
 * بيسامح في: المسافات، حالة الحروف، التشكيل، والهمزة/الياء/التاء المربوطة
 * (`الاسئله` = `الأسئلة`)، وأنواع الشرطة (`−` = `-`).
 * ومش بيسامح في: الأقواس، الإشارة، النقطة العشرية، أو أي رمز تاني — عشان
 * `R - {3}` و`R - {-3}` يفضلوا مختلفين و`2.5` مايتساواش مع `25`.
 *
 * ده اللي بيتستخدم لما الإجابة الصح مش مكتوبة حرفيًا في الخيارات: غلطة إملائية
 * من اللي كتب السؤال ما تضيّعش حق الطالب، بس اختيار غلط مايتحسبلوش صح.
 */
export const literalAnswerKey = (value: string): string =>
  String(value ?? '')
    .trim()
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\u2212\u2013\u2010\u2014]/g, '-')
    .replace(/\s+/g, '')
    .toLowerCase();

export const normalizeAnswer = (value: string): string => {
  const raw = String(value ?? '').trim();
  const sign = /^[-\u2212\u2013\u2010\u2014]\s*(?:[0-9\u0660-\u0669\u06F0-\u06F9]|[.\u066B]\s*[0-9\u0660-\u0669\u06F0-\u06F9])/.test(raw) ? '-' : '';
  return sign + restoreDecimalPoint(protectDecimalPoint(raw)
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\uE000]/gu, '')
    .trim());
};

/**
 * تطبيع أوسع للأسئلة اللي الطالب بيكتب إجابتها بإيده (blank).
 *
 * الهدف: نفس الرقم مكتوب بصيغتين يتقارن متساوي. `10⁻⁷` و`10^-7` و`10 -7`
 * كلهم بيتحولوا لـ`10-7`، و`2⁹` و`2^9` و`2^{9}` كلهم لـ`29`. يعني طالب كتب
 * الصح بصيغة تانية ياخد حقه — التطبيع ده بيوسّع مش بيضيّق.
 *
 * القواعد، وكل واحدة مكتوب هي ليه:
 * - أس مرتفع (`⁹` `²` `ⁿ`) وعلامة الأس (`⁻` `⁺`) بيتحولوا لأس عادي، والأقواس
 *   الحولين الأس بتتشال (`2^{9}` → `29`).
 * - `×` `·` `⋅` → `*`، و`÷` → `/`، وكل أنواع الشرطة (`−` `–` `—`) → `-`.
 * - الإشارة السالبة في الأول بتتحفظ لو بعدها رقم، زي `normalizeAnswer`.
 * - `^` بيتشال بعد كده، فـ`10^-7` و`10 - 7` بيتساووا، لكن `10^7` بيفضل
 *   `107` ومش بيتساوي مع `10-7`. يعني الإشارة والكسر والجذر بيفضلوا فاصلين.
 * - `°` و`%` و`=` و`±` و`{}` `[]` `()` و`،` مش إلزامية: الطالب اللي يكتب
 *   `60` في سؤال إجابته `60°` صح، واللي يكتب `5` في سؤال إجابته `{5}` صح،
 *   واللي يكتب `1/2` في سؤال إجابته `1:2` صح. مش عايزين نخلّي صح يبقى غلط.
 * - `√` بيفضل في الناتج: `√3` مش `3`. الجذر مش زخرفة، هو الفرق بين ١٫٧٣٢ و٣.
 */
const SUPERSCRIPT: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', 'ⁿ': 'n',
};

export const canonicalAnswer = (value: string): string => {
  let s = String(value ?? '')
    .trim()
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
  // الأس المرتفع: ⁻⁷ → ^-7 ، ² → ^2
  s = s.replace(/[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ]+/g, (m) => {
    const neg = m.includes('⁻');
    const digits = [...m].map((c) => SUPERSCRIPT[c] ?? '').join('');
    return '^' + (neg ? '-' : '') + digits;
  });
  // أقواس الأس: ^{9} و ^(9) → ^9
  s = s.replace(/\^\s*[({]\s*([^)}]*?)\s*[)}]/g, '^$1');
  s = s
    .replace(/[×✕·⋅]/g, ' ')
    .replace(/÷/g, ' ')
    // النقطتين تبقى كسر بس لو بين رقمين: 1:2. «أي: القائمين» نقطتين كلام مش كسر.
    .replace(/(?<=\p{N})\s*[:：]\s*(?=\p{N})/gu, '/')
    .replace(/[\u2212\u2013\u2010\u2014]/g, '-')
    .replace(/\^/g, '');

  const chars = [...s];
  const nextAlnum = (i: number): string => {
    for (let j = i + 1; j < chars.length; j++) if (/[\p{L}\p{N}]/u.test(chars[j])) return chars[j];
    return '';
  };
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (/\p{L}|\p{N}/u.test(ch) || ch === '√') { out += ch; continue; }
    if (ch === '.' || ch === '\u066B') {
      // علامة عشرية بس لو اللي بعدها رقم على طول، واللي قبلها رقم
      // أو بداية العدد: 1.5 و.5 و-.5. نقطة آخر الجملة بتتشال.
      const nextCh = chars[i + 1] ?? '';
      if (!/\p{N}/u.test(nextCh)) continue;
      const prevCh = out.slice(-1);
      if (/\p{N}/u.test(prevCh)) { out += '.'; continue; }
      if (!out) { out += '0.'; continue; }
      if (prevCh === '-') { out += '0.'; continue; }
      continue;
    }
    if (ch !== '-') continue;
    const next = nextAlnum(i);
    if (!next) continue;
    if (!out) { if (/\p{N}/u.test(next)) out += '-'; continue; }
    const prev = out.slice(-1);
    // الشرطة تفضل بس لو واحد من الجانبين رقم: x-1 و 10-7 و 20-24.
    // «أبي-حنيفة» الشرطة فيها فاصل كلام، ومش عايزين نطلبها من الطالب.
    const prevOk = /[\p{L}\p{N}]/u.test(prev);
    const nextOk = /[\p{L}\p{N}]/u.test(next);
    if (prevOk && nextOk && (/\p{N}/u.test(prev) || /\p{N}/u.test(next))) out += '-';
  }
  return out;
};

/** السؤال ده بيتصحح لوحده ولا محتاج مراجعة بشر؟ */
export const isAutoMarkable = (q: GeneratedQuestion): boolean =>
  (q.format === 'blank' || q.format === 'mcq') &&
  typeof q.answer === 'string' &&
  q.answer.trim().length > 0;

/** سؤال مقالي إجابته إجابة نموذجية: بيتعرض وبعدين تنكشف إجابته */
export const isOpenQuestion = (q: GeneratedQuestion): boolean => q.format === 'open';

export interface Grade {
  correct: boolean;
  expected: string;
  given: string;
}

/** تصحيح سؤال واحد. الاختيار من متعدد لازم يطابق خيار موجود فعلاً. */
export const gradeAnswer = (q: GeneratedQuestion, given: string): Grade => {
  const expected = q.answer;
  if (q.format === 'mcq' && q.options && q.options.length > 0) {
    // الخيار بيتحدد بمكانه مش بنصه: normalizeAnswer بتشيل الرموز،
    // فـ`T₁ > T₂` و`T₁ < T₂` بيطلعوا نفس النص، والطالب اللي يختار
    // الغلط كان بيتحسبله صح.
    const exact = q.options.indexOf(given);
    const pickedIndex = exact !== -1 ? exact : q.options.findIndex(o => normalizeAnswer(o) === normalizeAnswer(given));
    const expectedIndex = q.options.indexOf(expected);
    if (pickedIndex === -1) return { correct: false, expected, given };
    if (expectedIndex === -1) {
      // الإجابة الصح مش مكتوبة حرفيًا في الخيارات. المقارنة هنا **حرفية** مش
      // بالتطبيع: التطبيع بيشيل الأقواس والإشارات، فـ`R - {3}` و`R - {-3}`
      // بيبقوا نفس النص، والطالب اللي يختار الغلط كان بيتحسبله صح. بنسمح
      // بفرق المسافات وحالة الحرف وبس. الأمان هنا أهم من التساهل: ما نديش حد
      // صح على اختيار غلط.
      return {
        correct: literalAnswerKey(q.options[pickedIndex]) === literalAnswerKey(expected),
        expected,
        given
      };
    }
    return { correct: pickedIndex === expectedIndex || q.options[pickedIndex] === expected, expected, given };
  }
  // السؤال اللي الطالب بيكتب إجابته بإيده بيتقارن بالتطبيع الموسّع، عشان نفس
  // الرقم بصيغة تانية يتحسب صح. الـmcq بيفضل على التطبيع القديم لأنه اختيار
  // من خيارات موجودة، والاختيار نفسه هو اللي بيتحدد.
  const norm = q.format === 'blank' ? canonicalAnswer : normalizeAnswer;
  return { correct: norm(given) === norm(expected), expected, given };
};

export interface QuizResult {
  total: number;
  correct: number;
  wrong: Array<{ question: GeneratedQuestion; given: string }>;
}

export const gradeQuiz = (questions: GeneratedQuestion[], answers: Record<string, string>): QuizResult => {
  let correct = 0;
  const wrong: QuizResult['wrong'] = [];
  for (const q of questions) {
    const given = answers[q.id] ?? '';
    if (gradeAnswer(q, given).correct) correct++;
    else wrong.push({ question: q, given });
  }
  return { total: questions.length, correct, wrong };
};

/** أسئلة درس واحد، بترتيب ثابت (مش عشوائي) عشان الشاشة ما تتغيّرش بين رسمة ورسمة */
export const questionsForLesson = (bank: QuestionBank, lessonId: string): GeneratedQuestion[] =>
  bank.questions.filter(q => q.lessonId === lessonId && isAutoMarkable(q));

/** الأسئلة المقالية (إجابة نموذجية) لدرس واحد، بترتيب ثابت */
export const openQuestionsForLesson = (bank: QuestionBank, lessonId: string): GeneratedQuestion[] =>
  bank.questions.filter(q => q.lessonId === lessonId && isOpenQuestion(q));

/** الدروس اللي عندها أسئلة فعلاً */
export const lessonsWithQuestions = (bank: QuestionBank): LessonSummary[] =>
  bank.perLesson.filter(l => l.count > 0);

/**
 * عدّاد الدرس مقسوم نصين: اللي بيتصحح آليًا، واللي بيتعرض وتنكشف إجابته.
 * الدرس اللي فيه مقالي بس مش درس فاضي، والطالب لازم يشوفه.
 */
export interface LessonCounts {
  graded: number;
  reviewed: number;
}

export const lessonQuestionCounts = (
  bank: QuestionBank,
  lessonId: string,
  hidden?: Set<string>
): LessonCounts => {
  const visible = (q: GeneratedQuestion) => !hidden || !hidden.has(q.id);
  return {
    graded: bank.questions.filter(q => q.lessonId === lessonId && isAutoMarkable(q) && visible(q)).length,
    reviewed: bank.questions.filter(q => q.lessonId === lessonId && isOpenQuestion(q) && visible(q)).length
  };
};

/**
 * السؤال جاي من الكتاب المطبوع ولا مولّد من نص الدرس؟
 *
 * الحقل `source` إلزامي في البنوك الحالية (التحقق بيرفض اللي من غير تصنيف).
 * لو وصل سؤال من غير تصنيف، بنعامله **مؤلَّف** مش مطبوع: مينفعش يظهر للطالب
 * كسؤال وزارة لمجرد إن التصنيف ضاع.
 */
export const isPrintedQuestion = (q: GeneratedQuestion): boolean => q.source === 'printed';
export const isAuthoredQuestion = (q: GeneratedQuestion): boolean => q.source !== 'printed';

/**
 * اسم الكتاب اللي بيتكتب تحت السؤال، أو '' لو السؤال من بنك قديم مفيهوش مصدر.
 *
 * الواجهة الإنجليزية بتاخد الاسم الإنجليزي لو موجود، وإلا العربي؛ والعربية
 * العكس. يعني بنك فيه اسم واحد بس بيبان في الواجهتين، مش في واحدة.
 * الفاضي والمسافات بيتعاملوا كأن الحقل غايب، فمفيش سطر «الكتاب: » عريان.
 */
export const questionSourceBook = (q: GeneratedQuestion, isArabic: boolean): string => {
  const arabic = typeof q.sourceBook === 'string' ? q.sourceBook.trim() : '';
  const english = typeof q.sourceBookEn === 'string' ? q.sourceBookEn.trim() : '';
  return isArabic ? arabic || english : english || arabic;
};

/** أسئلة الدرس مقسومة: المطبوع لوحده، والمؤلَّف لوحده، وكل واحد مصحح/مراجعة */
export interface LessonSourceSplit {
  printed: { graded: GeneratedQuestion[]; reviewed: GeneratedQuestion[] };
  authored: { graded: GeneratedQuestion[]; reviewed: GeneratedQuestion[] };
}

export const questionsBySourceForLesson = (
  bank: QuestionBank,
  lessonId: string,
  hidden?: Set<string>
): LessonSourceSplit => {
  const visible = (q: GeneratedQuestion) => !hidden || !hidden.has(q.id);
  const inLesson = bank.questions.filter(q => q.lessonId === lessonId && visible(q));
  const pick = (printed: boolean) => ({
    graded: inLesson.filter(q => isPrintedQuestion(q) === printed && isAutoMarkable(q)),
    reviewed: inLesson.filter(q => isPrintedQuestion(q) === printed && isOpenQuestion(q))
  });
  return { printed: pick(true), authored: pick(false) };
};

/** عدّاد الدرس لكل مصدر على حدة — الشاشة بتعرض الاتنين منفصلين */
export const lessonSourceCounts = (
  bank: QuestionBank,
  lessonId: string,
  hidden?: Set<string>
): { printed: LessonCounts; authored: LessonCounts } => {
  const split = questionsBySourceForLesson(bank, lessonId, hidden);
  return {
    printed: { graded: split.printed.graded.length, reviewed: split.printed.reviewed.length },
    authored: { graded: split.authored.graded.length, reviewed: split.authored.reviewed.length }
  };
};

/** الدروس اللي عندها أي سؤال، مصحح أو للمراجعة، بترتيب الكتاب */
export const lessonsWithAnyQuestions = (bank: QuestionBank, hidden?: Set<string>): LessonRange[] =>
  (bank.lessons || []).filter(l => {
    const c = lessonQuestionCounts(bank, l.lessonId, hidden);
    return c.graded + c.reviewed > 0;
  });

/**
 * فراغ بيقطع كلمة.
 *
 * الفراغ لازم يستبدل كلمة كاملة. لو حرف واحد ملزوق بالفراغ — ب ل ك (جر) أو
 * و ف (عطف) — الطالب بيشوف حرف عريان ملزوق بالشرطات وما يعرفش هل الإجابة
 * بتحمله ولا لأ، والصفحة بتبان مليانة أخطاء مطبعية: "المتعلقة ب______ الثقافة"
 * و"النصب و______". الحرف مكانه جوه الإجابة ("بحالة"، "والجزم")، والفراغ
 * يستبدل كلمة واحدة. والحروف اللي بتيجي ملزوقة بعد الفراغ معناها إن الفراغ
 * أكل أول الكلمة.
 */
// نفس القاعدة موجودة في scripts/curriculum/validate_bank.py. لو غيّرت واحدة
// غيّر التانية، واختبر الاتنين على tests/fixtures/gap-cases.json.
const GAP = /_{3,}/g;
const SPLIT_AFTER = /_{3,}[\u0621-\u064A]/;
const PARTICLES = 'وفبلك';
// سوابق بتتكتب ملزوقة: الحرف لوحده، أو الحرف + ال (بال/كال/وال/فال)، أو ل+ل
const PREFIX_CLUSTERS = new Set([...PARTICLES, 'ال', 'بال', 'فال', 'كال', 'وال', 'لل']);
const LETTER = /[\u0621-\u064A\u064B-\u0652\u0670\u0640]/;

const isLetter = (ch: string | undefined): boolean => !!ch && LETTER.test(ch);

/**
 * الفراغ بيقطع كلمة؟ بيرجّع المقطع الغلط، أو null.
 *
 * حرف جر أو عطف واحد ملزوق بالفراغ ("و______"، "ب______") هو الشكل الصحيح:
 * الحرف مبيتكتبش لوحده في العربي. المرفوض: حرفين أو أكتر ملزوقين
 * ("ول______"، "بال______")، أو الحرف واقف لوحده بمسافة ("و ______")، أو
 * الفراغ أكل أول الكلمة ("______ية").
 */
const splitGap = (prompt: string): string | null => {
  // التطويل مش عيب في نفسه: "بـ و______" باء جر بتطويل + واو ملزوقة بالفراغ
  // = عربي سليم. العيب لما التطويل يخبّي حرف ملزوق بالفراغ: "لـ______".
  const hidden = /\u0640+\s*_{3,}/.exec(prompt);
  if (hidden) return prompt.slice(Math.max(0, hidden.index - 20), hidden.index + 30);
  const after = SPLIT_AFTER.exec(prompt);
  if (after) return prompt.slice(Math.max(0, after.index - 25), after.index + after[0].length + 15);
  GAP.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = GAP.exec(prompt))) {
    const i = m.index;
    let j = i;
    while (j > 0 && isLetter(prompt[j - 1])) j -= 1;
    const glued = prompt.slice(j, i);
    if (glued) {
      if (!PREFIX_CLUSTERS.has(glued))
        return prompt.slice(Math.max(0, j - 20), i + m[0].length + 15);
    } else {
      let k = i;
      while (k > 0 && /\s/.test(prompt[k - 1])) k -= 1;
      // الواو والفاء حروف عطف بتتكتب لوحدها فالمسافة صح، والباء واللام والكاف
      // بتتلزق باللي بعدها: "ب ______" معناه إن الفراغ أكل "ال".
      if (k > 0 && 'بلك'.includes(prompt[k - 1]) && !(k >= 2 && isLetter(prompt[k - 2])))
        return prompt.slice(Math.max(0, k - 25), i + m[0].length + 15);
    }
  }
  return null;
};

/** مسار صورة سؤال: تحت /questions/ وبامتداد معروف، من غير أي شرطة مائلة طالعة برّه */
export const IMAGE_PATH = /^\/questions\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\/[A-Za-z0-9._-]+\.(webp|jpe?g|png)$/;


const LANGUAGE_BANKS = ['second-french', 'second-spanish', 'second-chinese',
  'second-italian', 'second-german', 'second-english', 'english', 'french'];

const spellingGapAllowed = (bookKey: string, q: GeneratedQuestion): boolean => {
  const answer = (q.answer || '').replace(/\s+/g, '');
  return LANGUAGE_BANKS.some(tag => (bookKey || '').includes(tag))
    && answer.length >= 1 && answer.length <= 3;
};

/** بنك ناقص (سؤال من غير إجابة، أو إجابة من غير سؤال) بيترفض قبل ما يوصل للطالب */
export const validateBank = (bank: QuestionBank): string[] => {
  const problems: string[] = [];
  if (!bank.generated) problems.push('bank is not marked as generated');
  for (const q of bank.questions) {
    if (!q.answer || !q.answer.trim()) problems.push(`question without an answer: ${q.id}`);
    if (!q.generated) problems.push(`question not marked as generated: ${q.id}`);
    if (q.format === 'mcq' && (!q.options || q.options.length < 2)) problems.push(`mcq without options: ${q.id}`);
    if (q.format === 'mcq' && q.options && !q.options.some(o => normalizeOption(o) === normalizeOption(q.answer)))
      problems.push(`mcq answer is not one of its options: ${q.id}`);
    if (q.format === 'open' && q.options && q.options.length > 0)
      problems.push(`open question carries options: ${q.id}`);
    if (q.format !== 'blank' && q.format !== 'mcq' && q.format !== 'open')
      problems.push(`unsupported format: ${q.id}`);
    if (q.source !== 'printed' && q.source !== 'authored' && q.source !== 'ocr-generated')
      problems.push(`question without a source label: ${q.id}`);
    if (q.answerSource !== undefined && !ANSWER_SOURCES.includes(q.answerSource))
      problems.push(`unknown answerSource: ${q.id}`);
    // الفقرة اللي السؤال بيعتمد عليها: لو موجودة لازم نص حقيقي مش فراغ ولا حاجة طويلة بلا معنى
    if (q.passage !== undefined && q.passage !== null) {
      if (typeof q.passage !== 'string' || q.passage.trim().length < 20)
        problems.push(`passage too short: ${q.id}`);
      else if (q.passage.length > 4000)
        problems.push(`passage too long: ${q.id}`);
    }
    if (q.image !== undefined) {
      // المسار لازم يكون تحت مجلد الأصول وبامتداد صورة معروفة، عشان مفيش صورة
      // من برّه الريبو ولا ملف مش صورة يتعرض للطالب
      if (typeof q.image !== 'string' || !IMAGE_PATH.test(q.image) || q.image.includes('..'))
        problems.push(`bad image path: ${q.id}`);
    }
    if (q.format === 'blank') {
      if (!q.prompt.includes('______')) problems.push(`blank without a gap: ${q.id}`);
      // تمرين الرسم الكتابي/الإملاء: الفراغ جوه الكلمة هو التمرين نفسه
      // ("ba______kets" والإجابة "s"). مسموح بقاعدة مقيّدة: الإجابة ١-٣ حروف
      // والبنك بنك لغات. أي شرط مش متحقق، القاعدة العادية هي اللي تشتغل.
      else if (splitGap(q.prompt) && !spellingGapAllowed(bank.bookKey, q))
        problems.push(`blank splits a word: ${q.id}`);
    }
    // التطويل (U+0640) بيخبّي الحرف الملزوق بالفراغ: "بـ ______" بيبان كأنه كلمة
    // لوحده لأي فحص بيدوّر على حرف + مسافة. مفيش سبب مشروع ليه في سؤال بنكتبه.
    if (q.prompt.includes('\u0640') || (q.answer || '').includes('\u0640'))
      problems.push(`question contains a tatweel (U+0640): ${q.id}`);
  }
  return problems;
};

/**
 * الدرس اللي بيغطي أكبر جزء من نطاق صفحات الجلسة.
 *
 * الجلسة في خطة الطالب معاها `pageFrom`/`pageTo` بس، مفيش lessonId.
 * فبدل ما نخترع جدول ربط ثابت، بنسأل الكتاب نفسه: أنهي درس صفحاته
 * بتتقاطع أكتر مع الجلسة. لو مفيش تقاطع خالص بنرجّع null، والزرار مش بيظهر.
 */
export const lessonForPages = (
  bank: QuestionBank,
  pageFrom: number,
  pageTo: number
): LessonRange | null => {
  if (!bank.lessons || bank.lessons.length === 0) return null;
  const from = Math.min(pageFrom, pageTo);
  const to = Math.max(pageFrom, pageTo);
  let best: { lesson: LessonRange; overlap: number } | null = null;
  for (const lesson of bank.lessons) {
    const overlap = Math.min(to, lesson.pageTo) - Math.max(from, lesson.printedPage) + 1;
    if (overlap <= 0) continue;
    if (!best || overlap > best.overlap) best = { lesson, overlap };
  }
  return best ? best.lesson : null;
};

/** الأسئلة المتاحة لدرس بعد استبعاد اللي الإدارة شالتها */
export const visibleQuestionsForLesson = (
  bank: QuestionBank,
  lessonId: string,
  hidden: Set<string>
): GeneratedQuestion[] => questionsForLesson(bank, lessonId).filter(q => !hidden.has(q.id));

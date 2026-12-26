/**
 * إشارات جودة بنك الأسئلة لطابور مراجعة المدرس.
 *
 * كل إشارة هنا عن السؤال نفسه: نصه واختياراته وإجابته وصفحة مصدره وتكراره
 * جوّه الدرس. مفيش أي بيانات طلبة ولا نتائج إجابات، لأن المدرس بيراجع
 * وبيضيف أسئلة بس ومش مرتبط بالطلبة. ومفيش حقل صعوبة في البنك أصلًا،
 * فمش بنخترع توزيع صعوبة من عندنا.
 *
 * الحدود متعايرة على البنك الحقيقي (حوالي ٨٠ ألف سؤال) عشان الإشارة
 * تبقى تستاهل بصّة، مش ضوضاء: الاختيارات الرقمية بس مثلًا مش علامة،
 * لأنها طبيعية في الرياضة والفيزيا، وسؤال الاختيار باختيارين بس طبيعي
 * في صح وغلط. اللي بيتلقط هو اللي بيبوّظ السؤال فعلًا أو بيخليه يتخمّن.
 *
 * منطق خالص من غير Firebase ولا React، وبيتحمّل أسئلة بايظة الشكل
 * (حقول ناقصة أو أنواع غلط) من غير ما يوقع الشاشة.
 */
import { literalAnswerKey, normalizeAnswer } from './questions';
import { normalizeSearchText, type LessonQueueItem } from './teacherReviewQueue';

/** الحقول اللي الجودة بتبص عليها بس، وكلها ممكن تيجي ناقصة أو بايظة */
export interface QualityQuestionInput {
  id?: unknown;
  lessonId?: unknown;
  format?: unknown;
  prompt?: unknown;
  options?: unknown;
  answer?: unknown;
  sourcePage?: unknown;
  source?: unknown;
  image?: unknown;
  figure?: unknown;
}

export type QualitySeverity = 'high' | 'medium' | 'low';

export type QualityFlagCode =
  | 'prompt-missing'
  | 'prompt-too-short'
  | 'prompt-very-long'
  | 'answer-missing'
  | 'options-few'
  | 'option-empty'
  | 'options-duplicate'
  | 'answer-not-in-options'
  | 'answer-longest'
  | 'open-with-options'
  | 'blank-no-gap'
  | 'blank-answer-long'
  | 'answer-in-prompt'
  | 'open-answer-short'
  | 'figure-missing-image'
  | 'missing-page'
  | 'missing-source'
  | 'duplicate-stem'
  | 'near-duplicate-stem'
  | 'answer-position-bias'
  | 'single-format-lesson';

export interface QualityFlag {
  code: QualityFlagCode;
  severity: QualitySeverity;
  /** السؤال التاني في حالة التكرار، عشان المدرس يقارن بنفسه */
  relatedId?: string;
}

export const QUALITY_FLAG_LABEL: Record<QualityFlagCode, { ar: string; en: string }> = {
  'prompt-missing': { ar: 'نص السؤال فاضي', en: 'Question text is empty' },
  'prompt-too-short': { ar: 'نص السؤال قصير قوي، يمكن مقصوص', en: 'Question text is very short, maybe cut off' },
  'prompt-very-long': { ar: 'نص السؤال طويل قوي، يمكن سؤالين في واحد', en: 'Question text is very long, maybe two questions in one' },
  'answer-missing': { ar: 'مفيش إجابة صح', en: 'No correct answer' },
  'options-few': { ar: 'الاختيارات أقل من اتنين', en: 'Fewer than two options' },
  'option-empty': { ar: 'فيه اختيار فاضي', en: 'An option is empty' },
  'options-duplicate': { ar: 'فيه اختيار مكرر', en: 'An option is repeated' },
  'answer-not-in-options': { ar: 'الإجابة الصح مش من الاختيارات، فالسؤال مش هيتصحح صح أبدًا', en: 'The correct answer is not one of the options, so it can never grade as correct' },
  'answer-longest': { ar: 'الإجابة الصح أطول بكتير من باقي الاختيارات، فبتتخمّن', en: 'The correct answer is far longer than the other options, so it can be guessed' },
  'open-with-options': { ar: 'سؤال مقالي وشايل اختيارات', en: 'Open question carrying options' },
  'blank-no-gap': { ar: 'سؤال أكمل من غير فراغ', en: 'Fill-in question without a gap' },
  'blank-answer-long': { ar: 'إجابة أكمل طويلة قوي على فراغ واحد', en: 'Fill-in answer is very long for one gap' },
  'answer-in-prompt': { ar: 'الإجابة مكتوبة في نص السؤال نفسه', en: 'The answer is written inside the question text' },
  'open-answer-short': { ar: 'الإجابة النموذجية قصيرة قوي على سؤال مقالي', en: 'Model answer is very short for an open question' },
  'figure-missing-image': { ar: 'السؤال بيشاور على شكل ومفيش صورة معاه', en: 'The question points to a figure but has no image' },
  'missing-page': { ar: 'مفيش صفحة كتاب للسؤال', en: 'No book page for this question' },
  'missing-source': { ar: 'مصدر السؤال مش متصنّف (من الكتاب ولا مولّد)', en: 'Question source is not labelled (printed or generated)' },
  'duplicate-stem': { ar: 'نفس نص السؤال مكرر في الدرس', en: 'Same question text repeated in this lesson' },
  'near-duplicate-stem': { ar: 'فيه سؤال قريب قوي من ده في الدرس', en: 'A very similar question exists in this lesson' },
  'answer-position-bias': { ar: 'الإجابة الصح في نفس مكان الاختيار أغلب الوقت، فبتتخمّن', en: 'The correct answer sits in the same option slot most of the time' },
  'single-format-lesson': { ar: 'كل أسئلة الدرس من نوع واحد', en: 'Every question in this lesson is the same type' }
};

const SEVERITY_WEIGHT: Record<QualitySeverity, number> = { high: 10, medium: 4, low: 1 };
const SEVERITY_RANK: Record<QualitySeverity, number> = { high: 0, medium: 1, low: 2 };

const asText = (value: unknown): string => (typeof value === 'string' ? value : '');
const asOptions = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(option => (typeof option === 'string' ? option : '')) : [];

/** السؤال بيشاور على شكل في الكتاب؟ */
const FIGURE_REFERENCE =
  /الشكل\s+(المقابل|التالي|الموضح|الآتي)|في\s+الشكل|الرسم\s+البياني\s+المقابل|الصورة\s+المقابلة|الجدول\s+المقابل/;

/**
 * علامات سؤال واحد من محتواه بس، من غير مقارنة بباقي الدرس.
 * التكرار بيتحسب في `analyzeLessonQuestions` لأنه محتاج الدرس كله.
 */
export const analyzeQuestion = (input: QualityQuestionInput | null | undefined): QualityFlag[] => {
  const question: QualityQuestionInput = input && typeof input === 'object' ? input : {};
  const flags: QualityFlag[] = [];
  const add = (code: QualityFlagCode, severity: QualitySeverity) => flags.push({ code, severity });

  const prompt = asText(question.prompt).trim();
  const answer = asText(question.answer).trim();
  const format = asText(question.format);
  const options = asOptions(question.options);

  // حروف وأرقام النص بس، من غير فراغ أكمل ولا علامات ترقيم
  const promptLetters = prompt.replace(/_{3,}/g, '').replace(/[^\p{L}\p{N}]/gu, '').length;
  if (!prompt) add('prompt-missing', 'high');
  else if (promptLetters < 8) add('prompt-too-short', 'medium');
  if (prompt.length > 400) add('prompt-very-long', 'low');

  if (!answer) add('answer-missing', 'high');

  if (format === 'mcq') {
    const filled = options.map(option => option.trim()).filter(Boolean);
    if (filled.length < 2) {
      add('options-few', 'high');
    } else {
      if (filled.length !== options.length) add('option-empty', 'high');
      const normalized = filled.map(option => normalizeAnswer(option));
      // التكرار الحقيقي بيتقاس بمفتاح بيحافظ على الرموز: `T1 > T2` و`T1 < T2`
      // مش تكرار (الرمز هو الإجابة)، و`2.5` و`25` مش تكرار. `normalizeAnswer`
      // بيشيل الاتنين فكان بيعلّم أسئلة صح كتكرار ويعلّم المدرّس ما يثقش في
      // الشاشة. باقي الفحوصات تحت لسه على `normalizeAnswer` زي ما هي.
      const literal = filled.map(option => literalAnswerKey(option));
      if (new Set(literal).size !== literal.length) add('options-duplicate', 'high');
      if (answer && !normalized.includes(normalizeAnswer(answer))) {
        add('answer-not-in-options', 'high');
      } else if (answer && filled.length >= 3) {
        // الإجابة أطول بكتير من أطول اختيار تاني: علامة تخمين كلاسيكية.
        // الحد ضيّق عن قصد (٦٠ حرف ومرتين ونص وفرق ٤٠) عشان الإجابة
        // الشارحة الطبيعية ما تتلقطش.
        const answerIndex = normalized.indexOf(normalizeAnswer(answer));
        const lengths = filled.map(option => option.length);
        const longestOther = Math.max(...lengths.filter((_, index) => index !== answerIndex));
        const answerLength = lengths[answerIndex];
        if (answerLength >= 60 && answerLength >= 2.5 * longestOther && answerLength - longestOther >= 40) {
          add('answer-longest', 'low');
        }
      }
    }
  }

  if (format === 'open') {
    if (options.some(option => option.trim())) add('open-with-options', 'medium');
    if (answer && answer.length < 10) add('open-answer-short', 'low');
  }

  if (format === 'blank') {
    if (prompt && !prompt.includes('______')) add('blank-no-gap', 'high');
    if (answer.split(/\s+/).filter(Boolean).length > 6) add('blank-answer-long', 'low');
    // الإجابة مكتوبة في النص نفسه تسريب، بس في أكمل بس: في الاختيار
    // من متعدد طبيعي إن النص يسمّي الحاجة اللي الإجابة عنها.
    const normalizedAnswer = normalizeSearchText(answer);
    if (
      normalizedAnswer.length >= 5 &&
      /[^\d\s]/.test(normalizedAnswer) &&
      normalizeSearchText(prompt.replace(/_{3,}/g, ' ')).includes(normalizedAnswer)
    ) {
      // بسيطة مش متوسطة: الكلمة ممكن تتكرر في النص بشكل طبيعي
      // («مثل ______ ... سائر الجسد») والمدرس هو اللي يحكم
      add('answer-in-prompt', 'low');
    }
  }

  const hasImage = typeof question.image === 'string' && question.image.trim().length > 0;
  if (!hasImage && (FIGURE_REFERENCE.test(prompt) || asText(question.figure).trim())) {
    add('figure-missing-image', 'medium');
  }

  const page = typeof question.sourcePage === 'number' ? question.sourcePage : Number(question.sourcePage);
  if (!Number.isInteger(page) || page <= 0) add('missing-page', 'low');

  const source = asText(question.source);
  if (source !== 'printed' && source !== 'authored' && source !== 'ocr-generated') {
    add('missing-source', 'low');
  }

  return flags.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
};

export interface QuestionQuality {
  questionId: string;
  flags: QualityFlag[];
  /** مجموع أوزان العلامات: العالي ١٠ والمتوسط ٤ والبسيط ١ */
  score: number;
  worst: QualitySeverity | null;
  needsFix: boolean;
}

const qualityOf = (questionId: string, flags: QualityFlag[]): QuestionQuality => ({
  questionId,
  flags,
  score: flags.reduce((sum, flag) => sum + SEVERITY_WEIGHT[flag.severity], 0),
  worst: flags.length
    ? flags.reduce((worst, flag) =>
        SEVERITY_RANK[flag.severity] < SEVERITY_RANK[worst] ? flag.severity : worst, flags[0].severity)
    : null,
  needsFix: flags.length > 0
});

const tokenSet = (value: string): Set<string> =>
  new Set(normalizeSearchText(value).split(' ').filter(Boolean));

/**
 * جودة أسئلة درس واحد: علامات المحتوى زائد التكرار جوّه الدرس.
 * التطابق بعد التطبيع العربي (همزات وتاء مربوطة وتشكيل وأرقام عربية)،
 * فـ«الإجابة» و«الاجابه» نفس السؤال. القريب قوي (٩٠٪ من كلمات الأقصر
 * موجودة في التاني، وبحد أدنى ٦ كلمات) بيتنبّه عليه بدرجة أقل، وبشرط
 * نفس الإجابة: أسئلة القالب الواحد اللي بتغيّر رقم أو كلمة وإجابتها
 * بتتغير تدريب مقصود، إنما نفس النص تقريبًا ونفس الإجابة تكرار فعلي.
 * من غير الشرط ده العلامة بتطلع على حوالي ٩ آلاف سؤال في البنك الحقيقي.
 */
export const analyzeLessonQuestions = (
  questions: (QualityQuestionInput | null | undefined)[]
): Map<string, QuestionQuality> => {
  const rows = (Array.isArray(questions) ? questions : [])
    .filter((question): question is QualityQuestionInput => !!question && typeof question === 'object')
    .map(question => ({
      id: asText(question.id),
      prompt: asText(question.prompt),
      answer: normalizeAnswer(asText(question.answer)),
      flags: analyzeQuestion(question)
    }))
    .filter(row => row.id);

  const normalized = rows.map(row => normalizeSearchText(row.prompt));
  const tokens = rows.map(row => tokenSet(row.prompt));

  for (let i = 0; i < rows.length; i++) {
    if (!normalized[i]) continue;
    let exactId: string | null = null;
    let nearId: string | null = null;
    let nearScore = 0;
    for (let j = 0; j < rows.length; j++) {
      if (i === j || !normalized[j]) continue;
      if (normalized[i] === normalized[j]) {
        exactId = rows[j].id;
        break;
      }
      if (!rows[i].answer || rows[i].answer !== rows[j].answer) continue;
      const smaller = Math.min(tokens[i].size, tokens[j].size);
      if (smaller < 6) continue;
      let shared = 0;
      for (const token of tokens[i]) if (tokens[j].has(token)) shared += 1;
      const containment = shared / smaller;
      if (containment >= 0.9 && containment > nearScore) {
        nearScore = containment;
        nearId = rows[j].id;
      }
    }
    if (exactId) rows[i].flags.push({ code: 'duplicate-stem', severity: 'medium', relatedId: exactId });
    else if (nearId) rows[i].flags.push({ code: 'near-duplicate-stem', severity: 'low', relatedId: nearId });
    rows[i].flags.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  }

  return new Map(rows.map(row => [row.id, qualityOf(row.id, row.flags)]));
};

export interface LessonQuality {
  lessonId: string;
  total: number;
  /** أسئلة عليها علامة واحدة على الأقل */
  needsFix: number;
  /** أسئلة عليها علامة عالية */
  serious: number;
  flagCount: number;
  score: number;
  worst: QualitySeverity | null;
  byCode: Partial<Record<QualityFlagCode, number>>;
  /** علامات على الدرس كله مش على سؤال بعينه */
  lessonFlags: QualityFlag[];
}

/**
 * علامات الدرس كله: مكان الإجابة الصح ثابت أغلب الوقت، أو الدرس كله
 * نوع واحد. دي ملاحظات تركيب، مش أخطاء في سؤال بعينه، فوزنها بسيط
 * ومش بتتحسب في `needsFix`.
 */
const lessonLevelFlags = (questions: QualityQuestionInput[]): QualityFlag[] => {
  const flags: QualityFlag[] = [];
  const positions = new Map<number, number>();
  let placed = 0;
  for (const question of questions) {
    if (asText(question.format) !== 'mcq') continue;
    const options = asOptions(question.options).map(option => option.trim()).filter(Boolean);
    const answer = asText(question.answer).trim();
    if (options.length < 3 || !answer) continue;
    const index = options.findIndex(option => normalizeAnswer(option) === normalizeAnswer(answer));
    if (index < 0) continue;
    positions.set(index, (positions.get(index) ?? 0) + 1);
    placed += 1;
  }
  if (placed >= 8) {
    const top = Math.max(...positions.values());
    if (top / placed >= 0.7) flags.push({ code: 'answer-position-bias', severity: 'low' });
  }
  const formats = new Set(questions.map(question => asText(question.format)).filter(Boolean));
  if (questions.length >= 10 && formats.size === 1) {
    flags.push({ code: 'single-format-lesson', severity: 'low' });
  }
  return flags;
};

/** جودة كل درس في كتاب، من أسئلة البنك بعد تعديلات المدرسين */
export const analyzeBankQuestions = (
  questions: (QualityQuestionInput | null | undefined)[]
): Map<string, LessonQuality> => {
  const byLesson = new Map<string, QualityQuestionInput[]>();
  for (const question of Array.isArray(questions) ? questions : []) {
    if (!question || typeof question !== 'object') continue;
    const lessonId = asText(question.lessonId);
    if (!lessonId) continue;
    const rows = byLesson.get(lessonId) ?? [];
    rows.push(question);
    byLesson.set(lessonId, rows);
  }

  const out = new Map<string, LessonQuality>();
  for (const [lessonId, rows] of byLesson) {
    const perQuestion = analyzeLessonQuestions(rows);
    const lessonFlags = lessonLevelFlags(rows);
    const byCode: Partial<Record<QualityFlagCode, number>> = {};
    let needsFix = 0;
    let serious = 0;
    let flagCount = 0;
    let score = lessonFlags.reduce((sum, flag) => sum + SEVERITY_WEIGHT[flag.severity], 0);
    let worst: QualitySeverity | null = lessonFlags.length ? 'low' : null;
    for (const quality of perQuestion.values()) {
      if (quality.needsFix) needsFix += 1;
      if (quality.worst === 'high') serious += 1;
      flagCount += quality.flags.length;
      score += quality.score;
      if (quality.worst && (!worst || SEVERITY_RANK[quality.worst] < SEVERITY_RANK[worst])) {
        worst = quality.worst;
      }
      for (const flag of quality.flags) byCode[flag.code] = (byCode[flag.code] ?? 0) + 1;
    }
    out.set(lessonId, {
      lessonId,
      total: rows.length,
      needsFix,
      serious,
      flagCount,
      score,
      worst,
      byCode,
      lessonFlags
    });
  }
  return out;
};

/**
 * ترتيب طابور الدروس بالجودة من غير ما نكسر أولوية المراجعة:
 * مجموعات الحالة زي ما هي (محتاج رجوع، لسه ما اتفتحش، بدأ، خلص، فاضي)،
 * وجوّه كل مجموعة اللي جودته أسوأ ييجي الأول، وبعدها ترتيب الكتاب.
 * درس مفيش عنه بيانات جودة بياخد صفر، فبيفضل في مكانه بالترتيب الأصلي.
 */
export const orderQueueByQuality = (
  items: LessonQueueItem[],
  qualityByLesson: Map<string, LessonQuality>
): LessonQueueItem[] => {
  const stateRank = (item: LessonQueueItem): number =>
    item.state === 'attention' ? 0
      : item.state === 'untouched' ? 1
        : item.state === 'in-progress' ? 2
          : item.state === 'done' ? 3
            : 4;
  const scoreOf = (item: LessonQueueItem): number =>
    qualityByLesson.get(item.lesson.lessonId)?.score ?? 0;
  return [...items].sort(
    (a, b) =>
      stateRank(a) - stateRank(b) ||
      scoreOf(b) - scoreOf(a) ||
      a.bookIndex - b.bookIndex
  );
};

/** أسئلة الدرس مرتبة الأسوأ جودة الأول، والباقي بترتيبه الأصلي */
export const orderQuestionsByQuality = <T extends { id: string }>(
  questions: T[],
  qualityById: Map<string, QuestionQuality>
): T[] =>
  questions
    .map((question, index) => ({ question, index, score: qualityById.get(question.id)?.score ?? 0 }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(row => row.question);

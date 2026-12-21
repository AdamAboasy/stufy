/**
 * مساعد الكتاب: الطالب يسأل «فين قانون أوم في كتاب الوزارة؟» أو «إيه
 * الدرس اللي بيشرح المقاومة النوعية؟» والمساعد يرد من بياناته هو بس:
 * منهجه ومانيفست بنك الأسئلة (عناوين الدروس وأبوابها وصفحاتها وأعداد
 * أسئلتها) عن طريق فهرس `lessonSearch` الموجود.
 *
 * ده استرجاع (retrieval) مش ذكاء توليدي، وحدوده صريحة:
 * - مفيش أي API خارجي ومفيش شرح مخترع: الرد هو الدرس المطابق ومكانه
 *   وصفحة الكتاب لو البيانات قايلاها، وغياب الصفحة بيتقال زي ما هو.
 * - البنوك نفسها ما بتتحمّلش هنا أبدًا. عدد الأسئلة من المانيفست،
 *   والأسئلة العينة بتتطابق بس لو الشاشة معاها أسئلة محمّلة أصلًا
 *   وبعتتها؛ فتح الدرس بيحمّل بنكه بنفس مسار الكويز الموجود.
 * - مفيش درجات ولا نسب ولا مدرس في الصورة: المساعد بيقول المعلومة
 *   فين، مش الطالب عمل فيها إيه.
 * - الثقة تسمية صادقة من قوة المطابقة نفسها (عبارة كاملة في العنوان
 *   غير كلمة واحدة في الباب)، و«مفيش مطابقة» رد كامل مش فشل مخفي.
 *
 * منطق خالص من غير React ولا Firebase، عشان يتختبر لوحده.
 */
import {
  normalizeSearchText,
  searchLessonIndex,
  type LessonSearchIndex,
  type LessonSearchResult
} from './lessonSearch.ts';
import type { StudySession } from '../types/index.ts';

/** نية السؤال زي ما الطالب صاغه: مكان في الكتاب، شرح، أو سؤال عام */
export type BookQuestionIntent = 'where' | 'explain' | 'general';

/** قوة المطابقة: عبارة في العنوان، مطابقة جزئية، أو مفيش حاجة خالص */
export type BookAnswerConfidence = 'strong' | 'weak' | 'none';

export interface ParsedBookQuestion {
  /** السؤال زي ما اتكتب بعد تنضيف المسافات */
  raw: string;
  intent: BookQuestionIntent;
  /** الكلمات اللي هتتدوّر فعلًا، مطبّعة وبترتيب ظهورها ومن غير تكرار */
  keywords: string[];
  /** الكلمات كعبارة واحدة للبحث عن المطابقة الكاملة الأول */
  phrase: string;
}

/**
 * كلمات السؤال والحشو اللي بتتشال قبل البحث، بصيغتها المطبّعة
 * (`normalizeSearchText` بيحوّل ة له وإيه لإيه... إلخ). القايمة مقصودة
 * قصيرة ومحافظة: كلمة ممكن تكون جزء من عنوان درس ما بتتشالش، عشان
 * «قانون» و«قاعدة» يفضلوا كلمات بحث، وكلمات الإطار («درس» و«باب»
 * و«كتاب») بتتشال لأنها في كل سؤال تقريبًا ومش موضوعه.
 */
const QUESTION_WORDS = new Set([
  // عربي فصيح ومصري
  'ما', 'ماذا', 'ايه', 'اي', 'ليه', 'لماذا', 'ازاي', 'كيف', 'فين', 'اين',
  'امتي', 'متي', 'مين', 'من', 'هل', 'اشرح', 'شرح', 'عرف', 'يعني',
  'صفحة', 'صفحه', 'صفحات', 'كتاب', 'الوزاره', 'وزاره', 'الدرس', 'درس',
  'اللي', 'الذي', 'التي', 'بيشرح', 'بيتكلم', 'يتكلم', 'عن', 'في', 'من',
  'علي', 'الي', 'هو', 'هي', 'ده', 'دي', 'دا', 'كده', 'عايز', 'عاوز',
  'اعرف', 'اعرفها', 'الاقي', 'الاقيه', 'الاقيها', 'موجود', 'موجوده',
  'مكان', 'مكانه', 'مكانها', 'بيغطي', 'يغطي', 'بيتناول', 'يتناول',
  'لي', 'لنا', 'عندي', 'معايا', 'محتاج', 'محتاجه', 'ساعدني', 'قولي', 'قول', 'وريني', 'اريد',
  'ابحث', 'دور', 'دوّر', 'بحث', 'المنهج', 'منهج', 'المقرر', 'مقرر',
  'الترم', 'ترم', 'الفصل', 'فصل', 'الباب', 'باب', 'الوحده', 'وحده',
  'و', 'او', 'ثم', 'بس', 'طيب', 'لو', 'سمحت', 'فضلك',
  'الطالب', 'للثانويه', 'الثانويه', 'ثانويه', 'العامه',
  // إنجليزي
  'what', 'where', 'which', 'how', 'why', 'when', 'who', 'explain',
  'define', 'page', 'pages', 'book', 'ministry', 'lesson', 'chapter',
  'covers', 'cover', 'about', 'the', 'a', 'an', 'is', 'are', 'in',
  'of', 'to', 'me', 'find', 'show', 'tell', 'i', 'want', 'need',
  'curriculum', 'syllabus'
]);

/** كلمات بتدل إن الطالب بيسأل عن مكان في الكتاب أو صفحة */
const WHERE_WORDS = new Set([
  'فين', 'اين', 'صفحة', 'صفحه', 'صفحات', 'مكان', 'مكانه', 'مكانها',
  'الاقي', 'الاقيه', 'الاقيها', 'موجود', 'موجوده', 'where', 'page', 'pages'
]);

/** كلمات بتدل إن الطالب عايز شرح، والمساعد بيوجّهه للدرس مش بيشرح */
const EXPLAIN_WORDS = new Set([
  'اشرح', 'شرح', 'عرف', 'يعني', 'ازاي', 'كيف', 'ليه', 'لماذا',
  'explain', 'define', 'how', 'why'
]);

/** أطول سؤال بيتعامل معاه المساعد؛ الزيادة بتتقص قبل أي بحث */
export const MAX_BOOK_QUESTION_LENGTH = 300;
/** سقف الكلمات اللي بتتدوّر، عشان سؤال طويل ما يبقاش بحث في المنهج كله */
export const MAX_BOOK_KEYWORDS = 8;
/** أقل طول كلمة بحث، زي بحث الدروس بالظبط */
export const MIN_BOOK_KEYWORD_LENGTH = 2;

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * تحليل سؤال الطالب: نشيل كلمات السؤال والحشو ونسيب كلمات الموضوع.
 * سؤال من كلمات سؤال بس («فين الدرس؟») بيرجع من غير كلمات، وده رد
 * صادق مش خطأ: مفيش موضوع يتدوّر عليه أصلًا.
 */
export const parseBookQuestion = (input: unknown): ParsedBookQuestion => {
  const raw = asText(input).slice(0, MAX_BOOK_QUESTION_LENGTH);
  const tokens = normalizeSearchText(raw).split(' ').filter(Boolean);
  let intent: BookQuestionIntent = 'general';
  if (tokens.some(token => WHERE_WORDS.has(token))) intent = 'where';
  else if (tokens.some(token => EXPLAIN_WORDS.has(token))) intent = 'explain';

  const keywords: string[] = [];
  for (const token of tokens) {
    if (token.length < MIN_BOOK_KEYWORD_LENGTH) continue;
    if (QUESTION_WORDS.has(token)) continue;
    // أرقام لوحدها (رقم صفحة أو سنة) مش موضوع بحث
    if (/^\d+$/.test(token)) continue;
    if (!keywords.includes(token)) keywords.push(token);
    if (keywords.length >= MAX_BOOK_KEYWORDS) break;
  }
  return { raw, intent, keywords, phrase: keywords.join(' ') };
};

/** سؤال عينة جاهز عند الشاشة أصلًا (بنك محمّل لسبب تاني)، مش بيتحمّل هنا */
export interface BookSampleQuestion {
  id: string;
  prompt: string;
  /** هوية درس البنك لو معروفة؛ غيابها معناه السؤال مش مربوط بدرس */
  lessonId?: string;
}

export interface BookAnswerLesson extends LessonSearchResult {
  /** كلمات السؤال اللي طابقت الدرس ده فعلًا */
  matchedKeywords: string[];
  /** صفحة الكتاب معروفة من البيانات ولا لأ، من غير تخمين */
  hasPageReference: boolean;
  /** أسئلة الدرس الظاهرة من المانيفست؛ غايب = الدرس مش في البنك */
  sampleQuestionCount?: number;
}

export interface BookAnswer {
  parsed: ParsedBookQuestion;
  confidence: BookAnswerConfidence;
  /** أفضل درس مطابق، وغيابه هو حالة «مفيش مطابقة» نفسها */
  best?: BookAnswerLesson;
  /** دروس قريبة بعد الأفضل، بترتيب قوة المطابقة */
  related: BookAnswerLesson[];
  /** أسئلة عينة مطابقة من اللي الشاشة بعتته، لدرس الأفضل بس */
  sampleQuestions: BookSampleQuestion[];
  /**
   * كلمات يقترحها المساعد لما مفيش مطابقة: كلمات الطالب نفسها واحدة
   * واحدة، عشان يجرب كلمة أضيق من اسم الدرس بدل ما نخترع له مصطلحات.
   */
  suggestionTerms: string[];
}

export interface BookAnswerOptions {
  sessions?: StudySession[] | null;
  today?: string;
  /** أسئلة محمّلة أصلًا عند الشاشة؛ المساعد ما بيحمّلش بنوك بنفسه */
  sampleQuestions?: BookSampleQuestion[] | null;
  /** سقف الدروس القريبة بعد الأفضل */
  relatedLimit?: number;
}

const DEFAULT_RELATED_LIMIT = 4;
const MAX_RELATED_LIMIT = 8;
const MAX_SAMPLE_QUESTIONS = 3;
/** نتائج كل بحث فرعي: كفاية للترتيب من غير ما نسحب المنهج كله */
const PER_QUERY_LIMIT = 20;

const clampRelated = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_RELATED_LIMIT;
  return Math.min(MAX_RELATED_LIMIT, Math.max(0, Math.floor(n)));
};

interface ScoredLesson {
  result: LessonSearchResult;
  score: number;
  matched: Set<string>;
  phraseRank: number | null;
  bestRank: number;
  order: number;
}

/**
 * إجابة المساعد من فهرس بحث الدروس المبني: بحث بالعبارة الكاملة الأول
 * وبعدها كل كلمة لوحدها، والترتيب بيكافئ تغطية كلمات أكتر ومطابقة
 * العنوان قبل الباب والمادة. مفيش كلمات أو مفيش نتائج = ثقة «none»
 * مع اقتراحات من كلمات الطالب، مش إجابة متلفقة.
 */
export const answerBookQuestion = (
  index: LessonSearchIndex | null | undefined,
  input: unknown,
  options: BookAnswerOptions = {}
): BookAnswer => {
  const parsed = parseBookQuestion(input);
  const empty: BookAnswer = {
    parsed,
    confidence: 'none',
    related: [],
    sampleQuestions: [],
    suggestionTerms: parsed.keywords
  };
  if (!index || parsed.keywords.length === 0) return empty;

  const searchOptions = {
    sessions: options.sessions ?? undefined,
    today: options.today,
    limit: PER_QUERY_LIMIT
  };
  const scored = new Map<string, ScoredLesson>();
  let order = 0;
  const addHits = (hits: LessonSearchResult[], keyword: string | null) => {
    for (const hit of hits) {
      const entry =
        scored.get(hit.id) ??
        ({ result: hit, score: 0, matched: new Set<string>(), phraseRank: null, bestRank: hit.rank, order: order++ } as ScoredLesson);
      // rank بحث الدروس: 0 عنوان مطابق، 1 بداية عنوان، 2 جوّه العنوان، 3 باب/مادة
      entry.score += (4 - Math.min(3, Math.max(0, hit.rank))) * (keyword === null ? 3 : 1);
      entry.bestRank = Math.min(entry.bestRank, hit.rank);
      if (keyword === null) {
        entry.phraseRank = hit.rank;
        for (const word of parsed.keywords) entry.matched.add(word);
      } else {
        entry.matched.add(keyword);
      }
      scored.set(hit.id, entry);
    }
  };

  if (parsed.keywords.length > 1) {
    addHits(searchLessonIndex(index, parsed.phrase, searchOptions), null);
  }
  for (const keyword of parsed.keywords) {
    addHits(searchLessonIndex(index, keyword, searchOptions), keyword);
  }
  if (scored.size === 0) return empty;

  const ranked = [...scored.values()].sort(
    (a, b) =>
      b.matched.size - a.matched.size ||
      b.score - a.score ||
      (a.phraseRank ?? 9) - (b.phraseRank ?? 9) ||
      a.order - b.order
  );

  const toLesson = (entry: ScoredLesson): BookAnswerLesson => ({
    ...entry.result,
    matchedKeywords: parsed.keywords.filter(word => entry.matched.has(word)),
    hasPageReference: entry.result.pageFrom !== undefined,
    ...(entry.result.questionCount !== undefined
      ? { sampleQuestionCount: entry.result.questionCount }
      : {})
  });

  const [bestEntry, ...rest] = ranked;
  const best = toLesson(bestEntry);
  // قوية: العبارة كلها في العنوان، أو كل الكلمات طابقت والعنوان فيه
  // كلمة منها على الأقل. غير كده جزئية وبتتقال ضعيفة بصراحة.
  const allMatched = bestEntry.matched.size >= parsed.keywords.length;
  const titleHit = bestEntry.bestRank <= 2;
  const confidence: BookAnswerConfidence =
    allMatched && titleHit ? 'strong' : 'weak';

  const sampleQuestions = matchSampleQuestions(options.sampleQuestions, parsed, best);

  return {
    parsed,
    confidence,
    best,
    related: rest.slice(0, clampRelated(options.relatedLimit)).map(toLesson),
    sampleQuestions,
    suggestionTerms: []
  };
};

/**
 * أسئلة عينة مطابقة لكلمات السؤال، من اللي الشاشة بعتته بس ومربوطة
 * بدرس الأفضل لو هويتها معروفة. سؤال من درس تاني ما بيتلزقش في
 * الإجابة عشان كلمة مشتركة.
 */
const matchSampleQuestions = (
  samples: BookSampleQuestion[] | null | undefined,
  parsed: ParsedBookQuestion,
  best: BookAnswerLesson
): BookSampleQuestion[] => {
  if (!Array.isArray(samples) || parsed.keywords.length === 0) return [];
  const bestIds = new Set(
    [best.bankLessonId, best.curriculumLessonId, best.id].filter(Boolean)
  );
  const hits: Array<{ sample: BookSampleQuestion; matched: number; order: number }> = [];
  samples.forEach((sample, order) => {
    if (!sample || typeof sample.prompt !== 'string' || !sample.prompt.trim()) return;
    if (sample.lessonId && !bestIds.has(sample.lessonId)) return;
    const text = normalizeSearchText(sample.prompt);
    const matched = parsed.keywords.filter(word => text.includes(word)).length;
    if (matched > 0) hits.push({ sample, matched, order });
  });
  return hits
    .sort((a, b) => b.matched - a.matched || a.order - b.order)
    .slice(0, MAX_SAMPLE_QUESTIONS)
    .map(hit => hit.sample);
};

/** مرجع الصفحة كنص جاهز للعرض، أو غايب لو البيانات ما قالتش صفحة */
export const bookPageReference = (
  lesson: Pick<LessonSearchResult, 'pageFrom' | 'pageTo'> | null | undefined,
  isArabic: boolean
): string | undefined => {
  const from = lesson?.pageFrom;
  if (!from || !Number.isFinite(from) || from <= 0) return undefined;
  const to = lesson?.pageTo;
  const range = to && Number.isFinite(to) && to > from ? `–${Math.floor(to)}` : '';
  return isArabic
    ? `ص ${Math.floor(from)}${range} من كتاب الوزارة`
    : `p. ${Math.floor(from)}${range} in the ministry book`;
};

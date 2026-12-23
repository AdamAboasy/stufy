/**
 * حاجز التكرار — بيمنع إن سؤالين بيسألوا نفس الحاجة يدخلوا نفس البنك.
 *
 * آدم قال: «متكنش متكررة، ممكن تكون بنفس الفكرة». عشان كده الفحص على مستويين:
 *  1. نص متطابق بعد التطبيع (تشكيل، تطويل، علامات، مسافات، همزات، تاء مربوطة).
 *  2. تشابه شبه تام (Jaccard على الكلمات ≥ ٠٫٩٥).
 *
 * نفس الفكرة بصياغة تانية **مسموحة** (قرار آدم): الفلتر بيمنع النص المتكرر بس.
 *
 * الفحص جوّه البنك الواحد بس — نفس السؤال في مادة تانية مش تكرار.
 */

const DIACRITICS = /[\u064B-\u0652\u0670\u06D6-\u06ED\u0640]/g;
// بنشيل علامات الترقيم بس. الرموز الرياضية (∈ ∉ ± × ÷ ≤ ≥ √ π °) بتفضل،
// لأن «الرمز ∈» و«الرمز ∉» سؤالين مختلفين مش نسختين.
const PUNCT = /[.,;:!?'"«»“”()\[\]{}\-–—/\\|_*~`^،؛؟٫٬﴾﴿]/g;

/** تطبيع نص السؤال للمقارنة */
export const normalizeQuestionText = (text: string): string => {
  const cleaned = (text || '')
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .toLowerCase()
    .replace(PUNCT, ' ');
  return cleaned.replace(/\s+/g, ' ').trim();
};

/** الأرقام اللي في السؤال — أساس كشف «نفس الفكرة بنفس الأرقام» */
export const numericSignature = (text: string): string => {
  const ascii = (text || '')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const nums = ascii.match(/\d+(?:[.,]\d+)?/g) || [];
  return [...new Set(nums)].sort().join(',');
};

const STOPWORDS = new Set(['من', 'في', 'على', 'عن', 'الى', 'إلى', 'ما', 'هو', 'هي', 'التي', 'الذي', 'اي', 'أي', 'the', 'a', 'an', 'of', 'in', 'is', 'what', 'which']);

/** تجريد خفيف: بيشيل «ال» والواو والباء واللام من الأول، والهاء والتاءات من الآخر */
const stem = (word: string): string => {
  let w = word;
  for (const prefix of ['وال', 'بال', 'كال', 'فال', 'ال', 'و', 'ف', 'ب', 'ك', 'ل']) {
    if (w.startsWith(prefix) && w.length - prefix.length >= 3) { w = w.slice(prefix.length); break; }
  }
  for (const suffix of ['ها', 'هم', 'هن', 'كم', 'نا', 'ات', 'ون', 'ين', 'ية', 'ه', 'ي']) {
    if (w.endsWith(suffix) && w.length - suffix.length >= 3) { w = w.slice(0, -suffix.length); break; }
  }
  return w;
};

/**
 * الأرقام والحروف اللاتينية المفردة (9، 2، x، y) **بتفضل** توكن، لأنها اللي بتفرّق
 * بين «حل التناسب 9/4 = x/8» و«حل التناسب x/6 = 4/3». حروف الجر العربية المفردة
 * (و، ب، ل، ف) بتترمي زي الأول.
 */
const SIGNIFICANT_SINGLE = /^[0-9a-z]$/;

/**
 * بترجّع التوكنز **بعدد مراتها** (مش Set)، لأن التكرار والترتيب بيفرّقوا:
 * «(3^2)^3» و«(2^3)^2» ليهم نفس الحروف لكن مش نفس السؤال.
 */
const tokensOf = (normalized: string): string[] =>
  normalized
    .split(' ')
    .filter(t => (t.length > 1 || SIGNIFICANT_SINGLE.test(t)) && !STOPWORDS.has(t))
    .map(stem);

const jaccard = (a: string[], b: string[]): number => {
  if (!a.length || !b.length) return 0;
  const countB = new Map<string, number>();
  for (const t of b) countB.set(t, (countB.get(t) ?? 0) + 1);
  let inter = 0;
  for (const t of a) {
    const c = countB.get(t) ?? 0;
    if (c > 0) { inter += 1; countB.set(t, c - 1); }
  }
  return inter / (a.length + b.length - inter);
};

export interface DedupInput {
  id: string;
  prompt: string;
}

export interface DuplicateHit {
  id: string;
  duplicateOf: string;
  reason: 'exact' | 'similar';
  score: number;
}

export interface DedupResult {
  kept: string[];
  dropped: DuplicateHit[];
}

/** فحص قايمة أسئلة (بنك واحد) وإرجاع المكرر */
export const findDuplicates = (
  questions: DedupInput[],
  options: { similarity?: number } = {}
): DedupResult => {
  const similarity = options.similarity ?? 0.95;

  const prepared = questions.map(q => {
    const normalized = normalizeQuestionText(q.prompt);
    return { id: q.id, normalized, tokens: tokensOf(normalized), numbers: numericSignature(q.prompt) };
  });

  // فهرسة عكسية على أندر ٣ كلمات لكل سؤال — بيقلل المقارنات من n² لعدد معقول
  const freq = new Map<string, number>();
  for (const p of prepared) for (const t of p.tokens) freq.set(t, (freq.get(t) ?? 0) + 1);
  const blocks = new Map<string, number[]>();
  prepared.forEach((p, i) => {
    const keys = [...p.tokens].sort((a, b) => (freq.get(a) ?? 0) - (freq.get(b) ?? 0)).slice(0, 3);
    for (const k of keys) {
      const arr = blocks.get(k);
      if (arr) arr.push(i); else blocks.set(k, [i]);
    }
  });

  const exactSeen = new Map<string, string>();
  const dropped: DuplicateHit[] = [];
  const isDropped = new Set<number>();

  for (let i = 0; i < prepared.length; i += 1) {
    const p = prepared[i];
    const first = exactSeen.get(p.normalized);
    if (first !== undefined) {
      dropped.push({ id: p.id, duplicateOf: first, reason: 'exact', score: 1 });
      isDropped.add(i);
      continue;
    }
    exactSeen.set(p.normalized, p.id);
  }

  for (let i = 0; i < prepared.length; i += 1) {
    if (isDropped.has(i)) continue;
    const p = prepared[i];
    const keys = [...p.tokens].sort((a, b) => (freq.get(a) ?? 0) - (freq.get(b) ?? 0)).slice(0, 3);
    const candidates = new Set<number>();
    for (const k of keys) for (const j of blocks.get(k) ?? []) if (j < i && !isDropped.has(j)) candidates.add(j);
    for (const j of candidates) {
      const other = prepared[j];
      const score = jaccard(p.tokens, other.tokens);
      if (score >= similarity) {
        dropped.push({ id: p.id, duplicateOf: other.id, reason: 'similar', score });
        isDropped.add(i);
        break;
      }
    }
  }

  const kept = prepared.filter((_, i) => !isDropped.has(i)).map(p => p.id);
  return { kept, dropped };
};

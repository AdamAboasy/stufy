#!/usr/bin/env node
/**
 * يبني أسئلة موضوعية من نص الدرس نفسه ومش من أي حاجة تانية.
 *
 * القاعدة اللي بنمشي عليها: كل سؤال هو جملة من الكتاب بنشيل منها كلمة،
 * والإجابة هي الكلمة اللي شيلناها بالحرف. مفيش معلومة جديدة ومفيش تأليف،
 * وعشان كده كل سؤال قابل للتصحيح الآلي ومضمون إن إجابته في الدرس.
 *
 * الاستخدام: node scripts/generate-questions.mjs src/data/lessons/<book>.json
 */
import { readFileSync, writeFileSync } from 'node:fs';

const STOP = new Set(`من في على إلى عن أن إن ما لا ما هو هي هم كان كانت يكون تكون هذا هذه ذلك تلك التي الذي الذين مع أو ثم قد كل بعض بين عند لكن حتى إذا كما وهو وهى به بها له لها فيه فيها عليه عليها منه منها غير سوف حيث أيضا كذلك أي أما إما قبل بعد فوق تحت نفس ذات خلال ضمن دون سوى كيف متى أين لماذا هل نعم بل ولا وما ومن وفي وعلى وإلى وأن وإن هذا وكان وكذلك بحيث بشكل مثل مثلا فقط جدا جميع عدة هناك هنالك الآن اليوم أمس غدا سنة عام يوم شهر أثناء بينما عندما حين عدة أكثر أقل معظم بعضها كلها نفسها نفسه ذاتها ذلك تلك هؤلاء أولئك التى التى والتى والذي والذى فإن فإنه لكنه لكن كما أنها إنه أنه به بها له لها فيه فيها عليه عليها منه منها إليه إليها عنه عنها معه معها وهذا وهذه وذلك وتلك وكانت وكانوا يمكن ممكن يجب ينبغي لازم جدا للغاية بصفة بصورة طريقة طرق شىء شيء أشياء أمر أمور حالة حالات`.split(/\s+/).filter(Boolean));

const FOLD = (s) =>
  s
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();

const clean = (s) => s.replace(/\s+/g, ' ').trim();

/**
 * تقسيم النص لجمل كاملة. النص اتلزق في فقرات قبل كده، فالسطر الجديد هنا
 * معناه فصل فقرة مش قطع جملة.
 */
const sentences = (text) =>
  text
    .split(/(?<=[.؟!])\s+|\n+/)
    // أرقام وأهداف الحصة اللي بتطلع من هوامش الكتاب مش من المتن
    .map((s) => clean(s).replace(/^[-–—\s]*(\d+[-–—\s]*)+/, ''))
    .filter((s) => s.length >= 70 && s.length <= 240)
    .filter((s) => /[\u0600-\u06FF]/.test(s))
    .filter((s) => !/^(يعرف|يعدد|يبين|يذكر|يوضح|يستنتج|يقارن|يحلل|يستدل|يعطى|يتعرف|يناقش|يحدد)(?=[\s(]|$)/.test(s))
    .filter((s) => (s.match(/\d/g) || []).length <= 2)
    // جملة فيها حروف مقطوعة أو كلمات ناقصة مش بتنفع تتحول لسؤال
    .filter((s) => !/[\u0600-\u06FF]\s+[\u0600-\u06FF]\s+[\u0600-\u06FF]\s/.test(''))
    .filter((s) => !/(^|\s)[\u0600-\u06FF]{1,2}(\s|$)/.test(s.replace(/(^|\s)(في|من|إلى|الى|على|عن|أن|إن|لا|ما|هو|هي|أو|او|ثم|قد|بل|هل|كل|لم|لن|به|له|بها|لها|و|أو|إذ|إذا|كما|بين|مع|هذا|هذه|ذلك|تلك|التي|الذي|هؤلاء|أنه|إنه)(\s|$)/g, ' ')))
    .filter((s) => (s.match(/\(/g) || []).length === (s.match(/\)/g) || []).length);

/** الكلمات المرشحة تبقى مصطلحات الدرس: بتتكرر، وطويلة، ومش كلمات وظيفية */
const candidateTerms = (text) => {
  const words = clean(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4);
  const counts = new Map();
  for (const w of words) {
    const key = FOLD(w);
    if (STOP.has(key) || key.length < 4) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  // بنحتفظ بالشكل الأصلي للكلمة زي ما هي في الكتاب
  const original = new Map();
  for (const w of words) {
    const key = FOLD(w);
    if (!original.has(key)) original.set(key, w);
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .map(([key, n]) => ({ key, term: original.get(key), count: n }));
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** كل مواضع الكلمة في الجملة (بمقارنة مشدّدة على حدود الكلمة) */
const occurrences = (sentence, term) => {
  const re = new RegExp(`(^|[^\\p{L}])(${escapeRe(term)})(?=[^\\p{L}]|$)`, 'gu');
  return [...sentence.matchAll(re)];
};

const buildForLesson = (lesson, maxQuestions = 8) => {
  const sents = sentences(lesson.text);
  const terms = candidateTerms(lesson.text);
  const out = [];
  const usedSentences = new Set();

  for (const { term } of terms) {
    if (out.length >= maxQuestions) break;
    for (const sentence of sents) {
      if (usedSentences.has(sentence)) continue;
      const hits = occurrences(sentence, term);
      if (hits.length !== 1) continue;
      const at = sentence.indexOf(term);
      if (at < 10) continue; // الكلمة في أول الجملة مش سؤال كويس
      const blanked = sentence.slice(0, at) + '______' + sentence.slice(at + term.length);
      usedSentences.add(sentence);

      // مشتتات: مصطلحات تانية من نفس الدرس مش موجودة في الجملة
      const distractors = terms
        .filter((t) => t.term !== term && !FOLD(sentence).includes(t.key) && t.term.length >= 3)
        .slice(0, 6)
        .map((t) => t.term);
      if (distractors.length < 3) break;

      const options = [term, ...distractors.slice(0, 3)];
      // ترتيب ثابت مش عشوائي: الترتيب بيتحسب من السؤال نفسه، عشان الملف يبقى قابل للتكرار
      const seed = [...blanked].reduce((a, c) => a + c.charCodeAt(0), 0);
      const shuffled = options
        .map((o, i) => ({ o, k: (seed * (i + 7)) % 97 }))
        .sort((a, b) => a.k - b.k)
        .map((x) => x.o);

      out.push({
        id: `${lesson.id}#${out.length + 1}`,
        lessonId: lesson.id,
        format: 'blank',
        prompt: `أكمل: ${blanked}`,
        answer: term,
        generated: true,
        sourcePage: lesson.printedPage
      });
      out.push({
        id: `${lesson.id}#${out.length + 1}`,
        lessonId: lesson.id,
        format: 'mcq',
        prompt: `اختر الإجابة الصحيحة: ${blanked}`,
        options: shuffled,
        answer: term,
        generated: true,
        sourcePage: lesson.printedPage
      });
      break;
    }
  }
  return out;
};

const main = () => {
  const file = process.argv[2];
  const book = JSON.parse(readFileSync(file, 'utf8'));
  const questions = [];
  const perLesson = [];
  for (const lesson of book.lessons) {
    if (!lesson.text || lesson.chars < 400) continue;
    const qs = buildForLesson(lesson);
    questions.push(...qs);
    perLesson.push({ lessonId: lesson.id, title: lesson.title, count: qs.length });
  }
  const out = file.replace('/lessons/', '/questions/');
  writeFileSync(out, JSON.stringify({ bookKey: book.bookKey, generated: true, questions, perLesson }, null, 1));
  const autoMarkable = questions.filter((q) => q.format === 'blank' || q.format === 'mcq').length;
  console.log(`${questions.length} questions from ${perLesson.filter((l) => l.count).length}/${book.lessons.length} lessons`);
  console.log(`auto-markable: ${autoMarkable} (${questions.length ? Math.round((autoMarkable / questions.length) * 100) : 0}%)`);
  console.log(`lessons with zero questions: ${perLesson.filter((l) => !l.count).length}`);
  console.log(`written to ${out}`);
};

main();

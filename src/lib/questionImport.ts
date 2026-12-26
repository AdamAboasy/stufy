/**
 * استيراد جماعي لأسئلة المدرس من نص ملزوق.
 *
 * المدرس بيلزق أسئلة كتير مرة واحدة، وكل سؤال بيتحلّل وبيتتحقق منه بنفس
 * قواعد الإضافة الفردية (`checkQuestionDraft`) زائد إشارات الجودة
 * (`analyzeLessonQuestions`) قبل أي حفظ. اللي فيه خطأ ما بيتحفظش وبيتقال
 * سببه بالعربي، والتنبيهات (جودة) ما بتمنعش الاستيراد زي الإضافة الفردية.
 *
 * المدرس هنا بيضيف أسئلة بس، مفيش أي بيانات طلبة في الملف ده. منطق خالص
 * من غير Firebase ولا React، عشان يتختبر لوحده.
 *
 * الصيغة (مكتوبة للمدرس في الواجهة بنفس الكلام):
 * - كل سؤال في بلوك لوحده، والبلوكات بتتفصل بسطر فاضي أو سطر `---`.
 * - نص السؤال الأول (ممكن على كذا سطر، والترقيم في الأول بيتشال).
 * - الاختيارات كل واحد في سطر: `أ) ...` `ب) ...` `ج) ...` `د) ...`
 *   أو سطور تبدأ بـ`- `. وممكن الاختيارات كلها في سطر واحد بحروفها.
 * - سطر الإجابة: `الإجابة: ب` أو `الإجابة: ٢` أو نص الإجابة نفسه.
 * - اختياري: `صفحة: ٤٥` و`النوع: أكمل` أو `النوع: مقالي` و`ملاحظة: ...`.
 * - من غير اختيارات: السؤال أكمل لو فيه فراغ `______`، وغير كده مقالي.
 */
import { literalAnswerKey, normalizeAnswer, type QuestionFormat } from './questions';
import { analyzeLessonQuestions, type QualityFlag } from './questionQuality';
import { checkQuestionDraft, normalizeSearchText } from './teacherReviewQueue';

/** أقصى عدد أسئلة في اللزقة الواحدة، والزيادة بتتقال ومش بتتاخد */
export const MAX_IMPORT_QUESTIONS = 50;
/** أقصى حجم للنص الملزوق، فوقه بنطلب تقسيمه بدل ما نقصّه في صمت */
export const MAX_IMPORT_CHARS = 120_000;
const MAX_CHOICES = 6;
const MAX_PROMPT_CHARS = 2_000;
const MAX_OPTION_CHARS = 1_000;
const MAX_ANSWER_CHARS = 2_000;

export type ImportErrorCode =
  | 'prompt-empty'
  | 'prompt-short'
  | 'text-too-long'
  | 'answer-missing'
  | 'answer-empty'
  | 'answer-letter-out-of-range'
  | 'answer-letter-text-mismatch'
  | 'options-few'
  | 'options-many'
  | 'option-empty'
  | 'options-duplicate'
  | 'answer-ambiguous'
  | 'answer-not-in-options'
  | 'choice-label-order'
  | 'duplicate-existing'
  | 'duplicate-batch'
  | 'page-invalid'
  | 'blank-no-gap'
  | 'type-choices-mismatch';

export interface ImportItemError {
  code: ImportErrorCode;
  ar: string;
  en: string;
}

export interface ImportedQuestionDraft {
  format: QuestionFormat;
  prompt: string;
  options?: string[];
  answer: string;
  /** صفحة الكتاب لو اتكتبت في البلوك، وغير كده الواجهة بتستخدم صفحة الدرس */
  page?: number;
  answerNote?: string;
}

export interface QuestionImportItem {
  /** رقم السؤال في اللزقة، من ١ */
  index: number;
  /** نص البلوك زي ما اتلزق، عشان اللي يفضل يرجع للتحرير بعد الاستيراد */
  raw: string;
  draft: ImportedQuestionDraft;
  /** أخطاء بتمنع الاستيراد */
  errors: ImportItemError[];
  /** تنبيهات جودة، ما بتمنعش الاستيراد */
  warnings: QualityFlag[];
  valid: boolean;
}

export interface QuestionImportResult {
  items: QuestionImportItem[];
  /** عدد البلوكات في اللزقة كلها، بما فيها اللي فوق السقف */
  totalBlocks: number;
  /** بلوكات فوق السقف ما اتحلّلتش ومش هتستورد */
  overflow: number;
  /** نص البلوكات الفائضة زي ما اتلزق، عشان يفضل في الصندوق وما يضيعش */
  overflowRaw: string;
  validCount: number;
  invalidCount: number;
  /** خطأ على اللزقة كلها، زي حجمها أكبر من المسموح */
  batchError: { ar: string; en: string } | null;
}

const LETTER_INDEX: Record<string, number> = {
  'أ': 0, 'ا': 0, 'ب': 1, 'ج': 2, 'د': 3, 'ه': 4, 'هـ': 4, 'و': 5,
  a: 0, b: 1, c: 2, d: 3, e: 4, f: 5
};
const LETTER_LABEL = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

/** أرقام عربية (٠١٢) ومشرقية (۰۱۲) لأرقام عادية، للأرقام البنيوية بس */
const westernDigits = (value: string): string =>
  value
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));

const SEPARATOR_LINE = /^\s*(?:-{3,}|={3,}|\*{3,})\s*$/;
const ANSWER_LINE =
  /^(?:الإجابة(?:\s+(?:الصحيحة|الصح))?|الاجابة(?:\s+(?:الصحيحة|الصح))?|إجابة|اجابة|الحل|correct\s+answer|answer)\s*(?:[:：\-]\s*|\s+هي\s+)(.*)$/i;
const PAGE_LINE = /^(?:صفحة(?:\s+الكتاب)?|الصفحة|page)\s*[:：\-]\s*(.*)$/i;
const PAGE_LINE_BARE = /^(?:صفحة(?:\s+الكتاب)?|الصفحة|page)\s+([0-9٠-٩۰-۹].*)$/i;
const TYPE_LINE = /^(?:النوع|نوع\s+السؤال|type)\s*[:：]\s*(.*)$/i;
const NOTE_LINE = /^(?:ملاحظة|الشرح|شرح|التفسير|note)\s*[:：]\s*(.*)$/i;
const LETTER_CHOICE = /^(?:\(\s*(هـ|أ|ا|ب|ج|د|ه|و|[a-fA-F])\s*\)|(هـ|أ|ا|ب|ج|د|ه|و|[a-fA-F])\s*[).:\-])\s*(.*)$/;
const DASH_CHOICE = /^[-*•·]\s+(.*)$/;
/** ترقيم سؤال في أول السطر: «سؤال ٣:» أو «٣.» أو «(3)» وبعده نص */
const QUESTION_NUMBER =
  /^(?:سؤال\s*[0-9٠-٩۰-۹]+\s*[:).\-]\s*|\(\s*[0-9٠-٩۰-۹]{1,3}\s*\)\s*|[0-9٠-٩۰-۹]{1,3}\s*[.)]\s+|[0-9٠-٩۰-۹]{1,3}\s*[-–]\s+)(?=\S)/;

const isMarkerLine = (line: string): boolean =>
  ANSWER_LINE.test(line) || PAGE_LINE.test(line) || TYPE_LINE.test(line) ||
  NOTE_LINE.test(line) || LETTER_CHOICE.test(line) || DASH_CHOICE.test(line);

/**
 * تقسيم اللزقة لبلوكات. الفاصل سطر `---` أو سطر فاضي، بس سطر الاختيارات
 * أو الإجابة بعد سطر فاضي بيكمل البلوك اللي قبله لو لسه ناقصه، لأن اللزق
 * من ملفات كتير بيحط سطر فاضي بين السؤال واختياراته. وسؤال مرقّم بعد
 * إجابة السؤال اللي قبله بيبدأ بلوك جديد حتى من غير سطر فاضي.
 */
const splitBlocks = (text: string): string[][] => {
  const blocks: string[][] = [];
  let current: string[] = [];
  let pendingBlank = false;
  const flush = () => {
    if (current.some(line => line.trim())) blocks.push(current);
    current = [];
    pendingBlank = false;
  };
  const currentHasAnswer = () => current.some(line => ANSWER_LINE.test(line.trim()));
  const currentHasChoices = () =>
    current.some(line => LETTER_CHOICE.test(line.trim()) || DASH_CHOICE.test(line.trim()));

  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (SEPARATOR_LINE.test(line)) {
      flush();
      continue;
    }
    if (!line) {
      if (current.length) pendingBlank = true;
      continue;
    }
    if (current.length && pendingBlank) {
      const continues =
        isMarkerLine(line) &&
        (!currentHasAnswer() || PAGE_LINE.test(line) || NOTE_LINE.test(line));
      if (!continues) flush();
    } else if (current.length && currentHasAnswer()) {
      const startsNext =
        QUESTION_NUMBER.test(line) ||
        (currentHasChoices() && !PAGE_LINE.test(line) && !NOTE_LINE.test(line) && !TYPE_LINE.test(line));
      if (startsNext) flush();
    }
    pendingBlank = false;
    current.push(line);
  }
  flush();
  return blocks;
};

interface RawBlock {
  promptLines: string[];
  choices: { label: number | null; text: string }[];
  answerRaw: string | null;
  pageRaw: string | null;
  typeRaw: string | null;
  noteLines: string[];
}

/** اختيارات بحروفها في سطر واحد: «أ) كذا ب) كذا ج) كذا»، والنص قبلها سؤال */
const inlineChoices = (line: string): { before: string; choices: RawBlock['choices'] } | null => {
  const marker = /(?:^|\s)(هـ|أ|ا|ب|ج|د|ه|و|[a-fA-F])\s*[).]\s*/g;
  const found: { label: number; start: number; textStart: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = marker.exec(line)) !== null) {
    found.push({ label: LETTER_INDEX[match[1].toLowerCase()] ?? -1, start: match.index, textStart: marker.lastIndex });
  }
  if (found.length < 2) return null;
  // لازم تبدأ من أ وتمشي بالترتيب، وإلا دي حروف جوّه نص السؤال مش اختيارات
  if (!found.every((entry, position) => entry.label === position)) return null;
  return {
    before: line.slice(0, found[0].start).trim(),
    choices: found.map((entry, position) => ({
      label: entry.label,
      text: line.slice(entry.textStart, found[position + 1]?.start ?? line.length).trim()
    }))
  };
};

const parseBlock = (lines: string[]): RawBlock => {
  const block: RawBlock = { promptLines: [], choices: [], answerRaw: null, pageRaw: null, typeRaw: null, noteLines: [] };
  const answerParts: string[] = [];

  const pushLine = (line: string) => {
    const answer = line.match(ANSWER_LINE);
    if (answer) {
      if (block.answerRaw === null) block.answerRaw = '';
      answerParts.push(answer[1].trim());
      return;
    }
    const page = line.match(PAGE_LINE) ?? line.match(PAGE_LINE_BARE);
    if (page) {
      block.pageRaw = page[1].trim();
      return;
    }
    const type = line.match(TYPE_LINE);
    if (type) {
      block.typeRaw = type[1].trim();
      return;
    }
    const note = line.match(NOTE_LINE);
    if (note) {
      block.noteLines.push(note[1].trim());
      return;
    }
    // إجابة ملزوقة في آخر سطر الاختيارات: «د) كذا الإجابة: ب»
    const inlineAnswer = line.match(/^(.*?)\s+(?:الإجابة(?:\s+(?:الصحيحة|الصح))?|الاجابة|answer)\s*[:：]\s*(.+)$/i);
    if (inlineAnswer && block.answerRaw === null && (LETTER_CHOICE.test(line) || DASH_CHOICE.test(line))) {
      pushLine(inlineAnswer[1].trim());
      if (block.answerRaw === null) block.answerRaw = '';
      answerParts.push(inlineAnswer[2].trim());
      return;
    }
    const inline = block.answerRaw === null ? inlineChoices(line) : null;
    if (inline) {
      if (inline.before && block.choices.length === 0) block.promptLines.push(inline.before);
      else if (inline.before && block.choices.length > 0) {
        block.choices[block.choices.length - 1].text += ` ${inline.before}`;
      }
      block.choices.push(...inline.choices);
      return;
    }
    const letter = line.match(LETTER_CHOICE);
    if (letter && block.answerRaw === null) {
      const label = LETTER_INDEX[(letter[1] ?? letter[2]).toLowerCase()];
      block.choices.push({ label: label ?? null, text: letter[3].trim() });
      return;
    }
    const dash = line.match(DASH_CHOICE);
    if (dash && block.answerRaw === null) {
      block.choices.push({ label: null, text: dash[1].trim() });
      return;
    }
    if (block.answerRaw !== null) {
      // سطور بعد الإجابة تكملة للإجابة نفسها (مقالي على كذا سطر)
      answerParts.push(line);
    } else if (block.choices.length > 0) {
      // سطر مكمل لآخر اختيار اتكسر على سطرين في اللزق
      const last = block.choices[block.choices.length - 1];
      last.text = last.text ? `${last.text} ${line}` : line;
    } else {
      block.promptLines.push(line);
    }
  };

  for (const line of lines) pushLine(line);
  if (block.answerRaw !== null) block.answerRaw = answerParts.filter(Boolean).join(' ').trim();
  return block;
};

const typeFromRaw = (raw: string | null): QuestionFormat | null => {
  if (!raw) return null;
  const normalized = normalizeSearchText(raw);
  if (/اختيار|mcq|multiple/.test(normalized)) return 'mcq';
  if (/اكمل|blank|fill/.test(normalized)) return 'blank';
  if (/مقالي|مفتوح|open/.test(normalized)) return 'open';
  return null;
};

const error = (code: ImportErrorCode, ar: string, en: string): ImportItemError => ({ code, ar, en });

/**
 * تحليل لزقة أسئلة والتحقق منها قصاد أسئلة الدرس الموجودة وجوّه اللزقة
 * نفسها. مفيش حاجة بتتحفظ هنا، دي معاينة بس.
 */
export interface ImportExistingQuestion {
  id: string;
  prompt: string;
  format?: string;
  options?: string[];
  answer?: string;
  sourcePage?: number;
  source?: string;
}

export const parseQuestionImport = (
  text: string,
  existing: ImportExistingQuestion[],
  options: { defaultPage?: number; max?: number } = {}
): QuestionImportResult => {
  const empty: QuestionImportResult = {
    items: [], totalBlocks: 0, overflow: 0, overflowRaw: '', validCount: 0, invalidCount: 0, batchError: null
  };
  const source = String(text ?? '');
  if (!source.trim()) return empty;
  if (source.length > MAX_IMPORT_CHARS) {
    return {
      ...empty,
      batchError: {
        ar: 'النص الملزوق كبير قوي. قسّمه على مرتين، كل مرة خمسين سؤال بالكتير.',
        en: 'The pasted text is too large. Split it, at most fifty questions at a time.'
      }
    };
  }

  const maxRaw = Math.floor(Number(options.max ?? MAX_IMPORT_QUESTIONS));
  const max = Number.isFinite(maxRaw)
    ? Math.min(MAX_IMPORT_QUESTIONS, Math.max(1, maxRaw))
    : MAX_IMPORT_QUESTIONS;
  const blocks = splitBlocks(source);
  const overflow = Math.max(0, blocks.length - max);
  const taken = blocks.slice(0, max);

  const existingPrompts = new Set(
    (Array.isArray(existing) ? existing : []).map(question => normalizeSearchText(question?.prompt ?? ''))
  );
  const batchFirstIndex = new Map<string, number>();

  const items: QuestionImportItem[] = taken.map((lines, position) => {
    const index = position + 1;
    const raw = parseBlock(lines);
    const errors: ImportItemError[] = [];

    let prompt = raw.promptLines.join(' ').replace(/\s+/g, ' ').trim();
    prompt = prompt.replace(QUESTION_NUMBER, '').trim();
    const choiceTexts = raw.choices.map(choice => choice.text.replace(/\s+/g, ' ').trim());
    const declaredType = typeFromRaw(raw.typeRaw);
    const format: QuestionFormat =
      choiceTexts.length > 0 ? 'mcq' : declaredType ?? (prompt.includes('______') ? 'blank' : 'open');

    if (!prompt) {
      errors.push(error('prompt-empty', 'مفيش نص سؤال في البلوك ده.', 'This block has no question text.'));
    }
    const noteText = raw.noteLines.filter(Boolean).join(' ');
    if (noteText.length > MAX_ANSWER_CHARS) {
      errors.push(error('text-too-long', 'ملاحظة الإجابة طويلة قوي. قصّرها أو شيل سطر الملاحظة.', 'The answer note is too long. Shorten it or remove the note line.'));
    }
    if (prompt.length > MAX_PROMPT_CHARS || choiceTexts.some(choice => choice.length > MAX_OPTION_CHARS)) {
      errors.push(error('text-too-long', 'نص السؤال أو اختيار من الاختيارات طويل قوي. يمكن بلوكين لازقين في بعض.', 'The question or an option is too long. Two blocks may be stuck together.'));
    }
    if (declaredType && declaredType !== 'mcq' && choiceTexts.length > 0) {
      errors.push(error('type-choices-mismatch', 'النوع مكتوب أكمل أو مقالي بس فيه اختيارات. شيل النوع أو شيل الاختيارات.', 'The type says fill-in or open but there are options. Remove the type or the options.'));
    }
    if (format === 'blank' && prompt && !prompt.includes('______')) {
      errors.push(error('blank-no-gap', 'سؤال أكمل من غير فراغ. حط ______ مكان الكلمة الناقصة.', 'A fill-in question without a gap. Put ______ where the missing word goes.'));
    }
    if (choiceTexts.length > MAX_CHOICES) {
      errors.push(error('options-many', `الاختيارات ${choiceTexts.length}، والحد ${MAX_CHOICES}. يمكن سؤالين لازقين في بعض.`, `There are ${choiceTexts.length} options, the limit is ${MAX_CHOICES}. Two questions may be stuck together.`));
    }
    if (choiceTexts.some(choice => !choice)) {
      errors.push(error('option-empty', 'فيه اختيار فاضي. اكتبه أو شيل سطره.', 'An option is empty. Write it or remove its line.'));
    }
    const labels = raw.choices.map(choice => choice.label).filter((label): label is number => label !== null);
    if (labels.length > 0 && !labels.every((label, labelPosition) => label === labelPosition)) {
      errors.push(error('choice-label-order', 'حروف الاختيارات مش ماشية بالترتيب أ ب ج د. يمكن اختيار ناقص أو مكرر.', 'The option letters are not in order. An option may be missing or repeated.'));
    }

    // الصفحة: أرقام عربية أو عادية، ولازم رقم صحيح أكبر من صفر
    let page: number | undefined;
    if (raw.pageRaw !== null) {
      const digits = westernDigits(raw.pageRaw).trim();
      const leading = digits.match(/^([0-9]+)(?:\s+.*)?$/);
      const parsed = leading ? Number(leading[1]) : NaN;
      if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 10_000) {
        errors.push(error('page-invalid', `صفحة الكتاب «${raw.pageRaw}» مش رقم صحيح. اكتبها رقم أو شيل سطر الصفحة.`, `The book page "${raw.pageRaw}" is not a whole number. Write a number or remove the page line.`));
      } else {
        page = parsed;
      }
    }

    // الإجابة: حرف اختيار، أو رقمه، أو نصه، أو نص حر لأكمل والمقالي
    let answer = '';
    if (raw.answerRaw === null) {
      errors.push(error('answer-missing', 'مفيش سطر إجابة. زوّد سطر «الإجابة: ...» في آخر السؤال.', 'There is no answer line. Add an "الإجابة: ..." line at the end.'));
    } else if (!raw.answerRaw) {
      errors.push(error('answer-empty', 'سطر الإجابة فاضي. اكتب الإجابة الصح بعده.', 'The answer line is empty. Write the correct answer after it.'));
    } else {
      answer = raw.answerRaw;
      if (answer.length > MAX_ANSWER_CHARS) {
        errors.push(error('text-too-long', 'الإجابة طويلة قوي. يمكن السؤال اللي بعده لازق فيها، افصل بينهم بسطر فاضي أو ---.', 'The answer is too long. The next question may be stuck to it, separate them with a blank line or ---.'));
      }
      if (format === 'mcq' && choiceTexts.length > 0) {
        const letterOnly = answer.match(/^\(?\s*(هـ|أ|ا|ب|ج|د|ه|و|[a-fA-F])\s*\)?\s*[.):\-]?$/);
        const letterAndText = answer.match(/^(هـ|أ|ا|ب|ج|د|ه|و|[a-fA-F])\s*[).:\-]\s+(.+)$/);
        const digitOnly = westernDigits(answer).match(/^\(?\s*([0-9]+)\s*\)?\s*[.):\-]?$/);
        if (letterOnly) {
          const at = LETTER_INDEX[letterOnly[1].toLowerCase()];
          if (at === undefined || at >= choiceTexts.length) {
            errors.push(error('answer-letter-out-of-range', `الإجابة مكتوبة «${letterOnly[1]}» ومفيش اختيار بالحرف ده في السؤال.`, `The answer says "${letterOnly[1]}" but the question has no such option.`));
          } else {
            answer = choiceTexts[at];
          }
        } else if (letterAndText) {
          const at = LETTER_INDEX[letterAndText[1].toLowerCase()];
          const named = choiceTexts.findIndex(
            choice => normalizeAnswer(choice) === normalizeAnswer(letterAndText[2])
          );
          if (at === undefined || at >= choiceTexts.length) {
            errors.push(error('answer-letter-out-of-range', `الإجابة مكتوبة «${letterAndText[1]}» ومفيش اختيار بالحرف ده في السؤال.`, `The answer says "${letterAndText[1]}" but the question has no such option.`));
          } else if (named !== at) {
            errors.push(error('answer-letter-text-mismatch', `حرف الإجابة «${letterAndText[1]}» مش ماشي مع نصها. صلّح واحد منهم.`, `The answer letter "${letterAndText[1]}" does not match its text. Fix one of them.`));
          } else {
            answer = choiceTexts[at];
          }
        } else if (digitOnly) {
          const at = Number(digitOnly[1]) - 1;
          if (at < 0 || at >= choiceTexts.length) {
            errors.push(error('answer-letter-out-of-range', `الإجابة مكتوبة رقم ${digitOnly[1]} ومفيش اختيار بالرقم ده في السؤال.`, `The answer says number ${digitOnly[1]} but the question has no such option.`));
          } else {
            answer = choiceTexts[at];
          }
        } else {
          // نص الإجابة نفسه: بنرجّعه لنص الاختيار بالحرف عشان التصحيح يطابق.
          // المطابقة الحرفية الأول، وبعدها شبه الحرفية (مسافات/إملاء)، وبعدها
          // المطابقة بعد التطبيع بشرط تكون **واحدة بس**. التطبيع بيشيل الرموز،
          // فـ`T1 > T2` و`T1 < T2` بيبقوا نفس النص: لو الاتنين طابقوا الإجابة،
          // اختيار واحد منهم اعتباطي والإجابة هتتحفظ غلط.
          const exact = choiceTexts.indexOf(answer);
          if (exact >= 0) {
            answer = choiceTexts[exact];
          } else {
            // مسافات أو حالة حروف مختلفة: مقارنة حرفية بترجع لاختيار واحد
            const literal = choiceTexts
              .map((choice, at) => (literalAnswerKey(choice) === literalAnswerKey(answer) ? at : -1))
              .filter(at => at >= 0);
            const matches = literal.length > 0
              ? literal
              : choiceTexts
                .map((choice, at) => (normalizeAnswer(choice) === normalizeAnswer(answer) ? at : -1))
                .filter(at => at >= 0);
            if (matches.length === 1) answer = choiceTexts[matches[0]];
            else if (matches.length > 1) {
              errors.push(error(
                'answer-ambiguous',
                'الإجابة بتطابق أكتر من اختيار بعد تجاهل الرموز. اكتب الإجابة بنص الخيار بالحرف.',
                'The answer matches more than one option once symbols are ignored. Write it exactly as the option reads.'
              ));
            }
          }
        }
      }
    }

    // نفس تحقق الإضافة الفردية، قصاد أسئلة الدرس الموجودة
    const check = checkQuestionDraft(
      { format, prompt, options: format === 'mcq' ? choiceTexts : undefined, answer },
      Array.isArray(existing) ? existing : []
    );
    for (const code of check.errors) {
      if (code === 'prompt-short' && prompt) {
        errors.push(error('prompt-short', 'نص السؤال قصير قوي. اكتبه كامل.', 'The question text is too short. Write it in full.'));
      } else if (code === 'options-few') {
        errors.push(error('options-few', 'سؤال الاختيار محتاج اختيارين على الأقل.', 'A multiple choice question needs at least two options.'));
      } else if (code === 'options-duplicate') {
        errors.push(error('options-duplicate', 'فيه اختيار مكرر. كل اختيار لازم يكون مختلف.', 'An option is repeated. Every option must differ.'));
      } else if (
        code === 'answer-not-in-options' &&
        !errors.some(item => item.code === 'answer-letter-out-of-range' || item.code === 'answer-letter-text-mismatch')
      ) {
        errors.push(error('answer-not-in-options', 'الإجابة الصح مش واحدة من الاختيارات. اكتب حرفها أو نصها زي ما هو في الاختيارات.', 'The correct answer is not one of the options. Write its letter or its exact text.'));
      } else if (code === 'duplicate-prompt') {
        errors.push(error('duplicate-existing', 'نفس السؤال ده موجود في الدرس أصلًا، فمش هيتضاف تاني.', 'This exact question already exists in the lesson, so it will not be added again.'));
      }
      // answer-empty متغطية فوق برسالة أوضح عن سطر الإجابة
    }

    // تكرار جوّه اللزقة نفسها: الأول بيعدي والتاني بيقف
    const normalizedPrompt = normalizeSearchText(prompt);
    if (normalizedPrompt && !existingPrompts.has(normalizedPrompt)) {
      const firstAt = batchFirstIndex.get(normalizedPrompt);
      if (firstAt !== undefined) {
        errors.push(error('duplicate-batch', `نفس السؤال ده مكرر في اللزقة، أول مرة كان رقم ${firstAt}. ده مش هيتضاف.`, `This question is repeated in the paste, first at number ${firstAt}. This one will not be added.`));
      } else {
        batchFirstIndex.set(normalizedPrompt, index);
      }
    }

    const draft: ImportedQuestionDraft = {
      format,
      prompt,
      ...(format === 'mcq' ? { options: choiceTexts } : {}),
      answer,
      ...(page !== undefined ? { page } : {}),
      ...(noteText ? { answerNote: noteText } : {})
    };
    return { index, raw: lines.join('\n'), draft, errors, warnings: [], valid: errors.length === 0 };
  });

  // إشارات الجودة على اللزقة مع أسئلة الدرس، عشان القريب من موجود يبان.
  // اللي خطأه متقال فوق ما بيتكررش كتنبيه، والتكرار التام خطأ مش تنبيه.
  const quality = analyzeLessonQuestions([
    ...(Array.isArray(existing) ? existing : []).map(question => ({
      id: question.id,
      prompt: question.prompt,
      format: question.format,
      options: question.options,
      answer: question.answer,
      sourcePage: question.sourcePage,
      source: question.source
    })),
    ...items.map(item => ({
      id: `import-${item.index}`,
      format: item.draft.format,
      prompt: item.draft.prompt,
      options: item.draft.options,
      answer: item.draft.answer,
      sourcePage: item.draft.page ?? options.defaultPage,
      source: 'authored'
    }))
  ]);
  const errorCoversFlag: Record<string, ImportErrorCode[]> = {
    'prompt-missing': ['prompt-empty'],
    'prompt-too-short': ['prompt-short', 'prompt-empty'],
    'answer-missing': ['answer-missing', 'answer-empty'],
    'options-few': ['options-few'],
    'option-empty': ['option-empty'],
    'options-duplicate': ['options-duplicate'],
    'answer-not-in-options': ['answer-not-in-options', 'answer-letter-out-of-range', 'answer-letter-text-mismatch'],
    'blank-no-gap': ['blank-no-gap'],
    'open-with-options': ['type-choices-mismatch'],
    'duplicate-stem': ['duplicate-existing', 'duplicate-batch']
  };
  for (const item of items) {
    const flags = quality.get(`import-${item.index}`)?.flags ?? [];
    item.warnings = flags.filter(flag => {
      if (flag.code === 'duplicate-stem') return false;
      const coveredBy = errorCoversFlag[flag.code] ?? [];
      return !coveredBy.some(code => item.errors.some(entry => entry.code === code));
    });
  }

  return {
    items,
    totalBlocks: blocks.length,
    overflow,
    overflowRaw: blocks.slice(max).map(lines => lines.join('\n')).join('\n\n---\n\n'),
    validCount: items.filter(item => item.valid).length,
    invalidCount: items.filter(item => !item.valid).length,
    batchError: null
  };
};

/** مثال الصيغة اللي بيظهر للمدرس في الواجهة */
export const QUESTION_IMPORT_EXAMPLE = [
  'ما عاصمة مصر؟',
  'أ) الإسكندرية',
  'ب) القاهرة',
  'ج) الجيزة',
  'د) أسوان',
  'الإجابة: ب',
  'صفحة: ٤٥',
  '',
  '---',
  '',
  'أكمل: ______ هي عاصمة مصر.',
  'الإجابة: القاهرة'
].join('\n');

export { LETTER_LABEL as IMPORT_LETTER_LABEL };

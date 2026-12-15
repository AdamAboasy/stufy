import psychology from './g_sec-3_psychology_ar.json';
import type { QuestionBank } from '../../lib/questions';

/**
 * البنوك المولّدة. كل ملف بيتولّد من نص كتاب واحد بأمر:
 *   node scripts/build-lesson-content.mjs "<bookKey>" /path/book.pdf --ocr
 *   node scripts/generate-questions.mjs src/data/lessons/<file>.json
 */
const BANKS: Record<string, QuestionBank> = {
  'g|sec-3|psychology|ar': psychology as QuestionBank
};

export const bankFor = (bookKey: string): QuestionBank | null => BANKS[bookKey] ?? null;
export const allBanks = (): QuestionBank[] => Object.values(BANKS);

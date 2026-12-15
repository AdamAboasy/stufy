import type { QuestionBank } from '../../lib/questions';
import g_sec_3_ict_ar from './g_sec-3_ict_ar.json';
import g_sec_3_math_applied_en from './g_sec-3_math-applied_en.json';
import g_sec_3_math_applied_fr from './g_sec-3_math-applied_fr.json';
import g_sec_3_psychology_ar from './g_sec-3_psychology_ar.json';
import g_sec_3_statistics_ar from './g_sec-3_statistics_ar.json';
import g_sec_3_statistics_en from './g_sec-3_statistics_en.json';
import g_sec_3_statistics_fr from './g_sec-3_statistics_fr.json';
/**
 * Generated banks, one per book. Rebuild this file with:
 *   python3 scripts/curriculum/register_banks.py
 * See docs/curriculum-pipeline.md.
 */
const BANKS: Record<string, QuestionBank> = {
  'g|sec-3|ict|ar': g_sec_3_ict_ar as QuestionBank,
  'g|sec-3|math-applied|en': g_sec_3_math_applied_en as QuestionBank,
  'g|sec-3|math-applied|fr': g_sec_3_math_applied_fr as QuestionBank,
  'g|sec-3|psychology|ar': g_sec_3_psychology_ar as QuestionBank,
  'g|sec-3|statistics|ar': g_sec_3_statistics_ar as QuestionBank,
  'g|sec-3|statistics|en': g_sec_3_statistics_en as QuestionBank,
  'g|sec-3|statistics|fr': g_sec_3_statistics_fr as QuestionBank
};

export const bankFor = (bookKey: string): QuestionBank | null => BANKS[bookKey] ?? null;
export const allBanks = (): QuestionBank[] => Object.values(BANKS);

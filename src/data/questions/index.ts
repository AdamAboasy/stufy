import type { QuestionBank } from '../../lib/questions';
import a_prep_1_arabic_any from './a_prep-1_arabic_any.json';
import a_prep_1_usul_din_any from './a_prep-1_usul-din_any.json';
import a_prep_2_arabic_any from './a_prep-2_arabic_any.json';
import a_prep_2_usul_din_any from './a_prep-2_usul-din_any.json';
import a_prep_3_arabic_any from './a_prep-3_arabic_any.json';
import a_prep_3_islamic_culture_any from './a_prep-3_islamic-culture_any.json';
import a_sec_1_fiqh_shafii_any from './a_sec-1_fiqh-shafii_any.json';
import a_sec_1_mantiq_any from './a_sec-1_mantiq_any.json';
import a_sec_1_sarf_any from './a_sec-1_sarf_any.json';
import a_sec_1_tafsir_any from './a_sec-1_tafsir_any.json';
import a_sec_1_tawhid_any from './a_sec-1_tawhid_any.json';
import a_sec_3_balagha_any from './a_sec-3_balagha_any.json';
import a_sec_3_fiqh_hanafi_any from './a_sec-3_fiqh-hanafi_any.json';
import a_sec_3_fiqh_maliki_any from './a_sec-3_fiqh-maliki_any.json';
import a_sec_3_fiqh_shafii_any from './a_sec-3_fiqh-shafii_any.json';
import a_sec_3_hadith_any from './a_sec-3_hadith_any.json';
import a_sec_3_mirath_any from './a_sec-3_mirath_any.json';
import a_sec_3_mutalaa_any from './a_sec-3_mutalaa_any.json';
import a_sec_3_tarikh_adab_any from './a_sec-3_tarikh-adab_any.json';
import a_sec_3_tawhid_any from './a_sec-3_tawhid_any.json';
import b_sec_2_arabic_any from './b_sec-2_arabic_any.json';
import b_sec_2_chemistry_ar from './b_sec-2_chemistry_ar.json';
import b_sec_2_chemistry_en from './b_sec-2_chemistry_en.json';
import b_sec_2_chemistry_fr from './b_sec-2_chemistry_fr.json';
import b_sec_2_english_any from './b_sec-2_english_any.json';
import b_sec_2_math_ar from './b_sec-2_math_ar.json';
import b_sec_2_math_en from './b_sec-2_math_en.json';
import b_sec_2_physics_ar from './b_sec-2_physics_ar.json';
import b_sec_2_physics_en from './b_sec-2_physics_en.json';
import g_prep_1_ict_ar from './g_prep-1_ict_ar.json';
import g_prep_1_library_any from './g_prep-1_library_any.json';
import g_prep_1_theatre_any from './g_prep-1_theatre_any.json';
import g_prep_2_ict_ar from './g_prep-2_ict_ar.json';
import g_prep_2_ict_en from './g_prep-2_ict_en.json';
import g_prep_3_ict_ar from './g_prep-3_ict_ar.json';
import g_prep_3_ict_en from './g_prep-3_ict_en.json';
import g_sec_2_arabic_grammar_ar from './g_sec-2_arabic-grammar_ar.json';
import g_sec_2_arabic_ar from './g_sec-2_arabic_ar.json';
import g_sec_2_chemistry_ar from './g_sec-2_chemistry_ar.json';
import g_sec_2_chemistry_en from './g_sec-2_chemistry_en.json';
import g_sec_2_chemistry_fr from './g_sec-2_chemistry_fr.json';
import g_sec_2_ict_en from './g_sec-2_ict_en.json';
import g_sec_2_psychology_ar from './g_sec-2_psychology_ar.json';
import g_sec_3_ict_ar from './g_sec-3_ict_ar.json';
import g_sec_3_ict_en from './g_sec-3_ict_en.json';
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
  'a|prep-1|arabic|any': a_prep_1_arabic_any as QuestionBank,
  'a|prep-1|usul-din|any': a_prep_1_usul_din_any as QuestionBank,
  'a|prep-2|arabic|any': a_prep_2_arabic_any as QuestionBank,
  'a|prep-2|usul-din|any': a_prep_2_usul_din_any as QuestionBank,
  'a|prep-3|arabic|any': a_prep_3_arabic_any as QuestionBank,
  'a|prep-3|islamic-culture|any': a_prep_3_islamic_culture_any as QuestionBank,
  'a|sec-1|fiqh-shafii|any': a_sec_1_fiqh_shafii_any as QuestionBank,
  'a|sec-1|mantiq|any': a_sec_1_mantiq_any as QuestionBank,
  'a|sec-1|sarf|any': a_sec_1_sarf_any as QuestionBank,
  'a|sec-1|tafsir|any': a_sec_1_tafsir_any as QuestionBank,
  'a|sec-1|tawhid|any': a_sec_1_tawhid_any as QuestionBank,
  'a|sec-3|balagha|any': a_sec_3_balagha_any as QuestionBank,
  'a|sec-3|fiqh-hanafi|any': a_sec_3_fiqh_hanafi_any as QuestionBank,
  'a|sec-3|fiqh-maliki|any': a_sec_3_fiqh_maliki_any as QuestionBank,
  'a|sec-3|fiqh-shafii|any': a_sec_3_fiqh_shafii_any as QuestionBank,
  'a|sec-3|hadith|any': a_sec_3_hadith_any as QuestionBank,
  'a|sec-3|mirath|any': a_sec_3_mirath_any as QuestionBank,
  'a|sec-3|mutalaa|any': a_sec_3_mutalaa_any as QuestionBank,
  'a|sec-3|tarikh-adab|any': a_sec_3_tarikh_adab_any as QuestionBank,
  'a|sec-3|tawhid|any': a_sec_3_tawhid_any as QuestionBank,
  'b|sec-2|arabic|any': b_sec_2_arabic_any as QuestionBank,
  'b|sec-2|chemistry|ar': b_sec_2_chemistry_ar as QuestionBank,
  'b|sec-2|chemistry|en': b_sec_2_chemistry_en as QuestionBank,
  'b|sec-2|chemistry|fr': b_sec_2_chemistry_fr as QuestionBank,
  'b|sec-2|english|any': b_sec_2_english_any as QuestionBank,
  'b|sec-2|math|ar': b_sec_2_math_ar as QuestionBank,
  'b|sec-2|math|en': b_sec_2_math_en as QuestionBank,
  'b|sec-2|physics|ar': b_sec_2_physics_ar as QuestionBank,
  'b|sec-2|physics|en': b_sec_2_physics_en as QuestionBank,
  'g|prep-1|ict|ar': g_prep_1_ict_ar as QuestionBank,
  'g|prep-1|library|any': g_prep_1_library_any as QuestionBank,
  'g|prep-1|theatre|any': g_prep_1_theatre_any as QuestionBank,
  'g|prep-2|ict|ar': g_prep_2_ict_ar as QuestionBank,
  'g|prep-2|ict|en': g_prep_2_ict_en as QuestionBank,
  'g|prep-3|ict|ar': g_prep_3_ict_ar as QuestionBank,
  'g|prep-3|ict|en': g_prep_3_ict_en as QuestionBank,
  'g|sec-2|arabic-grammar|ar': g_sec_2_arabic_grammar_ar as QuestionBank,
  'g|sec-2|arabic|ar': g_sec_2_arabic_ar as QuestionBank,
  'g|sec-2|chemistry|ar': g_sec_2_chemistry_ar as QuestionBank,
  'g|sec-2|chemistry|en': g_sec_2_chemistry_en as QuestionBank,
  'g|sec-2|chemistry|fr': g_sec_2_chemistry_fr as QuestionBank,
  'g|sec-2|ict|en': g_sec_2_ict_en as QuestionBank,
  'g|sec-2|psychology|ar': g_sec_2_psychology_ar as QuestionBank,
  'g|sec-3|ict|ar': g_sec_3_ict_ar as QuestionBank,
  'g|sec-3|ict|en': g_sec_3_ict_en as QuestionBank,
  'g|sec-3|math-applied|en': g_sec_3_math_applied_en as QuestionBank,
  'g|sec-3|math-applied|fr': g_sec_3_math_applied_fr as QuestionBank,
  'g|sec-3|psychology|ar': g_sec_3_psychology_ar as QuestionBank,
  'g|sec-3|statistics|ar': g_sec_3_statistics_ar as QuestionBank,
  'g|sec-3|statistics|en': g_sec_3_statistics_en as QuestionBank,
  'g|sec-3|statistics|fr': g_sec_3_statistics_fr as QuestionBank
};

export const bankFor = (bookKey: string): QuestionBank | null => BANKS[bookKey] ?? null;
export const allBanks = (): QuestionBank[] => Object.values(BANKS);

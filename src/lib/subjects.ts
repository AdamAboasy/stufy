/**
 * أسماء المواد والمراحل اللي بتتقرا من مفتاح البنك.
 *
 * مفتاح البنك `bookKey` شكله `نظام|مرحلة|مادة|لغة` زي `g|sec-3|ict|ar`،
 * والكود ده بيفكّه لأجزاء معروفة عشان الشاشات تفلتر عليه من غير ما تكرر
 * التقسيم في كل مكان. المادة اللي مالهاش اسم هنا بتظهر باسمها اللاتيني،
 * وده مقصود: اسم غلط أسوأ من اسم تقني.
 */

export interface BookParts {
  system: string;
  stage: string;
  subject: string;
  language: string;
}

export const bookParts = (bookKey: string): BookParts => {
  const [system = '', stage = '', subject = '', language = ''] = bookKey.split('|');
  return { system, stage, subject, language };
};

export const subjectOfBook = (bookKey: string): string => bookParts(bookKey).subject;
export const stageOfBook = (bookKey: string): string => bookParts(bookKey).stage;
export const systemOfBook = (bookKey: string): string => bookParts(bookKey).system;

const SUBJECT_LABELS: Record<string, { ar: string; en: string }> = {
  arabic: { ar: 'اللغة العربية', en: 'Arabic' },
  'arabic-grammar': { ar: 'النحو والصرف', en: 'Arabic Grammar' },
  english: { ar: 'اللغة الإنجليزية', en: 'English' },
  'second-english': { ar: 'اللغة الإنجليزية (لغة تانية)', en: 'English (second language)' },
  'second-french': { ar: 'الفرنساوي (لغة تانية)', en: 'French (second language)' },
  'second-german': { ar: 'الألماني (لغة تانية)', en: 'German (second language)' },
  'second-italian': { ar: 'الإيطالي (لغة تانية)', en: 'Italian (second language)' },
  'second-spanish': { ar: 'الإسباني (لغة تانية)', en: 'Spanish (second language)' },
  'second-chinese': { ar: 'الصيني (لغة تانية)', en: 'Chinese (second language)' },
  math: { ar: 'الرياضيات', en: 'Math' },
  'math-pure': { ar: 'الرياضيات البحتة', en: 'Pure Math' },
  'math-applied': { ar: 'الرياضيات التطبيقية', en: 'Applied Math' },
  'math-general': { ar: 'الرياضيات العامة', en: 'General Math' },
  statistics: { ar: 'الإحصاء', en: 'Statistics' },
  science: { ar: 'العلوم', en: 'Science' },
  'integrated-science': { ar: 'العلوم المتكاملة', en: 'Integrated Science' },
  physics: { ar: 'الفيزياء', en: 'Physics' },
  chemistry: { ar: 'الكيمياء', en: 'Chemistry' },
  biology: { ar: 'الأحياء', en: 'Biology' },
  geology: { ar: 'الجيولوجيا', en: 'Geology' },
  social: { ar: 'الدراسات الاجتماعية', en: 'Social Studies' },
  history: { ar: 'التاريخ', en: 'History' },
  geography: { ar: 'الجغرافيا', en: 'Geography' },
  philosophy: { ar: 'الفلسفة والمنطق', en: 'Philosophy & Logic' },
  mantiq: { ar: 'المنطق', en: 'Logic' },
  psychology: { ar: 'علم النفس والاجتماع', en: 'Psychology & Sociology' },
  ict: { ar: 'الكمبيوتر وتكنولوجيا المعلومات', en: 'ICT' },
  programming: { ar: 'البرمجة', en: 'Programming' },
  'business-admin': { ar: 'إدارة الأعمال', en: 'Business Administration' },
  accounting: { ar: 'المحاسبة', en: 'Accounting' },
  'religion-islamic': { ar: 'التربية الدينية الإسلامية', en: 'Islamic Religion' },
  'religion-christian': { ar: 'التربية الدينية المسيحية', en: 'Christian Religion' },
  'usul-din': { ar: 'أصول الدين', en: 'Usul al-Din' },
  tawhid: { ar: 'التوحيد', en: 'Tawhid' },
  'tawhid-tafsir': { ar: 'التوحيد والتفسير', en: 'Tawhid & Tafsir' },
  tafsir: { ar: 'التفسير', en: 'Tafsir' },
  hadith: { ar: 'الحديث', en: 'Hadith' },
  'hadith-sira': { ar: 'الحديث والسيرة', en: 'Hadith & Sira' },
  firaq: { ar: 'الفرق', en: 'Sects' },
  mirath: { ar: 'الميراث', en: 'Inheritance' },
  'fiqh-hanafi': { ar: 'الفقه الحنفي', en: 'Fiqh (Hanafi)' },
  'fiqh-shafii': { ar: 'الفقه الشافعي', en: 'Fiqh (Shafii)' },
  'fiqh-maliki': { ar: 'الفقه المالكي', en: 'Fiqh (Maliki)' },
  balagha: { ar: 'البلاغة', en: 'Rhetoric' },
  nahw: { ar: 'النحو', en: 'Grammar' },
  sarf: { ar: 'الصرف', en: 'Morphology' },
  arud: { ar: 'العروض', en: 'Prosody' },
  mutalaa: { ar: 'المطالعة', en: 'Reading' },
  'tarikh-adab': { ar: 'تاريخ الأدب', en: 'History of Literature' },
  'islamic-culture': { ar: 'الثقافة الإسلامية', en: 'Islamic Culture' },
  citizenship: { ar: 'المواطنة وحقوق الإنسان', en: 'Citizenship' },
  'national-ed': { ar: 'التربية الوطنية', en: 'National Education' },
  'financial-literacy': { ar: 'الثقافة المالية', en: 'Financial Literacy' },
  media: { ar: 'الإعلام التربوي', en: 'Educational Media' },
  theatre: { ar: 'التربية المسرحية', en: 'Theatre Education' },
  library: { ar: 'المكتبات ومهارات البحث', en: 'Libraries & Research' },
  'industry-skills': { ar: 'مهارات الصناعة وريادة الأعمال', en: 'Industrial Skills' },
  'agri-skills': { ar: 'مهارات الزراعة وريادة الأعمال', en: 'Agricultural Skills' }
};

export const subjectLabel = (slug: string, isArabic: boolean): string => {
  const item = SUBJECT_LABELS[slug];
  if (!item) return slug;
  return isArabic ? item.ar : item.en;
};

const SYSTEM_LABELS: Record<string, { ar: string; en: string }> = {
  g: { ar: 'عام', en: 'General' },
  b: { ar: 'بكالوريا', en: 'Baccalaureate' },
  a: { ar: 'أزهر', en: 'Azhar' }
};

export const systemLabel = (code: string, isArabic: boolean): string => {
  const item = SYSTEM_LABELS[code];
  if (!item) return code;
  return isArabic ? item.ar : item.en;
};

const LANGUAGE_LABELS: Record<string, { ar: string; en: string }> = {
  ar: { ar: 'عربي', en: 'Arabic' },
  en: { ar: 'إنجليزي', en: 'English' },
  fr: { ar: 'فرنسي', en: 'French' }
};

/**
 * لغة نسخ البنك (الحقل التاني في `bookKey` بعد المادة).
 * `any`/غير معروف → نص فاضي: البنك «بلا لغة محددة» مالوش شارة، والشارات
 * بتظهر جنب نسخ ar/en/fr عشان نسختي الكيمياء (عربي + إنجليزي) ما يتبعوش
 * لبعض في نفس القايمة — زرار كان ناقص في تعديل الأسئلة وشاشة طالب.
 */
export const languageLabel = (code: string, isArabic: boolean): string => {
  const item = LANGUAGE_LABELS[code];
  if (!item) return '';
  return isArabic ? item.ar : item.en;
};

/** كل المواد اللي عندها بنوك فعلاً، بترتيب أبجدي بالاسم العربي */
export const subjectOptions = (bookKeys: string[]): string[] => {
  const seen = new Set<string>();
  for (const key of bookKeys) {
    const subject = subjectOfBook(key);
    if (subject) seen.add(subject);
  }
  return Array.from(seen);
};

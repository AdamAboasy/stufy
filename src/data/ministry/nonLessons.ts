/**
 * دروس مسجّلة «مش درس» — **مولَّد، ماتعدّلوش يدوي**.
 * ==================================================
 * المصدر: `src/data/ministry/overrides.json` → `nonLessonLessons`.
 * التوليد: `node scripts/build-non-lessons.mjs`، والفحص في `tests/nonLessons.test.ts`.
 *
 * اللي بيدخل هنا صفحات مش محتوى دراسي: فهرس الكتاب، صفحة أهداف/نواتج، جدول
 * متابعة الطالب، نموذج إجابة، فاصل وحدة، قائمة مراجع. الصفوف نفسها بتفضل في
 * بيانات المنهج والبنوك وعداداتها — القايمة دي للعرض والتخطيط بس.
 */

export interface NonLessonBook {
  /** فهارس صفوف الكتاب بالترتيب المسطّح (أبواب الكتاب ثم صفوف الباب) */
  rows: readonly number[];
  /** عناوين الصفوف المسجّلة — للكتب اللي أبوابها فاضية من الصفوف */
  titles: readonly string[];
}

export const NON_LESSON_BOOKS: Readonly<Record<string, NonLessonBook>> = {
  "a|prep-1|arabic|any": { rows: [0, 20], titles: ["الأهداف العامة للكتاب", "نموذج إجابة"] },
  "a|prep-1|fiqh-hanafi|any": { rows: [11, 13, 14, 15], titles: ["أهداف تدريس كتاب الزكاة", "أهداف تدريس كتاب الصيام", "أهداف تدريس كتاب الحج", "نموذج استرشادي"] },
  "a|prep-1|fiqh-shafii|any": { rows: [10, 11, 12], titles: ["أهداف تدريس كتاب الصيام", "أهداف تدريس كتاب الحج والعمرة", "نماذج استرشادية"] },
  "a|prep-3|islamic-culture|any": { rows: [0, 11], titles: ["الفهرس", "ثبت المصادر"] },
  "a|sec-1|balagha|any": { rows: [0], titles: ["الأهداف العامة للكتاب"] },
  "a|sec-1|sarf|any": { rows: [0], titles: ["مقدمة الكتاب والأهداف العامة"] },
  "a|sec-1|tafsir|any": { rows: [0, 7], titles: ["مقدمة الكتاب", "أهداف الدراسة"] },
  "a|sec-2|arud|any": { rows: [14], titles: ["نماذج الامتحانات الاسترشادية"] },
  "a|sec-2|fiqh-shafii|any": { rows: [7, 10, 11, 25], titles: ["الأهداف التعليمية لكتاب البيوع وغيرها من المعاملات", "الأهداف التعليمية لباب السَّلَم", "الأهداف التعليمية لباب الرَّهن", "نماذج استرشادية"] },
  "a|sec-2|tafsir|any": { rows: [11, 12], titles: ["QR-code", "نماذج استرشادية"] },
  "a|sec-2|tawhid|any": { rows: [16], titles: ["جدول متابعة الطالب"] },
  "a|sec-3|fiqh-maliki|any": { rows: [34], titles: ["جدول متابعة الطالب وصفحة رمز QR"] },
  "a|sec-3|fiqh-shafii|any": { rows: [29], titles: ["جدول متابعة الطالب وصفحة رمز QR"] },
  "a|sec-3|hadith|any": { rows: [31], titles: ["جدول متابعة الطالب وصفحة رمز QR"] },
  "a|sec-3|mutalaa|any": { rows: [19], titles: ["جدول متابعة الطالب وصفحة رمز QR"] },
  "a|sec-3|tawhid|any": { rows: [27], titles: ["جدول متابعة الطالب"] },
  "b|sec-2|business-admin|fr": { rows: [6], titles: ["Glossaire"] },
  "b|sec-2|chemistry|ar": { rows: [14], titles: ["صفحة عنوان الفصل الثاني"] },
  "b|sec-2|chemistry|en": { rows: [14], titles: ["صفحة عنوان الفصل الثاني"] },
  "b|sec-2|chemistry|fr": { rows: [0], titles: ["Chapitre 1, États de la matière"] },
  "b|sec-2|english|any": { rows: [0, 3, 6], titles: ["CONCEPT 6: A World for All / Unit 6 The Space We Share", "CONCEPT 7: Passion & Purpose / Unit 7 Discovering Your Passion", "CONCEPT 8: Identity Across Time / Unit 8 Pathways to Progress"] },
  "b|sec-2|second-english|any": { rows: [26], titles: ["الرابط الرسمي لهذا الكتاب يشير إلى ملف اللغة الصينية الجزء الثاني (خطأ في كتالوج الوزارة)"] },
  "b|sec-2|second-german|any": { rows: [1, 5, 6, 7, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 33, 34, 35, 39, 40, 41], titles: ["Modul 5: Freunde", "Zum Schluss", "Das kann ich schon", "Modul 6: Einkaufen", "Modul 7: Tiere", "Modul 8: Ferien und Reisen", "Das Magazin: Spiele, Feste und Feiern, Filme", "Start: Deutsch oder Englisch?", "13 Sechs Freunde", "14 So sind wir", "15 Was machen wir heute?", "Das habe ich gelernt", "Test Modul 5", "16 Ein Geburtstagsgeschenk", "17 Jakob und Julia", "18 Jonas", "Test Modul 6", "Test Modul 7", "Test Modul 8", "Lernwortschatz"] },
  "g|prep-2|social|any": { rows: [2, 7, 11, 14, 15], titles: ["تقييم ختامي على الوحدة الأولى", "تقييم ختامي على الوحدة الثانية", "تقييم ختامي على الوحدة الثالثة", "تقييم ختامي على الوحدة الرابعة", "المراجعة العامة على الفصل الدراسي الأول"] },
  "g|prep-3|arabic|ar": { rows: [], titles: ["الخط العربي (النسخ والرقعة)"] },
  "g|prep-3|theatre|any": { rows: [0, 1, 13, 14], titles: ["مقدمة الكتاب: ارفع الستارة.. واكشف بطلك الداخلي!", "مخطط منهج الصف الثالث الإعدادي - الفصل الدراسي الأول", "دليل المعلم لإنجاح منهج التربية المسرحية: من التنظير إلى التأثير", "نموذج تقييم أدائي مسرحي: (التقييم الذاتي)"] },
  "g|sec-1|arabic|ar": { rows: [], titles: ["تعبير", "معلقة عمرو بن كلثوم", "الكناية"] },
  "g|sec-1|second-german|any": { rows: [0], titles: ["Einstieg"] },
  "g|sec-1|second-italian|any": { rows: [29, 30, 32], titles: ["Indice del CD audio", "Test di progresso", "Cosa so fare? Schede di autovalutazione"] },
  "g|sec-2|psychology|ar": { rows: [33], titles: ["المراجع"] },
  "g|sec-3|ict|ar": { rows: [1], titles: ["المقدمة"] },
  "g|sec-3|psychology|ar": { rows: [0, 14, 29], titles: ["نواتج تعلم", "أهداف وحدة", "مراجع"] }
};

/** هويات دروس البنك المسجّلة «مش درس» (`bookKey|slug`) */
export const NON_LESSON_LESSON_IDS: readonly string[] = [
  "a|prep-1|arabic|any|0",
  "a|prep-1|arabic|any|20",
  "a|prep-1|fiqh-hanafi|any|11",
  "a|prep-1|fiqh-hanafi|any|13",
  "a|prep-1|fiqh-hanafi|any|14",
  "a|prep-1|fiqh-hanafi|any|15",
  "a|prep-1|fiqh-shafii|any|10",
  "a|prep-1|fiqh-shafii|any|11",
  "a|prep-1|fiqh-shafii|any|12",
  "a|prep-3|islamic-culture|any|0",
  "a|prep-3|islamic-culture|any|11",
  "a|sec-1|balagha|any|0",
  "a|sec-1|sarf|any|0",
  "a|sec-1|tafsir|any|0",
  "a|sec-1|tafsir|any|7",
  "a|sec-2|arud|any|14",
  "a|sec-2|fiqh-shafii|any|10",
  "a|sec-2|fiqh-shafii|any|11",
  "a|sec-2|fiqh-shafii|any|25",
  "a|sec-2|fiqh-shafii|any|7",
  "a|sec-2|tafsir|any|11",
  "a|sec-2|tafsir|any|12",
  "a|sec-2|tawhid|any|16",
  "a|sec-3|fiqh-maliki|any|34",
  "a|sec-3|fiqh-shafii|any|29",
  "a|sec-3|hadith|any|31",
  "a|sec-3|mutalaa|any|19",
  "a|sec-3|tawhid|any|27",
  "b|sec-2|business-admin|fr|6",
  "b|sec-2|chemistry|ar|14",
  "b|sec-2|chemistry|en|14",
  "b|sec-2|chemistry|fr|0",
  "b|sec-2|english|any|0",
  "b|sec-2|english|any|3",
  "b|sec-2|english|any|6",
  "b|sec-2|second-english|any|26",
  "b|sec-2|second-german|any|1",
  "b|sec-2|second-german|any|11",
  "b|sec-2|second-german|any|12",
  "b|sec-2|second-german|any|13",
  "b|sec-2|second-german|any|14",
  "b|sec-2|second-german|any|15",
  "b|sec-2|second-german|any|16",
  "b|sec-2|second-german|any|17",
  "b|sec-2|second-german|any|18",
  "b|sec-2|second-german|any|19",
  "b|sec-2|second-german|any|20",
  "b|sec-2|second-german|any|21",
  "b|sec-2|second-german|any|22",
  "b|sec-2|second-german|any|23",
  "b|sec-2|second-german|any|24",
  "b|sec-2|second-german|any|25",
  "b|sec-2|second-german|any|26",
  "b|sec-2|second-german|any|27",
  "b|sec-2|second-german|any|28",
  "b|sec-2|second-german|any|29",
  "b|sec-2|second-german|any|33",
  "b|sec-2|second-german|any|34",
  "b|sec-2|second-german|any|35",
  "b|sec-2|second-german|any|39",
  "b|sec-2|second-german|any|40",
  "b|sec-2|second-german|any|41",
  "b|sec-2|second-german|any|5",
  "b|sec-2|second-german|any|6",
  "b|sec-2|second-german|any|7",
  "g|prep-2|social|any|11",
  "g|prep-2|social|any|14",
  "g|prep-2|social|any|15",
  "g|prep-2|social|any|2",
  "g|prep-2|social|any|7",
  "g|prep-3|arabic|ar|الخط-العربي-النسخ-والرقعة",
  "g|prep-3|theatre|any|0",
  "g|prep-3|theatre|any|1",
  "g|prep-3|theatre|any|13",
  "g|prep-3|theatre|any|14",
  "g|sec-1|arabic|ar|الكناية",
  "g|sec-1|arabic|ar|تعبير",
  "g|sec-1|arabic|ar|معلقة-عمرو-بن-كلثوم",
  "g|sec-1|second-german|any|0",
  "g|sec-1|second-italian|any|29",
  "g|sec-1|second-italian|any|30",
  "g|sec-1|second-italian|any|32",
  "g|sec-2|psychology|ar|33",
  "g|sec-3|ict|ar|1",
  "g|sec-3|psychology|ar|0",
  "g|sec-3|psychology|ar|14",
  "g|sec-3|psychology|ar|29"
];

const IDS = new Set(NON_LESSON_LESSON_IDS);

/** الدرس ده مسجّل إنه مش درس (صفحة فهرس/أهداف/جدول متابعة/إجابة/مراجع) */
export const isNonLessonLessonId = (lessonId: string | undefined | null): boolean =>
  !!lessonId && IDS.has(lessonId);

/**
 * مفتاح مقارنة عناوين الصفوف: مسافات موحّدة، وبدون قوس فيه أرقام صفحات
 * («الفهرس الإجمالي (ص 3–52)» = «الفهرس الإجمالي»). القوس اللي مفيهوش أرقام
 * بيفضل زي ما هو، فـ«نموذج تقييم أدائي مسرحي: (التقييم الذاتي)» مش بيتغيّر.
 */
export const nonLessonTitleKey = (title: string): string =>
  String(title || '')
    .replace(/\s+/g, ' ')
    .replace(/\s*\([^()]*\d[^()]*\)/g, '')
    .trim();

const TITLE_KEYS = new Map<string, Set<string>>(
  Object.entries(NON_LESSON_BOOKS).map(([book, entry]) => [
    book,
    new Set(entry.titles.map(nonLessonTitleKey))
  ])
);

/** فهارس الصفوف المسجّلة «مش درس» في كتاب (أرقام فقط؛ صفوف البنوك ذات السلَج بتتجاب بالهوية) */
export const nonLessonRowIndices = (bookKey: string | undefined | null): ReadonlySet<number> =>
  new Set(bookKey ? NON_LESSON_BOOKS[bookKey]?.rows ?? [] : []);

/** هل عنوان الباب/الصف مسجّل «مش درس» في الكتاب ده */
export const isNonLessonTitle = (bookKey: string | undefined | null, title: string): boolean => {
  if (!bookKey) return false;
  const keys = TITLE_KEYS.get(bookKey);
  return !!keys && keys.has(nonLessonTitleKey(title));
};

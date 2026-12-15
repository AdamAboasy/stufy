/**
 * المنهج الدراسي الجاهز
 * ====================
 * الطالب بيختار سنته → المنهج بيتحمّل جاهز (مواد + أبواب/دروس).
 * التقسيم بيتم على **أبواب/دروس المنهج**، مش على صفحات كتاب.
 *
 * ⚠️ المحتوى التفصيلي لكل سنة لازم يتأكيد من صاحب المنهج الرسمي.
 * الهيكل هنا مبني على مناهج وزارة التربية والتعليم المصرية (عناوين عامة)،
 * وأي تعديل بيتعمل في المصفوفة `STAGE_CURRICULUM` بس — مفيش كود تاني بيتأثر.
 *
 * Ready curriculum per academic stage. The plan is sliced over chapters/
 * lessons, never over page numbers.
 */

export interface CurriculumChapter {
  id: string;
  titleAr: string;
  titleEn: string;
  /** عدد الدروس داخل الباب — بيُستخدم لتقسيم الجلسات */
  lessons: number;
  /** دروس الباب بأسمائها وأرقام صفحاتها من فهرس الكتاب الرسمي (لو متوفرة) */
  lessonList?: { title: string; page?: number; pageTo?: number }[];
  /** true لو عدد الدروس تقديري (الفهرس بيعرض وحدات بس) */
  lessonsEstimated?: boolean;
}

export interface CurriculumSubject {
  id: string;
  name: string;
  nameAr: string;
  /** زمن الدرس الواحد بالدقيقة (فهم + تمرين) — بيستخدمه محرك الخطة */
  minutesPerLesson?: number;
  /** هل عناوين المادة دي موثّقة من مصدر رسمي؟ (false = تقدير هيكلي) */
  verified?: boolean;
  /** رابط كتاب الوزارة اللي الأبواب دي متأخدة من فهرسه (غيابه = تقديري) */
  bookSource?: string;
  /** مادة اختيارية/نشاط: بتظهر للطالب لكن مش بتتفعّل تلقائياً في الخطة (يفعّلها لو بيذاكرها) */
  optionalByDefault?: boolean;
  /** عدد الأبواب — بيتحسب تلقائياً من chapters */
  chapters: CurriculumChapter[];
}

export interface StageCurriculum {
  stageId: string;
  labelAr: string;
  labelEn: string;
  /** ساعات مقترحة أسبوعياً لكل مادة */
  weeklyHours: number;
  subjects: CurriculumSubject[];
  /** ملاحظة مصدر المنهج بتتعرض للطالب */
  sourceNoteAr?: string;
  sourceNoteEn?: string;
}

interface RawChapter {
  titleAr: string;
  titleEn: string;
  /** لو متحدد (من فهرس الكتاب) بيتستخدم، غير كده بنقدّره */
  lessons?: number;
}

interface RawSubject {
  id: string;
  name: string;
  nameAr: string;
  /** عناوين وعدد الدروس متأكدة من فهرس الكتاب الرسمي */
  verified?: boolean;
  chapters: RawChapter[];
}

interface RawStage {
  weeklyHours: number;
  /** ملاحظة مصدر مخصصة للمرحلة (لما تكون موثّقة من الكتب) */
  sourceNoteAr?: string;
  sourceNoteEn?: string;
  subjects: RawSubject[];
}

/** زمن الدرس الواحد لكل مادة (دقيقة): مادة حسابية/علمية أطول من حفظ/قراءة */
export const MINUTES_PER_LESSON: Record<string, number> = {
  math: 55, physics: 55, chemistry: 50, science: 45, biology: 45, geology: 40,
  arabic: 40, english: 40, social: 40, history: 40, geography: 40, psychology: 40,
  statistics: 45, programming: 50, accounting: 45, 'business-admin': 45, economics: 45,
  'second-language': 35
};
export const minutesPerLessonFor = (subjectId: string): number => MINUTES_PER_LESSON[subjectId] || 45;

/**
 * عدد الدروس (جلسات المذاكرة) داخل الباب — تقدير واقعي:
 * - عنوان زي "Unit 1–4" بيمثّل 4 وحدات × 3 دروس.
 * - غير كده حسب المادة (باب الجبر مثلاً ≈ 8 دروس مش 3).
 */
export const estimateLessons = (subjectId: string, titleEn: string): number => {
  const range = titleEn.match(/Unit\s*(\d+)\s*[–-]\s*(\d+)/i);
  if (range) return Math.max(1, (Number(range[2]) - Number(range[1]) + 1) * 3);
  const base: Record<string, number> = {
    math: 8, physics: 7, chemistry: 7, biology: 6, science: 7, geology: 6, arabic: 6,
    social: 6, english: 5, general: 6
  };
  return base[subjectId] ?? 6;
};

const ch = (titleAr: string, titleEn: string, lessons?: number): RawChapter => ({
  titleAr,
  titleEn,
  lessons
});

/** المصري: إعدادي + ثانوي (عام) + جامعي (هيكل عام) */
const STAGE_CURRICULUM_RAW: Record<string, RawStage> = {
  // الصف الأول الإعدادي — الترم الأول: الإنجليزي/الرياضيات/العلوم/الدراسات من فهارس كتب الوزارة. العربي لسه تقديري (مستني فهرس الكتاب).
  'prep-1': {
    weeklyHours: 12,
    sourceNoteAr: 'الترم الأول: الإنجليزي والرياضيات والعلوم والدراسات من فهارس كتب الوزارة. العربي تقديري لحد ما نراجع كتابه.',
    sourceNoteEn: 'Term 1: English, Math, Science and Social Studies from the ministry books\' tables of contents. Arabic is still an estimate.',
    subjects: [
      { id: 'arabic', name: 'Arabic', nameAr: 'اللغة العربية', chapters: [ch('القراءة والنصوص', 'Reading & Texts'), ch('النحو', 'Grammar'), ch('التعبير', 'Composition')] },
      {
        id: 'english', name: 'English', nameAr: 'اللغة الإنجليزية', verified: true,
        chapters: [
          ch('Pre-Assessment (3 rounds)', 'Pre-Assessment (3 rounds)', 2),
          ch('Unit 1: Life in a Digital World', 'Unit 1: Life in a Digital World', 5),
          ch('Unit 2: Learning to Learn', 'Unit 2: Learning to Learn', 5),
          ch('Unit 3: Role Models', 'Unit 3: Role Models', 5),
          ch('Review 1', 'Review 1', 2),
          ch('Unit 4: Smart Choices', 'Unit 4: Smart Choices', 5),
          ch('Unit 5: Future Dreams', 'Unit 5: Future Dreams', 5),
          ch('Unit 6: Global Citizens', 'Unit 6: Global Citizens', 5),
          ch('Review 2', 'Review 2', 2),
          ch('Story 1: The Magic Classroom + Story 2: The Dream Team', 'Story 1: The Magic Classroom + Story 2: The Dream Team', 3)
        ]
      },
      {
        id: 'math', name: 'Math', nameAr: 'الرياضيات', verified: true,
        chapters: [
          ch('الوحدة 1: النسبة والتناسب وتطبيقاتها (3 دروس)', 'Unit 1: Proportion and its applications (Lessons 1–4)', 4),
          ch('الوحدة 1: المجموعات والأعداد الصحيحة والنسبية', 'Unit 1: Sets, Integers and Rational Numbers (Lessons 5–7)', 3),
          ch('الوحدة 2 الجبر: التعبيرات والصيغ الرياضية وجمع وطرح الحدود والمقادير الجبرية', 'Unit 2 Algebra: Expressions, addition & subtraction of algebraic terms/expressions', 2),
          ch('الوحدة 2 الجبر: المعادلات الخطية', 'Unit 2 Algebra: Linear Equations', 1),
          ch('الوحدة 3 الهندسة: أنواع الزوايا والعلاقات بينها والتوازي', 'Unit 3 Geometry: Angles and Parallelism (Lessons 1–3)', 3),
          ch('الوحدة 3 الهندسة: المثلث والأشكال الرباعية والمضلعات', 'Unit 3 Geometry: Triangle, Quadrilaterals, Polygons (Lessons 4–7)', 4),
          ch('الوحدة 3 الهندسة: الإحداثيات', 'Unit 3 Geometry: Coordinates', 1),
          ch('الوحدة 4 الإحصاء: تنظيم البيانات والوسط الحسابي والتمثيل بالقطاعات الدائرية', 'Unit 4 Statistics: Organizing data, Arithmetic mean, Pie charts', 3)
        ]
      },
      {
        id: 'science', name: 'Science', nameAr: 'العلوم', verified: true,
        chapters: [
          ch('الوحدة 1: المادة (تركيب الذرة، الجدول الدوري، خواص المادة، الروابط الكيميائية)', 'Unit 1: The Matter (Atom, Periodic Table, Properties, Chemical Bonds)', 4),
          ch('الوحدة 2: مجالات القوى (الكهربية، المغناطيسية، الجاذبية)', 'Unit 2: Force Fields (Electric, Magnetic, Gravitational)', 3),
          ch('الوحدة 3: الكائنات الحية وتراكيبها وعملياتها (الخلية، خصائص الكائنات، الميكروبات)', 'Unit 3: Living Organisms, Their Structure and Processes', 3),
          ch('الوحدة 4: نظام الأرض–الشمس–القمر (الأرض والمجموعة الشمسية، خسوف القمر)', 'Unit 4: Earth–Sun–Moon System (Solar System, Lunar Eclipse)', 2)
        ]
      },
      {
        id: 'social', name: 'Social Studies', nameAr: 'الدراسات الاجتماعية', verified: true,
        chapters: [
          ch('الوحدة 1: الملامح الطبيعية لقارة إفريقيا وحضاراتها القديمة', 'Unit 1: Physical features of Africa & its ancient civilisations', 3),
          ch('الوحدة 2: الحضارة المصرية القديمة وعلاقاتها بحضارات إفريقيا', 'Unit 2: Ancient Egyptian civilisation & its links with Africa', 3),
          ch('الوحدة 3: النظم البيئية في قارة إفريقيا', 'Unit 3: Ecosystems of Africa', 3),
          ch('الوحدة 4: علاقة مصر بإفريقيا خلال العصور الوسطى', 'Unit 4: Egypt\'s relations with Africa in the Middle Ages', 2)
        ]
      }
    ]
  },
  'prep-2': {
    weeklyHours: 12,
    subjects: [
      { id: 'arabic', name: 'Arabic', nameAr: 'اللغة العربية', chapters: [ch('القراءة والنصوص', 'Reading & Texts'), ch('النحو', 'Grammar'), ch('الأدب', 'Literature')] },
      { id: 'english', name: 'English', nameAr: 'اللغة الإنجليزية', chapters: [ch('Unit 1–4', 'Unit 1–4'), ch('Unit 5–8', 'Unit 5–8'), ch('Writing', 'Writing')] },
      { id: 'math', name: 'Math', nameAr: 'الرياضيات', chapters: [ch('الجبر', 'Algebra'), ch('الهندسة', 'Geometry'), ch('الإحصاء', 'Statistics')] },
      { id: 'science', name: 'Science', nameAr: 'العلوم', chapters: [ch('الحركة والقوى', 'Motion & Forces'), ch('التفاعلات', 'Chemical Reactions'), ch('الأجهزة الحيوية', 'Body Systems')] },
      { id: 'social', name: 'Social Studies', nameAr: 'الدراسات الاجتماعية', chapters: [ch('جغرافيا مصر', 'Geography of Egypt'), ch('التاريخ الإسلامي', 'Islamic History')] }
    ]
  },
  // الصف الثالث الإعدادي — الترم الأول: مأخوذ من فهارس كتب الوزارة (طبعة الترم الأول)
  'prep-3': {
    weeklyHours: 14,
    sourceNoteAr: 'الترم الأول: أبواب ودروس المواد الخمسة من فهارس كتب الوزارة. عدد الجلسات داخل الوحدة الإنجليزي تقديري.',
    sourceNoteEn: 'Term 1: units and lessons of all five subjects taken from the ministry books\' tables of contents. Sessions per English unit are estimated.',
    subjects: [
      {
        id: 'arabic', name: 'Arabic', nameAr: 'اللغة العربية', verified: true,
        chapters: [
          ch('مراجعة: مهارات قرائية ومفاهيم أدبية وبلاغية', 'Review: reading skills, literary & rhetorical concepts', 3),
          ch('الوحدة 1: قيم تحمي شبابنا (4 دروس)', 'Unit 1: Values that protect our youth', 4),
          ch('الوحدة 2: نحو تفكير سليم (4 دروس)', 'Unit 2: Towards sound thinking', 4),
          ch('الوحدة 3: أنا والمستقبل (4 دروس)', 'Unit 3: Me and the future', 4),
          ch('النحو: اسم الفاعل والمفعول وصيغ المبالغة', 'Grammar: active/passive participle & intensive forms', 3),
          ch('النحو: اسم المكان والزمان والآلة + ثوابت نحوية', 'Grammar: nouns of place, time, instrument', 4),
          ch('الإملاء: الألف اللينة والهمزة (3 موضوعات)', 'Spelling: alif maqsura & hamza', 3),
          ch('التعبير الكتابي: نص إقناعي وتقرير صحفي', 'Writing: persuasive text & press report', 2)
        ]
      },
      {
        id: 'english', name: 'English', nameAr: 'اللغة الإنجليزية', verified: true,
        chapters: [
          ch('Pre-Assessment (3 rounds)', 'Pre-Assessment (3 rounds)', 2),
          ch('Unit 1: Personal Identity', 'Unit 1: Personal Identity', 5),
          ch('Unit 2: Communication with Family and Friends', 'Unit 2: Communication with Family and Friends', 5),
          ch('Unit 3: Artificial Intelligence', 'Unit 3: Artificial Intelligence', 5),
          ch('Review 1', 'Review 1', 2),
          ch('Unit 4: Screen Time', 'Unit 4: Screen Time', 5),
          ch('Unit 5: Design Thinking', 'Unit 5: Design Thinking', 5),
          ch('Unit 6: Why Do We Like Stories?', 'Unit 6: Why Do We Like Stories?', 5),
          ch('Review 2 + The Story: The School Garden Project', 'Review 2 + The Story: The School Garden Project', 3)
        ]
      },
      {
        id: 'math', name: 'Math', nameAr: 'الرياضيات', verified: true,
        chapters: [
          ch('الوحدة 1: الأعداد والعمليات عليها (قوى القوى، المعادلات الأسية)', 'Unit 1: Numbers and operations on them', 2),
          ch('الجبر: الدالة التربيعية وأصفار الدوال كثيرات الحدود', 'Unit 2 Algebra: Quadratic Function, Real Zeros', 2),
          ch('الجبر: الدوال الجبرية النسبية والكسور المتكافئة', 'Unit 2 Algebra: Rational Functions & Equivalent Fractions', 2),
          ch('الجبر: العمليات على الكسور الجبرية النسبية', 'Unit 2 Algebra: Operations on Rational Algebraic Fractions', 2),
          ch('الهندسة: تشابه المضلعات والمثلثات والتكبير', 'Unit 3 Geometry: Similarity & Dilation', 3),
          ch('الهندسة: النسب المثلثية للزاوية الحادة والزوايا الخاصة', 'Unit 3 Geometry: Trigonometric Ratios', 2),
          ch('الهندسة: ميل المستقيمات المتوازية والمتعامدة ومعادلة الخط المستقيم', 'Unit 3 Geometry: Slopes & Equation of the Straight Line', 2),
          ch('الإحصاء: مقاييس التشتت (المدى، الربيعي، الانحراف المعياري)', 'Unit 4 Statistics: Measures of Dispersion', 2)
        ]
      },
      {
        id: 'science', name: 'Science', nameAr: 'العلوم', verified: true,
        chapters: [
          ch('الوحدة 1: التفاعلات الكيميائية وتأثيراتها البيئية', 'Unit 1: Chemical Reactions and Their Environmental Impacts', 4),
          ch('الوحدة 2: الكهرباء والمغناطيسية', 'Unit 2: Electricity and Magnetism', 3),
          ch('الوحدة 3: تباين الصفات في الكائنات الحية', 'Unit 3: Variation of Traits in Living Organisms', 4),
          ch('الوحدة 4: تأريخ كوكب الأرض', 'Unit 4: Dating Planet Earth', 2)
        ]
      },
      {
        id: 'social', name: 'Social Studies', nameAr: 'الدراسات الاجتماعية', verified: true,
        chapters: [
          ch('الوحدة 1: الملامح الطبيعية والحضارية لقارات العالم الجديد', 'Unit 1: Physical & civilisational features of the New World continents', 3),
          ch('الوحدة 2: مصر في عصر محمد علي وخلفائه', 'Unit 2: Egypt in the era of Muhammad Ali and his successors', 3),
          ch('الوحدة 3: النظم البيئية في قارات العالم الجديد', 'Unit 3: Ecosystems of the New World continents', 3),
          ch('الوحدة 4: الحركة الوطنية في مواجهة الاحتلال البريطاني', 'Unit 4: The national movement against British occupation', 2)
        ]
      }
    ]
  },
  'sec-1': {
    weeklyHours: 16,
    subjects: [
      { id: 'arabic', name: 'Arabic', nameAr: 'اللغة العربية', chapters: [ch('القراءة والنصوص', 'Reading & Texts'), ch('النحو', 'Grammar'), ch('الأدب', 'Literature')] },
      { id: 'english', name: 'English', nameAr: 'اللغة الإنجليزية', chapters: [ch('Unit 1–3', 'Unit 1–3'), ch('Unit 4–6', 'Unit 4–6'), ch('Writing', 'Writing')] },
      { id: 'math', name: 'Math', nameAr: 'الرياضيات', chapters: [ch('الجبر', 'Algebra'), ch('الهندسة', 'Geometry'), ch('المثلثات', 'Trigonometry')] },
      { id: 'physics', name: 'Physics', nameAr: 'الفيزياء', chapters: [ch('القياس والحركة', 'Measurement & Motion'), ch('القوى', 'Forces'), ch('الشغل والطاقة', 'Work & Energy')] },
      { id: 'chemistry', name: 'Chemistry', nameAr: 'الكيمياء', chapters: [ch('تركيب الذرة', 'Atomic Structure'), ch('الجدول الدوري', 'Periodic Table'), ch('الروابط', 'Bonding')] },
      { id: 'biology', name: 'Biology', nameAr: 'الأحياء', chapters: [ch('الخلية', 'The Cell'), ch('التصنيف', 'Classification')] }
    ]
  },
  'sec-2': {
    weeklyHours: 18,
    subjects: [
      { id: 'arabic', name: 'Arabic', nameAr: 'اللغة العربية', chapters: [ch('القراءة', 'Reading'), ch('النحو', 'Grammar'), ch('الأدب', 'Literature')] },
      { id: 'english', name: 'English', nameAr: 'اللغة الإنجليزية', chapters: [ch('Unit 1–3', 'Unit 1–3'), ch('Unit 4–6', 'Unit 4–6')] },
      { id: 'math', name: 'Math', nameAr: 'الرياضيات', chapters: [ch('الجبر', 'Algebra'), ch('الهندسة', 'Geometry'), ch('حساب المثلثات', 'Trigonometry')] },
      { id: 'physics', name: 'Physics', nameAr: 'الفيزياء', chapters: [ch('الكهرباء', 'Electricity'), ch('المغناطيسية', 'Magnetism'), ch('الموجات', 'Waves')] },
      { id: 'chemistry', name: 'Chemistry', nameAr: 'الكيمياء', chapters: [ch('التفاعلات', 'Reactions'), ch('المحاليل', 'Solutions'), ch('الكيمياء العضوية', 'Organic Chemistry')] },
      { id: 'biology', name: 'Biology', nameAr: 'الأحياء', chapters: [ch('الوراثة', 'Genetics'), ch('الجهاز العصبي', 'Nervous System')] }
    ]
  },
  'sec-3': {
    weeklyHours: 24,
    subjects: [
      { id: 'arabic', name: 'Arabic', nameAr: 'اللغة العربية', chapters: [ch('القراءة والنصوص', 'Reading & Texts'), ch('النحو والبلاغة', 'Grammar & Rhetoric'), ch('الأدب والتعبير', 'Literature & Composition'), ch('المراجعة الشاملة', 'Final Review')] },
      { id: 'english', name: 'English', nameAr: 'اللغة الإنجليزية', chapters: [ch('Unit 1–4', 'Unit 1–4'), ch('Unit 5–8', 'Unit 5–8'), ch('Grammar', 'Grammar'), ch('Writing & Comprehension', 'Writing & Comprehension')] },
      { id: 'math', name: 'Math', nameAr: 'الرياضيات', chapters: [ch('التفاضل', 'Calculus'), ch('التكامل', 'Integration'), ch('الجبر', 'Algebra'), ch('الهندسة الفراغية', 'Solid Geometry'), ch('الإحصاء', 'Statistics')] },
      { id: 'physics', name: 'Physics', nameAr: 'الفيزياء', chapters: [ch('الكهرباء', 'Electricity'), ch('الفيزياء الحديثة', 'Modern Physics'), ch('الموجات والصوت', 'Waves & Sound'), ch('المراجعة', 'Review')] },
      { id: 'chemistry', name: 'Chemistry', nameAr: 'الكيمياء', chapters: [ch('الكيمياء العضوية', 'Organic Chemistry'), ch('الاتزان', 'Equilibrium'), ch('الكيمياء الكهربية', 'Electrochemistry'), ch('التحليلية', 'Analytical Chemistry')] },
      { id: 'biology', name: 'Biology', nameAr: 'الأحياء', chapters: [ch('الوراثة', 'Genetics'), ch('البيولوجيا الجزيئية', 'Molecular Biology'), ch('المناعة', 'Immunity')] },
      { id: 'geology', name: 'Geology', nameAr: 'الجيولوجيا', chapters: [ch('الصخور والمعادن', 'Rocks & Minerals'), ch('التاريخ الجيولوجي', 'Geological History')] }
    ]
  },
  university: {
    weeklyHours: 16,
    subjects: [
      { id: 'major-1', name: 'Major Course 1', nameAr: 'مقرر التخصص 1', chapters: [ch('المحاضرات 1–4', 'Lectures 1–4'), ch('المحاضرات 5–8', 'Lectures 5–8')] },
      { id: 'major-2', name: 'Major Course 2', nameAr: 'مقرر التخصص 2', chapters: [ch('المحاضرات 1–4', 'Lectures 1–4'), ch('المحاضرات 5–8', 'Lectures 5–8')] },
      { id: 'general', name: 'General Course', nameAr: 'مقرر عام', chapters: [ch('الوحدة 1', 'Unit 1'), ch('الوحدة 2', 'Unit 2')] }
    ]
  }
};

const STAGE_LABELS: Record<string, { ar: string; en: string }> = {
  'prep-1': { ar: 'الصف الأول الإعدادي', en: '1st Preparatory' },
  'prep-2': { ar: 'الصف الثاني الإعدادي', en: '2nd Preparatory' },
  'prep-3': { ar: 'الصف الثالث الإعدادي', en: '3rd Preparatory' },
  'sec-1': { ar: 'الصف الأول الثانوي', en: '1st Secondary' },
  'sec-2': { ar: 'الصف الثاني الثانوي', en: '2nd Secondary' },
  'sec-3': { ar: 'الصف الثالث الثانوي', en: '3rd Secondary' },
  university: { ar: 'طالب جامعي', en: 'University' }
};

/** المنهج الكامل لكل مرحلة (بيتحمّل جاهز للطالب) */
export const STAGE_CURRICULUM: Record<string, StageCurriculum> = Object.fromEntries(
  Object.entries(STAGE_CURRICULUM_RAW).map(([stageId, data]) => {
    const labels = STAGE_LABELS[stageId] || { ar: stageId, en: stageId };
    return [
      stageId,
      {
        stageId,
        labelAr: labels.ar,
        labelEn: labels.en,
        weeklyHours: data.weeklyHours,
        sourceNoteAr: data.sourceNoteAr ?? 'هيكل المنهج تقديري (أبواب عامة)، يتحدّث لما نراجعه على كتاب الوزارة.',
        sourceNoteEn: data.sourceNoteEn ?? 'Curriculum structure is an estimate (general chapters) until verified against the ministry book.',
        subjects: data.subjects.map(subject => ({
          id: subject.id,
          name: subject.name,
          nameAr: subject.nameAr,
          minutesPerLesson: minutesPerLessonFor(subject.id),
          verified: subject.verified === true,
          chapters: subject.chapters.map((chapter, index) => ({
            id: `${stageId}-${subject.id}-ch-${index + 1}`,
            titleAr: chapter.titleAr,
            titleEn: chapter.titleEn,
            lessons: chapter.lessons ?? estimateLessons(subject.id, chapter.titleEn)
          }))
        }))
      }
    ];
  })
);

export const getStageCurriculum = (stageId?: string): StageCurriculum | null =>
  stageId ? STAGE_CURRICULUM[stageId] || null : null;

export const totalChapters = (curriculum: StageCurriculum): number =>
  curriculum.subjects.reduce((sum, s) => sum + s.chapters.length, 0);

export const totalLessons = (curriculum: StageCurriculum): number =>
  curriculum.subjects.reduce(
    (sum, s) => sum + s.chapters.reduce((inner, c) => inner + c.lessons, 0),
    0
  );

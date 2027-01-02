export type Language = 'ar' | 'en';
export type ThemeMode = 'dark' | 'light';
/** PARENT = حساب ولي أمر مربوط بطالب واحد أو أكتر (بياخد قراءة بس) */
export type UserRole = 'SUPER_ADMIN' | 'STUDENT' | 'STUDENT_ADMIN' | 'PARENT' | 'TEACHER';

export type Gender = 'male' | 'female';

export type SubscriptionPlan = 'Free' | 'Basic' | 'Pro' | 'Elite VIP' | 'Elite';
export type AccountStatus = 'Active' | 'Suspended' | 'Expired' | 'Pending';

export interface RegisteredDevice {
  id: string;
  deviceName: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  os: string;
  browser: string;
  ipAddress: string;
  deviceFingerprint: string;
  lastActive: string;
  isCurrent?: boolean;
}

export interface BookPdf {
  id: string;
  title: string;
  subject: string;
  originalFilename: string;
  fileSizeMb: number;
  pageCount: number;
  uploadDate: string;
  isIndexed: boolean;
  analyzedSummary: string;
  keyConceptsCount: number;
  /** @deprecated — الرفع اتشال؛ البيانات وصفية فقط */
  fileUrl?: string;
  /** @deprecated — الرفع اتشال؛ البيانات وصفية فقط */
  storagePath?: string;
}

export interface Lesson {
  id: string;
  title: string;
  titleAr: string;
  durationMinutes: number;
  isCompleted: boolean;
  quizzesTaken: number;
  masteryScore: number; // 0-100
}

export interface Chapter {
  id: string;
  title: string;
  titleAr: string;
  subjectId: string;
  lessons: Lesson[];
}

export interface Subject {
  id: string;
  name: string;
  nameAr: string;
  code: string;
  icon: string;
  color: string;
  totalLessons: number;
  completedLessons: number;
  progressPercent: number;
  chapters: Chapter[];
}

export interface DailyTask {
  id: string;
  title: string;
  titleAr: string;
  subject: string;
  scheduledTime: string;
  durationMinutes: number;
  isCompleted: boolean;
  streakDays: number;
  isOverdue: boolean;
  completedAt?: string;
}

export interface StudyPlan {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  weeklyTargetHours: number;
  hoursCompleted: number;
  pacing: 'Optimal' | 'Aggressive' | 'Light' | 'Behind Schedule';
  status: 'Active' | 'Completed' | 'Archived';
  completionRate: number;
  tasksCount: number;
}

export interface RevisionRound {
  id: string;
  roundNumber: number;
  title: string;
  titleAr: string;
  targetSubjects: string[];
  progressPercent: number;
  status: 'In Progress' | 'Completed' | 'Upcoming';
  startDate: string;
  targetDate: string;
  mockExamScore?: number;
}

export interface ExamRevisionPlanner {
  targetExamDate: string;
  daysRemaining: number;
  rounds: RevisionRound[];
  weakPoints: { subject: string; topic: string; recommendedAction: string }[];
  nextMockExam: string;
}

export interface PerformanceReport {
  overallScore: number;
  studyStreakDays: number;
  totalHoursStudied: number;
  quizAccuracyPercent: number;
  averageDailyMinutes: number;
  subjectMastery: { subject: string; score: number; color: string }[];
  weeklyActivity: { day: string; hours: number }[];
}

/* ============================================================
   AI Study Plan Engine (books -> auto generated schedule)
   ============================================================ */

/** الطالب خلّص الجلسة فين فعلاً: سنتر، حصة، يوتيوب، أو منصة مدرس */
export type SessionDoneSource = 'centre' | 'lesson' | 'youtube' | 'platform';

export interface StudySession {
  /**
   * هوية درس المنهج اللي الجلسة دي منه (`مرحلة|مادة|باب|رقم الدرس`) —
   * بيحطها المُخطِّط وقت توليد الخطة، والمراجعة المتباعدة بتورثها.
   * خطط قديمة مافيهاش الحقل، وجلسات المراجعة العامة/التجريبي مالهمش
   * درس واحد فمبيتحطش. ملحوظة: دي مش lessonId بنك الأسئلة
   * (`نظام|مرحلة|مادة|نسخة|ترتيب`) — ترقيم البنك مش بيطابق ترتيب
   * دروس المنهج في أغلب الكتب، فمبنخترعش مساواة بينهم. الجسر بين
   * الهويتين هو `QuizResult.curriculumLessonId` لما الاختبار ييجي
   * من جلسة بعينها.
   */
  lessonId?: string;
  /** المادة اللي الجلسة بتخصها — بيحطها المُخطِّط؛ خطط قديمة ممكن ما يكونش فيها */
  subjectId?: string;
  subjectNameAr?: string;
  id: string;
  dayIndex: number;          // 0-based day offset from plan start
  date: string;              // YYYY-MM-DD
  chapterTitle: string;
  chapterTitleAr: string;
  pageFrom: number;
  pageTo: number;
  durationMinutes: number;
  kind: 'study' | 'revision' | 'mock';
  roundNumber: number;       // 0 = first pass, 1..N = revision rounds
  title: string;
  titleAr: string;
  isCompleted: boolean;
  /** يوم ما الطالب علّم الجلسة «خلصت» فعلاً (YYYY-MM-DD) — عليه بتتبني المراجعة المتباعدة */
  completedAt?: string;
  /**
   * لحظة ما علّمها «خلصت» فعلاً (طابع ISO كامل بساعة ومنطقة زمنية) —
   * اختياري: الجلسات القديمة مافيهاش، وغيابه مش معناه نص الليل.
   * بيتحط مع الإتمام وبيتشال مع إلغائه، وبيغذي توقيت التذكير بس؛
   * حسابات اليوم (سلسلة/مراجعة/إنذار) بتفضل على completedAt التاريخي.
   */
  completedAtTime?: string;
  /** لو الجلسة دي مراجعة سريعة متباعدة: id جلسة الدرس الأصلية */
  spacedReviewOf?: string;
  /** المراجعة المتباعدة دي بعد كام يوم من الدرس (3 / 7 / 21) */
  reviewOffsetDays?: number;
  /**
   * رابط مصدر الطالب نفسه للدرس ده (يوتيوب/منصة مدرس) — بيلزقه الطالب
   * بنفسه وبيتحفظ على الجلسة جوه مستنده. http/https بس (sessionSource.ts).
   */
  sourceUrl?: string;
  /** خلّصها فين فعلاً — بيتسجل وقت التعليم «خلصت» وبيتشال لو الإتمام اتلغى */
  doneAtSource?: SessionDoneSource;
  /**
   * لو الجلسة دي ورقة امتحان/مراجعة مش درس: مين الورقة وإيه الدروس اللي
   * بتغطيها. الورقة بتتحط بعد دروسها كبند مراجعة (شوف `paperRevision.ts`)،
   * و`lessonId` بيفضل فاضي لأنها بتغطي أكتر من درس.
   */
  paper?: PaperSessionRef;
}

/** مرجع الورقة على جلسة المراجعة بتاعتها */
export interface PaperSessionRef {
  /** مفتاح بنك الورقة (`g|sec-3|arabic|ext-kyan-nahw`) */
  bankKey: string;
  /** هوية صف الورقة في بنكها (`<bankKey>|<slug>`) */
  paperId: string;
  rowSlug: string;
  title: string;
  /** هويات دروس المنهج اللي الورقة بتغطيها */
  covers: string[];
  /** أصل التغطية: محتوى الأسئلة، أو وحدة/باب من فهرس الكتاب */
  basis: 'content' | 'unit' | 'chapter' | 'override' | 'none';
}

export interface BookChapterMap {
  id: string;
  index: number;
  title: string;
  titleAr: string;
  pageFrom: number;
  pageTo: number;
  pageCount: number;
  weight: number;            // share of the book
}

export interface StudyPreferences {
  examDate: string;
  revisionRounds: number;
  dailyMinutes: number;
  daysOff: number[];         // 0=Sunday .. 6=Saturday
  /** السنة الدراسية اللي الطالب اختارها — المنهج بيتحمّل منها */
  stageId?: string;
  /** كلام الطالب عن يومه وطريقة مذاكرته (اختياري) */
  routineNotes?: string;
  /** المواد اللي اختار يذاكرها (لو مش كل مواد السنة) */
  subjectIds?: string[];
}

/** ملف الطالب الدراسي: السنة + عاداته اليومية اللي عليها بيتبني الجدول */
export interface StudyProfile {
  stageId: string;
  academicYear: string;
  academicYearAr: string;
  /** ساعات المذاكرة المتاحة يومياً */
  dailyHours: number;
  daysOff: number[];         // 0=Sunday .. 6=Saturday
  revisionRounds: number;
  examDate: string;
  subjectIds: string[];
  routineNotes: string;
  updatedAt: string;
}

export interface GeneratedPlan {
  id: string;
  bookId: string;
  bookTitle: string;
  subject: string;
  totalPages: number;
  chapters: BookChapterMap[];
  examDate: string;
  revisionRounds: number;
  dailyMinutes: number;
  startDate: string;
  firstPassEndDate: string;
  createdAt: string;
  sessions: StudySession[];
  rounds: RevisionRound[];
  /** السنة الدراسية اللي الخطة مبنية على منهجها */
  stageId?: string;
  /** دروس مدخلتش الجدول لأن الوقت مش كافي (لازم يتعالج بتقليل المواد/زيادة الساعات) */
  unscheduledLessons?: number;
  /** تحذير واقعي بيتعرض للطالب لو الجدول مضغوط أو ناقص */
  warningAr?: string;
  warningEn?: string;
  /**
   * آخر يوم اتقال للطالب فيه «الخطة اتظبطت» (أو «X جلسة ملقيناش لها مكان»).
   * بيمنع نفس الرسالة ترجع مع كل فتح للصفحة لو الجلسات اللي ملقيتش مكان
   * فاضلة متأخرة زي ما هي.
   */
  lastReplanNotice?: string;
}

export interface ActivationHistoryItem {
  id: string;
  code: string;
  plan: SubscriptionPlan;
  durationMonths: number;
  /** كود تجربة بالأيام (بدل الشهور) */
  durationDays?: number;
  isTrial?: boolean;
  /** بداية التجربة — بيكتبها السيرفر وقت إنشاء الحساب */
  trialStartedAt?: unknown;
  activatedAt: string;
  expiresAt: string;
  status: 'Active' | 'Expired' | 'Renewed';
  paymentReference: string;
  paymentMethod: string;
}

/** ============================================================
 * المسار الدراسي — أسئلة صفحة الإعدادات
 * (لغات/عربي • عام/أزهر/بكالوريا • الشعبة • مسار وتخصص البكالوريا)
 * ============================================================ */
export type LanguageTrack = 'languages' | 'arabic';
/** لغة دراسة طالب «لغات» — بتحدد نسخة كتاب المادة (إنجليزي/فرنساوي) */
export type StudyLanguage = 'english' | 'french';
export type EducationSystem = 'general' | 'azhar' | 'baccalaureate';
/** شعبة العام: تانية ثانوي = أدبي/علمي — تالتة = علوم/رياضة/أدبي */
export type GeneralStream = 'literary' | 'science' | 'science-math';
export type BacTrack = 'medicine-life' | 'engineering-computer' | 'business' | 'literature';
/** مادة التربية الدينية اللي الطالب بيدرسها — بتحدد البنك اللي بيظهرله (اختيارية، مش إقرار بدين) */
export type ReligiousEducation = 'islamic' | 'christian';

export interface AcademicPath {
  /** لغات ولا عربي */
  languageTrack: LanguageTrack;
  /** لغة الدراسة لطالب «لغات» بس (إنجليزي/فرنساوي). «عربي» لغته ar تلقائي */
  studyLanguage?: StudyLanguage;
  /** عام / أزهر (+ بكالوريا في تانية وتالتة ثانوي) */
  system: EducationSystem;
  /** شعبة العام (تانية/تالتة ثانوي + عام) */
  generalStream?: GeneralStream;
  /** مسار البكالوريا (تانية/تالتة ثانوي) */
  bacTrack?: BacTrack;
  /** مادة التخصص داخل المسار */
  bacSpecialization?: string;
  /** اللغة التانية — لما التخصص = لغة تانية (آداب) */
  secondLanguage?: string;
  /** مذهب الفقه (الأزهر) */
  fiqhMadhhab?: 'hanafi' | 'shafii' | 'maliki';
  /** مادة التربية الدينية (اختيارية) — بنك التربية الدينية بيتفلتر عليها */
  religiousEducation?: ReligiousEducation;
}

/**
 * عدّادات استخدام الباقة، مخزّنة على مستند الطالب نفسه.
 *
 * كل عدّاد معاه مفتاح الفترة اللي بيخصها (يوم/شهر/أسبوع). لما المفتاح يتغيّر
 * العدّاد بيرجع صفر من غير أي مهمة مجدولة ولا Cloud Function: القراءة بتقارن
 * المفتاح المحفوظ بالنهاردة، ولو مختلف بتبدأ من جديد.
 *
 * ليه على مستند الطالب مش في مجموعة فرعية: مستند الطالب بيتقري أصلاً مع كل
 * فتح للوحة (اشتراك لحظي)، فمافيش قراءة زيادة. ومجموعة فرعية جديدة معناها
 * قاعدة Firestore جديدة، وقواعد الأمان لسه ما اتنشرتش، فالحدود كانت هتبقى ميتة.
 */
export interface PlanUsage {
  /** اليوم اللي عدّاد الأسئلة بيخصه (تاريخ محلي YYYY-MM-DD) */
  qDay?: string;
  qCount?: number;
  /** الشهر اللي عدّاد الامتحانات بيخصه (YYYY-MM) */
  examMonth?: string;
  examMonthCount?: number;
  /** الأسبوع اللي عدّاد الامتحانات بيخصه: تاريخ السبت اللي بدأ منه (YYYY-MM-DD) */
  examWeek?: string;
  examWeekCount?: number;
  /** وقت آخر كتابة ناجحة (ISO) — للدعم والتشخيص بس */
  updatedAt?: string;
}

export interface Student {
  id: string;
  studentId: string; // e.g. "STU-2026-8941"
  /** uid بتاع Firebase Auth لصاحب المستند (بتتحقق منه قواعد الأمان) */
  ownerUid?: string;
  fullName: string;
  fullNameAr: string;
  email: string;
  phoneNumber: string;
  guardianPhoneNumber: string;
  nationalId: string;
  avatarUrl: string;
  gender?: Gender;
  isAdmin?: boolean;         // student promoted to admin by the Super Admin
  academicYear: string;
  academicYearAr: string;
  status: AccountStatus;
  subscriptionPlan: SubscriptionPlan;
  registrationDate: string;
  subscriptionExpiryDate: string;
  lastActivity: string;
  registeredDevices: RegisteredDevice[];
  uploadedPdfs: BookPdf[];
  studyPlans: StudyPlan[];
  subjects: Subject[];
  dailyTasks: DailyTask[];
  /** التذكير اليومي: مفعّل/مقفول، الساعة، أيام الراحة، وآخر يوم اتبعت فيه */
  reminder?: {
    enabled: boolean;
    time: string;
    restDays: number[];
    timeZone?: string;
    lastSentOn?: string;
  };
  revisionPlanner: ExamRevisionPlanner;
  performanceReport: PerformanceReport;
  activationHistory: ActivationHistoryItem[];
  /** تفضيلات المذاكرة — null لما الطالب لسه ما اختارش (Firestore بيرفض undefined) */
  studyPreferences?: StudyPreferences | null;
  generatedPlan?: GeneratedPlan | null;
  /** السنة الدراسية اللي اختارها الطالب (لمرة واحدة — بيبدأ منها المنهج) */
  curriculumStageId?: string;
  /** عاداته اليومية اللي بيتبني عليها الجدول */
  studyProfile?: StudyProfile | null;
  /** المسار الدراسي من صفحة الإعدادات (لغات/عربي، النظام، الشعبة والمسار) */
  academicPath?: AcademicPath;
  /**
   * دعوة ولي الأمر: البيانات اللي الطالب كتبها + كود الدعوة اللي بيبعته لولي
   * أمره. وجود الكود = الطالب خلّص خطوته الإلزامية (مش لازم ولي الأمر يقبل
   * عشان الطالب يكمّل — الباقة مستقلة عن ده).
   */
  parentInvite?: StudentParentInvite | null;
  /** نتائج اختبارات الدروس — أساس تقارير ولي الأمر */
  quizResults?: QuizResult[];
  /**
   * دفتر الأخطاء: أسئلة غلط فيها الطالب في اختبارات اتصححت، عشان يعيد
   * محاولتها بعد أيام. غايب خالص لحد أول غلطة تتسجل (النتائج القديمة
   * كانت صح/إجمالي بس، فمفيش أسئلة نرجع لها منها). آخر ٢٠٠ سؤال بس.
   */
  mistakeNotebook?: MistakeEntry[];
  /**
   * ملاحظات الطالب نفسه على الدروس (ملاحظاتي): ملاحظة واحدة لكل درس،
   * غايبة خالص لحد أول ملاحظة يكتبها. آخر ٢٠٠ ملاحظة و٢٠٠٠ حرف
   * للملاحظة (lessonNotes.ts). كلام الطالب لنفسه: مفيهاش درجات،
   * ومش بتظهر لولي الأمر ولا المدرس في أي شاشة.
   */
  lessonNotes?: LessonNote[];
  /**
   * اختبار تحديد المستوى: آخر محاولة مسجلة وآخر تأجيل، عشان الكارت
   * ما يتلاحقش بيه الطالب والإعادة تبقى بعد شهر تقريبا. غايب خالص
   * لحد أول محاولة أو تأجيل، والنتيجة نفسها في `quizResults`.
   */
  placementDiagnostic?: PlacementDiagnosticState;
  /** عدد ساعات المذاكرة اليومية اللي اختارها وقت التسجيل (يبدأ منها معالج الخطة) */
  preferredDailyHours?: number;
  /** الحساب اتعمل بس لسه مستني كود التفعيل — التطبيق مقفول لحد ما يدخل الكود */
  activationPending?: boolean;
  /** الباقة والمدة اللي اختارها وقت التسجيل (طلب بس — الباقة الفعلية بتيجي من الكود) */
  requestedPlan?: SubscriptionPlan;
  requestedMonths?: number;
  /** الاسم بالإنجليزي */
  fullNameEn?: string;
  overallProgress: number; // 0-100
  notes?: string;
  /**
   * نبضة حضور: آخر قسم فاتحه الطالب وإمتى. تطبيق الطالب بيكتبها، ووضع
   * المعاينة عند الأدمن بيقراها عشان يعرف الطالب بيعمل إيه دلوقتي.
   */
  presence?: StudentPresence | null;
  /**
   * عدّادات الباقة (أسئلة اليوم + امتحانات الشهر والأسبوع). بتتكتب من تطبيق
   * الطالب نفسه بعد ما الأسئلة تتقدّم، وما بتمسش أي حقل تاني في المستند.
   */
  usage?: PlanUsage | null;
}

/** الأقسام اللي بنسجّل فيها الحضور (نفس تابات لوحة الطالب). */
export type PresenceScreen =
  | 'home'
  | 'plan'
  | 'curriculum'
  | 'questions'
  | 'teachers'
  | 'changes'
  | 'question_edit'
  | 'exam'
  | 'settings'
  | 'devices';

export interface StudentPresence {
  screen: PresenceScreen;
  /** الدرس المفتوح، لو الطالب جوه درس بعينه */
  lessonId?: string;
  /** وقت النبضة ISO */
  at: string;
}

export type ParentInviteStatus = 'pending' | 'redeemed' | 'revoked';

/**
 * دعوة ولي الأمر — مستندها في `parentInvites/{code}`. الكود هو التصريح:
 * مين معاه الكود يقدر يفتح حساب ولي أمر مربوط بالطالب ده.
 */
export interface ParentInvite {
  code: string;
  studentId: string;
  /** الإيميل اللي الحساب لازم يتعمل بيه — مفيش هوية تانية مقبولة */
  email: string;
  nameAr: string;
  nameEn: string;
  phone: string;
  status: ParentInviteStatus;
  /** الطالب اللي عمل الدعوة — هو اللي يقدر يلغيها */
  createdByUid: string;
  createdAt?: unknown;
  expiresAt: string;
  redeemedByUid?: string;
  redeemedAt?: string;
}

/**
 * حساب ولي الأمر: مستنده في `parents/{uid}` وده نفس الـ uid بتاع Firebase Auth.
 * كلمة المرور مش هنا ولا في أي مكان عندنا — بتتخزن عند Firebase Auth بس.
 */
export interface ParentAccount {
  uid: string;
  email: string;
  nameAr: string;
  nameEn: string;
  phone: string;
  /** الطلبة اللي ولي الأمر ده يقدر يقرا ملفاتهم (الأخوات بيشتركوا في نفس الحساب) */
  studentIds: string[];
  /** الطالب اللي عمل الدعوة — هو اللي يقدر يلغي الوصول */
  createdByUid: string;
  /** كود الدعوة اللي الحساب اتفتح بيه */
  inviteCode: string;
  /** active = الوصول شغال؛ revoked = الطالب لغى الوصول */
  status: 'active' | 'revoked';
  createdAt?: unknown;
}

/** نسخة الدعوة اللي بتتخزن على ملف الطالب — من غير أي كلمة مرور */
export interface StudentParentInvite {
  code: string;
  email: string;
  nameAr: string;
  nameEn: string;
  phone: string;
  status: ParentInviteStatus;
  /** وقت إنشاء الدعوة ISO */
  createdAt: string;
}

/** حالة اختبار تحديد المستوى على ملف الطالب: تواريخ بس، من غير أي درجة */
export interface PlacementDiagnosticState {
  /** آخر محاولة اتسجلت فعلا ISO، وغايب لو لسه ما عملش الاختبار */
  lastAttemptAt?: string;
  /** آخر مرة أجّل الاختبار ISO، وغايب لو ما أجّلش */
  skippedAt?: string;
}

/** نتيجة اختبار درس — بتتسجل لما الطالب يخلص كويز، وأساس تقارير الامتحانات */
export interface QuizResult {
  /** lessonId بنك الأسئلة اللي جه منه الاختبار */
  lessonId: string;
  /**
   * هوية درس المنهج (`StudySession.lessonId`) لو الاختبار اتفتح من
   * جلسة بعينها في خطة الطالب. غايبة في اختبارات صفحة الأسئلة
   * والنتائج القديمة، وساعتها الربط بالجلسات بيقع على العنوان.
   */
  curriculumLessonId?: string;
  lessonTitle: string;
  correct: number;
  total: number;
  /** وقت الإنهاء ISO */
  at: string;
  /**
   * مصدر المحاولة. المحاكاة وتحديد المستوى بيتسجلوا نتيجة لكل درس
   * عشان الضعف ودفتر الأخطاء، وكل نتائج المحاولة الواحدة شايلة نفس
   * `attemptId` عشان عدّادات «عدد الاختبارات» ما تعدّش المحاولة
   * الواحدة بعدد دروسها. غايب في نتائج درس واحدة والنتائج القديمة.
   */
  source?: 'lesson' | 'simulation' | 'placement';
  attemptId?: string;
}

/**
 * سؤال واحد في دفتر الأخطاء. نص السؤال وإجابته الصح نسخة محفوظة وقت
 * الغلطة (مقصوصة بسقف)، عشان إعادة المحاولة تشتغل من غير تحميل بنك
 * الكتاب كله. مفيش أي درجة أو نسبة هنا عن قصد: الدفتر أداة مراجعة،
 * مش تقرير نتائج (قاعدة ولي الأمر في `mistakeNotebook.ts`).
 */
export interface MistakeEntry {
  /** id السؤال في بنك الأسئلة (فريد عبر الكتب) */
  questionId: string;
  /** lessonId بنك الأسئلة اللي جه منه السؤال */
  lessonId: string;
  lessonTitle: string;
  /** مفتاح المادة من مفتاح الكتاب، وغايب لو مش معروف */
  subject?: string;
  /** نص السؤال كما اتعرض وقت الغلطة */
  prompt: string;
  format: 'mcq' | 'blank';
  /** اختيارات السؤال لو اختيار من متعدد، وغايبة في الأكمل */
  options?: string[];
  /** الإجابة الصح كما كانت وقت الغلطة (للكشف وإعادة التصحيح) */
  answer: string;
  /** عدد مرات الغلط في السؤال ده (١ على الأقل) */
  attempts: number;
  /** أول غلطة ISO */
  firstWrongAt: string;
  /** آخر غلطة ISO */
  lastWrongAt: string;
  /** يوم إعادة المحاولة YYYY-MM-DD (بتوقيت القاهرة) */
  dueOn: string;
  /** اتجاوب صح بعد كده وخرج من الدفتر النشط ISO، وغايب طول ما هو نشط */
  masteredAt?: string;
}

/**
 * ملاحظة الطالب على درس واحد، بكلامه هو. العنوان والمادة والباب نسخة
 * محفوظة وقت الكتابة، عشان الملاحظة تفضل مقروءة ومفهومة حتى لو الخطة
 * اتعاد بناؤها أو الدرس خرج منها. مفيش أي درجة أو نتيجة هنا عن قصد.
 */
export interface LessonNote {
  /**
   * هوية الدرس: `StudySession.lessonId` (مرحلة|مادة|باب|رقم) لما
   * الجلسة ليها هوية منهج، وإلا مفتاح من المادة والباب المطبّعين
   * (`t|مادة|باب`) للجلسات القديمة وجلسات مراجعة الباب والتجريبي،
   * عشان الملاحظة تعيش بعد إعادة بناء الخطة (id الجلسة موضعي وبيتغير).
   */
  lessonKey: string;
  /** عنوان الدرس وقت الكتابة (من غير لاحقة الصفحات) */
  title: string;
  /** اسم المادة وقت الكتابة، وغايب في التجريبي العام */
  subject?: string;
  /** اسم الباب وقت الكتابة لو معروف */
  chapter?: string;
  /** نص الملاحظة نفسه، بسقف ٢٠٠٠ حرف */
  text: string;
  /** آخر تعديل ISO */
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  adminId: string;
  adminName: string;
  targetStudentId: string;
  studentName: string;
  actionSource: 'ADMIN' | 'STUDENT';
  changedField: string;
  oldValue: string;
  newValue: string;
  reason: string;
  timestamp: string;
}

export interface GeneratedActivationCode {
  id: string;
  code: string;
  plan: SubscriptionPlan;
  durationMonths: number;
  /** لو موجودة: الكود مدته بالأيام (كود تجربة) بدل الشهور */
  durationDays?: number;
  maxDevices: number;
  status: 'Active' | 'Redeemed' | 'Revoked' | 'Expired';
  createdAt: string;
  expiresAt: string;
  assignedStudentId?: string;
  assignedStudentName?: string;
  redeemedAt?: string;
  notes?: string;
  createdByName: string;
}

export type ViewTab =
  | 'students'
  | 'admins'
  | 'delete_students'
  | 'code_generator'
  | 'audit_logs'
  | 'payment_requests'
  | 'measurement'
  | 'questions'
  | 'teachers'
  | 'changes'
  | 'question_edit'
  | 'activation_page'
  | 'student_dashboard'
  | 'parent_dashboard'
  | 'parent_redeem'
  | 'login';

export interface AcademicStageOption {
  id: string;
  labelAr: string;
  labelEn: string;
}


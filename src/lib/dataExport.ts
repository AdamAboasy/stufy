/**
 * تصدير بيانات الطالب — ملف بينزّل على جهازه هو بس
 * ==========================================================
 * الطالب يقدر ينزّل نسخة من بياناته المحفوظة: ملف JSON كامل + ملخص
 * عربي مقروء. التصدير بيتبني في المتصفح وبينزّل مباشرة — مفيش سيرفر
 * ومفيش حاجة بتتبعت لأي حد.
 *
 * الخصوصية بقائمتين، مش بواحدة:
 *  1) قائمة سماح: بنختار الحقول اللي تدخل بالاسم (ملف الطالب الدراسي
 *     وخطته وجلساته ونتائج اختباراته ودفتر أخطائه وملاحظاته على الدروس)، فأي حقل جديد على المستند ما
 *     يدخلش التصدير بالغلط.
 *  2) تنقية عميقة دفاعية: أي مفتاح شكله سرّي جوه البيانات المسموحة
 *     (كلمة مرور، توكن، بصمة جهاز، كود تفعيل/دعوة، رقم قومي…) بيتحذف
 *     مهما كان مكانه، وقيم `data:` (صور base64) بتتشال.
 *
 * اللي مش بيتصدّر أبداً: الرقم القومي، كلمات المرور والتوكنات،
 * الأجهزة المسجلة وبصماتها وعناوين IP، أكواد التفعيل والدعوات
 * ومراجع الدفع، رقم تليفون ولي الأمر (بيانات شخص تاني)، الصورة
 * الشخصية، ملاحظات الإدارة، ونبضة الحضور.
 */
import type { Student } from '../types/index.ts';
import { computeStreak, studyActivityDays } from './streak.ts';
import { sanitizeMistakes } from './mistakeNotebook.ts';
import { sanitizeLessonNotes } from './lessonNotes.ts';
import { countQuizAttempts } from './quizHistory.ts';
import { normalizeCompletedAtTime } from './spacedReview.ts';

/** مفاتيح سرّية بتتحذف من أي عمق، حتى لو ظهرت جوه حقل مسموح */
const SENSITIVE_KEY =
  /password|passwd|secret|token|national_?id|device|fingerprint|activation|invite|payment_?reference|owner_?uid|ip_?address|storage_?path|file_?url|avatar|guardian|presence|registered_?devices/i;

/** مفاتيح بتتحذف بالمطابقة الكاملة بس (الاسم عام وممكن يكون بريء) */
const SENSITIVE_EXACT = new Set(['uid', 'notes', 'code']);

/**
 * مقاطع اسم المفتاح (camelCase/snake_case) اللي وجودها يعني بيانات سرّية
 * أو بيانات شخص تاني. بالمقاطع مش بالاحتواء، فـ author وlessonKey
 * وسessions بيعدّوا، وparentPhone وapiKey وsessionId بيتحذفوا.
 * تليفون/إيميل الطالب نفسه بيعدّي من قائمة سماح البروفايل، مش من هنا.
 */
const SENSITIVE_SEGMENTS = new Set([
  'password', 'passwd', 'secret', 'token', 'credential', 'credentials',
  'otp', 'auth', 'cookie', 'session', 'private', 'apikey',
  'guardian', 'parent', 'father', 'mother', 'whatsapp', 'phone', 'email',
  'national', 'device', 'devices', 'fingerprint', 'activation', 'invite',
  'payment', 'avatar', 'presence', 'address', 'birth', 'religion', 'uid'
]);

const isSensitiveKey = (key: string): boolean => {
  if (SENSITIVE_KEY.test(key) || SENSITIVE_EXACT.has(key)) return true;
  const segments = key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (segments.some(seg => SENSITIVE_SEGMENTS.has(seg))) return true;
  // apiKey بتتقسم api+key، وkey لوحدها بريئة (lessonKey)
  return segments.includes('api') && segments.includes('key');
};

/**
 * تنقية عميقة: بترجع نسخة من القيمة من غير أي مفتاح سرّي ومن غير
 * قيم `data:` الضخمة. الباقي (نصوص/أرقام/تواريخ) بيعدّي زي ما هو.
 */
const MAX_SCRUB_DEPTH = 12;

export const scrubForExport = (value: unknown): unknown => {
  // دورات وعمق مبالغ فيه (بيانات بايظة على المستند) ما يوقعوش
  // التصدير بفيض مكدس: الدورة بتتقطع والعمق ليه سقف
  const seen = new WeakSet<object>();
  const scrub = (v: unknown, depth: number): unknown => {
    if (Array.isArray(v)) {
      if (depth > MAX_SCRUB_DEPTH || seen.has(v)) return null;
      seen.add(v);
      return v.map(item => scrub(item, depth + 1));
    }
    if (v && typeof v === 'object') {
      if (depth > MAX_SCRUB_DEPTH || seen.has(v)) return null;
      seen.add(v);
      const out: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(v as Record<string, unknown>)) {
        if (isSensitiveKey(key)) continue;
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        if (item === undefined) continue;
        out[key] = scrub(item, depth + 1);
      }
      return out;
    }
    if (typeof v === 'string' && v.trimStart().toLowerCase().startsWith('data:')) return null;
    return v;
  };
  return scrub(value, 0);
};

const pick = (obj: Record<string, unknown>, keys: string[]): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = scrubForExport(obj[k]);
  return out;
};

/** حقول سجل دفتر الأخطاء اللي تدخل التصدير، بالاسم بس */
const MISTAKE_EXPORT_FIELDS = [
  'questionId', 'lessonId', 'lessonTitle', 'subject', 'prompt', 'format',
  'options', 'answer', 'attempts', 'firstWrongAt', 'lastWrongAt', 'dueOn',
  'masteredAt'
];

/**
 * دفتر الأخطاء للتصدير: تنضيف الأول (البايظ بيترمي والتكرار بيندمج
 * والسقف بيطبق، زي ما بيتحفظ)، وبعدين قائمة سماح لكل سجل وتنقية
 * عميقة، فأي حقل غريب اتزرع على سجل ما يطلعش في النسخة.
 */
const exportMistakeNotebook = (student: Student): Record<string, unknown>[] =>
  sanitizeMistakes(student.mistakeNotebook).map(entry =>
    pick(entry as unknown as Record<string, unknown>, MISTAKE_EXPORT_FIELDS)
  );

/** حقول ملاحظة الدرس اللي تدخل التصدير، بالاسم بس */
const LESSON_NOTE_EXPORT_FIELDS = ['lessonKey', 'title', 'subject', 'chapter', 'text', 'updatedAt'];

/**
 * ملاحظات الطالب على الدروس للتصدير: كتابته هو فبتدخل نسخته هو،
 * بنفس قاعدة دفتر الأخطاء: تنضيف الأول وبعدين قائمة سماح وتنقية
 * عميقة، فأي حقل غريب اتزرع على ملاحظة ما يطلعش في النسخة.
 */
const exportLessonNotes = (student: Student): Record<string, unknown>[] =>
  sanitizeLessonNotes(student.lessonNotes).map(note =>
    pick(note as unknown as Record<string, unknown>, LESSON_NOTE_EXPORT_FIELDS)
  );

export interface ActivitySummary {
  sessionsTotal: number;
  sessionsCompleted: number;
  /** مكتملة ومتسجلة لحظة إتمامها بساعة صالحة؛ القديمة بالتاريخ بس برّه العدد */
  sessionsCompletedWithTime: number;
  completedMinutes: number;
  activeDays: number;
  streakCurrent: number;
  streakActiveToday: boolean;
  lastActiveDate: string | null;
  quizCount: number;
  quizCorrect: number;
  quizTotal: number;
  /** null لما مفيش اختبارات أصلاً — مش صفر مضلّل */
  quizAccuracyPercent: number | null;
  /** دفتر الأخطاء: نشط، ومستحق إعادة لحد يوم التصدير، ومتقن */
  mistakesActive: number;
  mistakesDue: number;
  mistakesMastered: number;
  /** ملاحظات الطالب على الدروس اللي دخلت التصدير */
  lessonNotes: number;
  overallProgress: number;
}

export interface StudentDataExport {
  exportVersion: 1;
  exportedAt: string;
  profile: Record<string, unknown>;
  activitySummary: ActivitySummary;
  [key: string]: unknown;
}

/** اللي التصدير مش شاملُه — بيظهر للطالب في الواجهة وفي الملخص */
export const EXPORT_EXCLUDED_AR: string[] = [
  'الرقم القومي',
  'كلمة المرور وأي توكنات دخول',
  'الأجهزة المسجلة وبصماتها',
  'أكواد التفعيل ودعوة ولي الأمر ومراجع الدفع',
  'رقم تليفون ولي الأمر',
  'الصورة الشخصية وملاحظات الإدارة'
];

const localIsoDay = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** أسماء الملفات بتاريخ اليوم: ssp-my-data-2026-12-21.json / .txt */
export const exportFilenames = (now: Date): { json: string; summary: string } => {
  const day = localIsoDay(now);
  return {
    json: `ssp-my-data-${day}.json`,
    summary: `ssp-my-summary-${day}.txt`
  };
};

/**
 * بيبني نسخة التصدير من مستند الطالب المحفوظ. دالة نقية:
 * نفس المدخلات = نفس المخرجات، ومفيش أي إرسال أو تخزين.
 */
export const buildStudentDataExport = (student: Student, now: Date): StudentDataExport => {
  const raw = student as unknown as Record<string, unknown>;
  const sessions = student.generatedPlan?.sessions ?? [];
  const quiz = student.quizResults ?? [];
  const streak = computeStreak(
    sessions,
    localIsoDay(now),
    student.studyProfile?.daysOff ?? student.studyPreferences?.daysOff ?? []
  );
  const mistakeNotebook = exportMistakeNotebook(student);
  const lessonNotes = exportLessonNotes(student);
  const exportDay = localIsoDay(now);
  const quizCorrect = quiz.reduce((sum, q) => sum + (q.correct || 0), 0);
  const quizTotal = quiz.reduce((sum, q) => sum + (q.total || 0), 0);

  return {
    exportVersion: 1,
    exportedAt: now.toISOString(),
    profile: pick(raw, [
      'studentId', 'fullName', 'fullNameAr', 'fullNameEn', 'email', 'phoneNumber',
      'gender', 'academicYear', 'academicYearAr', 'curriculumStageId', 'academicPath',
      'status', 'subscriptionPlan', 'registrationDate', 'subscriptionExpiryDate',
      'lastActivity', 'preferredDailyHours', 'overallProgress'
    ]),
    studyProfile: scrubForExport(student.studyProfile ?? null),
    studyPreferences: scrubForExport(student.studyPreferences ?? null),
    reminder: student.reminder
      ? pick(student.reminder as unknown as Record<string, unknown>, ['enabled', 'time', 'restDays', 'timeZone'])
      : null,
    plan: scrubForExport(student.generatedPlan ?? null),
    studyPlans: scrubForExport(student.studyPlans ?? []),
    subjects: scrubForExport(student.subjects ?? []),
    dailyTasks: scrubForExport(student.dailyTasks ?? []),
    revisionPlanner: scrubForExport(student.revisionPlanner ?? null),
    performanceReport: scrubForExport(student.performanceReport ?? null),
    quizResults: scrubForExport(quiz),
    mistakeNotebook,
    lessonNotes,
    uploadedBooks: scrubForExport(student.uploadedPdfs ?? []),
    usage: scrubForExport(student.usage ?? null),
    activitySummary: {
      sessionsTotal: sessions.length,
      sessionsCompleted: sessions.filter(s => s.isCompleted).length,
      sessionsCompletedWithTime: sessions.filter(
        s => s.isCompleted && normalizeCompletedAtTime(s.completedAtTime) !== null
      ).length,
      completedMinutes: sessions
        .filter(s => s.isCompleted)
        .reduce((sum, s) => sum + (s.durationMinutes || 0), 0),
      activeDays: studyActivityDays(sessions).size,
      streakCurrent: streak.current,
      streakActiveToday: streak.activeToday,
      lastActiveDate: streak.lastActiveDate,
      quizCount: countQuizAttempts(quiz),
      quizCorrect,
      quizTotal,
      quizAccuracyPercent: quizTotal > 0 ? Math.round((quizCorrect / quizTotal) * 100) : null,
      mistakesActive: mistakeNotebook.filter(e => !e.masteredAt).length,
      mistakesDue: mistakeNotebook.filter(
        e => !e.masteredAt && typeof e.dueOn === 'string' && e.dueOn !== '' && e.dueOn <= exportDay
      ).length,
      mistakesMastered: mistakeNotebook.filter(e => Boolean(e.masteredAt)).length,
      lessonNotes: lessonNotes.length,
      overallProgress: student.overallProgress ?? 0
    },
    excludedFromExport: EXPORT_EXCLUDED_AR
  };
};

/**
 * ملخص عربي مقروء — بيتبني من نسخة التصدير المنقّاة نفسها،
 * فمستحيل يسرّب حاجة الـ JSON ما فيهاش.
 */
export const buildArabicSummary = (data: StudentDataExport): string => {
  const p = data.profile;
  const a = data.activitySummary;
  const plan = data.plan as { bookTitle?: string; examDate?: string; startDate?: string } | null;
  const quiz = (data.quizResults as { lessonTitle: string; correct: number; total: number; at: string }[]) ?? [];
  const lines: string[] = [
    'ملخص بياناتي — مخطط الدراسة الذكي',
    `تاريخ التصدير: ${data.exportedAt.slice(0, 10)}`,
    '',
    `الاسم: ${p.fullNameAr || p.fullName || '—'}`,
    `كود الطالب: ${p.studentId || '—'}`,
    `السنة الدراسية: ${p.academicYearAr || p.academicYear || '—'}`,
    `الباقة: ${p.subscriptionPlan || '—'}`,
    `تاريخ التسجيل: ${String(p.registrationDate || '—').slice(0, 10)}`,
    '',
    'نشاطي:',
    `- جلسات خلّصتها: ${a.sessionsCompleted} من ${a.sessionsTotal}`,
    `- منها متسجلة بساعة إتمامها: ${a.sessionsCompletedWithTime}`,
    `- دقائق مذاكرة مسجلة: ${a.completedMinutes}`,
    `- أيام نشاط: ${a.activeDays}`,
    `- سلسلة أيام المذاكرة الحالية: ${a.streakCurrent}`,
    `- آخر يوم نشاط: ${a.lastActiveDate || 'لسه مفيش'}`,
    `- نسبة التقدم العامة: ${a.overallProgress}%`
  ];

  if (plan) {
    lines.push('', 'خطتي الحالية:');
    if (plan.bookTitle) lines.push(`- المنهج: ${plan.bookTitle}`);
    if (plan.startDate) lines.push(`- بداية الخطة: ${plan.startDate}`);
    if (plan.examDate) lines.push(`- تاريخ الامتحان المستهدف: ${plan.examDate}`);
  } else {
    lines.push('', 'خطتي الحالية: لسه ما عملتش خطة.');
  }

  lines.push('', 'اختباراتي:');
  if (quiz.length === 0) {
    lines.push('- لسه ما حلّيتش اختبارات دروس.');
  } else {
    lines.push(
      `- عدد الاختبارات: ${a.quizCount} · إجابات صح: ${a.quizCorrect} من ${a.quizTotal}` +
        (a.quizAccuracyPercent !== null ? ` (${a.quizAccuracyPercent}%)` : '')
    );
    for (const q of quiz) {
      lines.push(`- ${String(q.at || '').slice(0, 10)} · ${q.lessonTitle}: ${q.correct}/${q.total}`);
    }
  }

  lines.push('', 'دفتر الأخطاء:');
  if (a.mistakesActive + a.mistakesMastered === 0) {
    lines.push('- لسه مفيش أسئلة في دفتر الأخطاء.');
  } else {
    lines.push(
      `- أسئلة لسه بتتراجع: ${a.mistakesActive} · منها مستحق إعادة دلوقتي: ${a.mistakesDue} · أسئلة اتقنت: ${a.mistakesMastered}`
    );
    lines.push('- نص الأسئلة وإجاباتها موجودة في ملف JSON اللي نزل مع الملخص ده.');
  }

  const notes = (data.lessonNotes as { title: string; subject?: string; text: string; updatedAt: string }[]) ?? [];
  lines.push('', 'ملاحظاتي على الدروس:');
  if (notes.length === 0) {
    lines.push('- لسه ما كتبتش ملاحظات على الدروس.');
  } else {
    lines.push(`- عندك ${notes.length} ملاحظة، الأحدث الأول:`);
    for (const note of notes) {
      lines.push(`- ${String(note.updatedAt || '').slice(0, 10)} · ${note.subject ? `${note.subject}: ` : ''}${note.title}`);
      for (const part of String(note.text || '').split('\n')) lines.push(`  ${part}`);
    }
  }

  lines.push(
    '',
    'الملف ده اتعمل على جهازك بس وماتبعتش لأي حد.',
    `مش شامل: ${EXPORT_EXCLUDED_AR.join('، ')}.`,
    'التفاصيل الكاملة (الخطة والجلسات كلها) موجودة في ملف JSON اللي نزل مع الملخص ده.'
  );
  return lines.join('\n') + '\n';
};

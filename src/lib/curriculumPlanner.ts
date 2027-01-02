/**
 * محرك توزيع المنهج على الوقت (v2 — خطة واقعية)
 * ============================================
 * - الوحدة الأساسية = **درس واحد** بزمنه الحقيقي (مثلاً رياضيات 55 دقيقة)،
 *   مش «باب كامل» في جلسة واحدة.
 * - كل يوم له سقف زمني (ساعات الطالب × 85% للاستراحات) وبنمشي عليه: مفيش يوم
 *   فيه دروس أكتر من سقفه.
 * - لو الوقت مش كافي: بنقلّل جولات المراجعة الأول، ولو لسه ناقص بنقول كام درس
 *   ما دخلش الجدول بدل ما نخبّي المشكلة.
 * - المراجعة بتاخد جزء من زمن الدرس (35%) مش زمنه كله.
 *
 * Pure module — unit-tested with node --test.
 */
import type { GeneratedPlan, StudySession, RevisionRound } from '../types/index.ts';
import { totalLessons, type CurriculumSubject, type StageCurriculum } from '../data/curriculum.ts';

const DAY_MS = 24 * 3600 * 1000;
/** نسبة الوقت المتاح اللي بتتحول مذاكرة فعلية (الباقي استراحات/تنقّل) */
export const STUDY_EFFICIENCY = 0.85;
/** زمن مراجعة الدرس كنسبة من زمن دراسته */
export const REVISION_RATIO = 0.35;
const DEFAULT_LESSON_MINUTES = 45;

const toIsoDate = (d: Date): string => {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// حساب بـUTC على سلاسل YYYY-MM-DD: الحساب المحلي بـ24 ساعة بيكرّر يوم
// انتهاء التوقيت الصيفي في مصر وبيضيّع اليوم اللي بعده من الجدول.
const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (fromIso: string, toIso: string): number =>
  Math.max(
    0,
    Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS)
  );

export interface CurriculumPlanInput {
  curriculum: StageCurriculum;
  /** المواد اللي الطالب اختارها (افتراضي: كل مواد المرحلة) */
  subjectIds?: string[];
  examDate: string; // YYYY-MM-DD
  /** ساعات متاحة في اليوم */
  dailyHours: number; // 0.5 .. 12
  /** أيام الراحة 0=الأحد .. 6=السبت */
  daysOff?: number[];
  /** عدد جولات المراجعة المطلوبة (قد ينقص تلقائياً لو الوقت ضيق) */
  revisionRounds: number; // 0..4
  startDate?: string;
  /** عدد الدروس اللي الطالب خلّصها فعلاً في كل مادة (بترتيب الكتاب) — بتتخطّى في الدراسة وبتفضل في المراجعة */
  doneLessons?: Record<string, number>;
}

/** عدد الدروس المتخطّاة لمادة (بين 0 وعدد دروسها) */
export const clampDone = (subject: CurriculumSubject, done?: number): number => {
  const total = subject.chapters.reduce((s, c) => s + c.lessons, 0);
  const n = Math.floor(Number(done) || 0);
  return Math.max(0, Math.min(total, n));
};

const lessonMinutes = (s: CurriculumSubject): number => s.minutesPerLesson || DEFAULT_LESSON_MINUTES;

/** أيام المذاكرة الفعلية (offsets من تاريخ البداية) بعد أيام الراحة */
export const usableDayOffsets = (startDate: string, examDate: string, daysOff: number[] = []): number[] => {
  const total = daysBetween(startDate, examDate);
  const out: number[] = [];
  for (let offset = 0; offset < total; offset++) {
    const weekday = new Date(`${addDays(startDate, offset)}T00:00:00Z`).getUTCDay();
    if (!daysOff.includes(weekday)) out.push(offset);
  }
  return out;
};

export const dailyCapacityMinutes = (dailyHours: number): number =>
  Math.max(30, Math.floor(dailyHours * 60 * STUDY_EFFICIENCY));

/** إجمالي الساعات المتاحة فعلياً قبل الامتحان (بعد أيام الراحة) */
export const availableStudyHours = (
  examDate: string,
  dailyHours: number,
  daysOff: number[] = [],
  startDate: string = toIsoDate(new Date())
): number => {
  const usable = usableDayOffsets(startDate, examDate, daysOff).length;
  return Math.round(usable * dailyHours * 10) / 10;
};

const selectSubjects = (curriculum: StageCurriculum, subjectIds?: string[]): CurriculumSubject[] =>
  curriculum.subjects.filter(s =>
    subjectIds && subjectIds.length > 0 ? subjectIds.includes(s.id) : !s.optionalByDefault
  );

const subjectMinutes = (s: CurriculumSubject, done = 0): number =>
  Math.max(0, s.chapters.reduce((sum, c) => sum + c.lessons, 0) - clampDone(s, done)) * lessonMinutes(s);

/** هل الوقت كافي لتغطية المنهج؟ */
export const checkCurriculumFeasibility = (
  curriculum: StageCurriculum,
  subjectIds: string[],
  examDate: string,
  dailyHours: number,
  daysOff: number[] = [],
  startDate: string = toIsoDate(new Date()),
  doneLessons: Record<string, number> = {}
) => {
  const subjects = selectSubjects(curriculum, subjectIds);
  const lessons = subjects.reduce((sum, s) => sum + s.chapters.reduce((i, c) => i + c.lessons, 0) - clampDone(s, doneLessons[s.id]), 0);
  const neededMinutes = subjects.reduce((sum, s) => sum + subjectMinutes(s, doneLessons[s.id]), 0);
  const usable = usableDayOffsets(startDate, examDate, daysOff).length;
  const capacity = dailyCapacityMinutes(dailyHours);
  const availableMinutes = usable * capacity;
  const neededHours = Math.round((neededMinutes / 60) * 10) / 10;
  const availableHours = Math.round((availableMinutes / 60) * 10) / 10;
  const ratio = availableMinutes > 0 ? neededMinutes / availableMinutes : 99;
  const days = daysBetween(startDate, examDate);

  return {
    lessons,
    neededHours,
    availableHours,
    days,
    usableDays: usable,
    ratio,
    isTight: ratio > 0.8,
    isImpossible: ratio > 1,
    messageAr:
      ratio > 1
        ? `الوقت مش كافي: المنهج محتاج ~${neededHours} ساعة مذاكرة والمتاح ${availableHours} ساعة. قلّل المواد أو زوّد ساعات اليوم أو أيام المذاكرة.`
        : ratio > 0.8
        ? `الجدول مضغوط: ~${neededHours} ساعة من ${availableHours} متاحة (من غير مراجعة كتير). التزم بالبرنامج يومياً.`
        : `الوقت مريح: ~${neededHours} ساعة للمذاكرة من ${availableHours} متاحة، وفاضل وقت للمراجعة.`,
    messageEn:
      ratio > 1
        ? `Not enough time: ~${neededHours}h of study needed vs ${availableHours}h available. Drop a subject or add study time.`
        : ratio > 0.8
        ? `Tight: ~${neededHours}h out of ${availableHours}h available (little room for revision).`
        : `Comfortable: ~${neededHours}h of study out of ${availableHours}h, with time left to revise.`
  };
};

export type HoursVerdict = 'ok' | 'plenty' | 'low' | 'impossible' | 'no-days';

export interface HoursRecommendation {
  /** ساعات يومية مريحة (استخدام ~70% من الوقت المتاح) */
  recommendedHours: number;
  verdict: HoursVerdict;
  /** الطالب هيبدأ كل المواد من الأول؟ */
  fromScratch: boolean;
  /** هل الرقم الموصى بيه واقعي (≤ 8 ساعات)؟ */
  realistic: boolean;
  remainingLessons: number;
  messageAr: string;
  messageEn: string;
}

const COMFORT_UTILIZATION = 0.7;
const MAX_REALISTIC_HOURS = 8;

/**
 * توصية بعدد ساعات المذاكرة اليومية بحسب اللي فاضل من المنهج (بعد نقطة البداية) وتاريخ الامتحان.
 * المقياس: الدراسة + جولات المراجعة تاخد ~70% بس من الوقت المتاح، عشان ميبقاش فيه ضغط ويفضل هامش.
 */
export const recommendDailyHours = (
  curriculum: StageCurriculum,
  subjectIds: string[],
  examDate: string,
  dailyHours: number,
  daysOff: number[] = [],
  startDate: string = toIsoDate(new Date()),
  doneLessons: Record<string, number> = {},
  revisionRounds = 1
): HoursRecommendation => {
  const subjects = selectSubjects(curriculum, subjectIds);
  const studyMinutes = subjects.reduce((sum, s) => sum + subjectMinutes(s, doneLessons[s.id]), 0);
  const remainingLessons = subjects.reduce(
    (sum, s) => sum + s.chapters.reduce((i, c) => i + c.lessons, 0) - clampDone(s, doneLessons[s.id]),
    0
  );
  const fromScratch = subjects.every(s => clampDone(s, doneLessons[s.id]) === 0);
  const usable = usableDayOffsets(startDate, examDate, daysOff).length;
  const rounds = Math.max(0, Math.min(4, Math.round(revisionRounds)));
  const need = studyMinutes * (1 + REVISION_RATIO * rounds);

  if (usable === 0) {
    return {
      recommendedHours: 0, verdict: 'no-days', fromScratch, realistic: false, remainingLessons,
      messageAr: 'مفيش أيام مذاكرة قبل الامتحان. غيّر تاريخ الامتحان أو قلّل أيام الراحة.',
      messageEn: 'No study days before the exam. Change the exam date or reduce days off.'
    };
  }

  const perHour = usable * 60 * STUDY_EFFICIENCY * COMFORT_UTILIZATION;
  const recommendedHours = Math.max(0.5, Math.ceil((need / perHour) * 2) / 2);
  const realistic = recommendedHours <= MAX_REALISTIC_HOURS;
  const availableAtChosen = usable * dailyCapacityMinutes(dailyHours);
  const hardFits = studyMinutes <= availableAtChosen;

  let verdict: HoursVerdict;
  if (dailyHours >= recommendedHours + 2 && studyMinutes > 0) verdict = 'plenty';
  else if (dailyHours >= recommendedHours) verdict = 'ok';
  else if (hardFits) verdict = 'low';
  else verdict = 'impossible';
  if (studyMinutes === 0) verdict = 'ok';

  const h = (n: number, ar: boolean) => (ar ? (n === 1 ? 'ساعة' : n === 2 ? 'ساعتين' : `${n} ساعة`) : `${n} h`);
  const why = {
    ar: fromScratch ? `علشان هتبدأ من الأول (${remainingLessons} درس)` : `علشان فاضل ${remainingLessons} درس`,
    en: fromScratch ? `since you start from the beginning (${remainingLessons} lessons)` : `with ${remainingLessons} lessons left`
  };
  const tooMuchAr = realistic ? '' : ' ده كتير على كل يوم: قلّل المواد أو ابدأ من درس أبعد.';
  const tooMuchEn = realistic ? '' : ' That is a lot for every day: drop a subject or start further in.';

  const messages: Record<HoursVerdict, { ar: string; en: string }> = {
    ok: {
      ar: `ساعاتك مظبوطة (${h(dailyHours, true)} في اليوم). كده هتخلّص المنهج وتراجع من غير ضغط.`,
      en: `Your hours are right (${h(dailyHours, false)} a day). You will finish and revise without pressure.`
    },
    plenty: {
      ar: `عندك وقت زيادة. ${h(recommendedHours, true)} في اليوم كفاية ${why.ar}، وتفضل مرتاح.`,
      en: `You have spare time. ${h(recommendedHours, false)} a day is enough ${why.en}, and you stay comfortable.`
    },
    low: {
      ar: `${why.ar} ننصحك بـ${h(recommendedHours, true)} في اليوم عشان ميبقاش فيه ضغط. بـ${h(dailyHours, true)} هتخلّص بس من غير مراجعة كفاية.${tooMuchAr}`,
      en: `${why.en} we suggest ${h(recommendedHours, false)} a day to avoid pressure. With ${h(dailyHours, false)} you finish but with little revision.${tooMuchEn}`
    },
    impossible: {
      ar: `${why.ar} بـ${h(dailyHours, true)} مش هتلحق. محتاج على الأقل ${h(recommendedHours, true)} في اليوم.${tooMuchAr}`,
      en: `${why.en} ${h(dailyHours, false)} a day will not be enough. You need about ${h(recommendedHours, false)}.${tooMuchEn}`
    },
    'no-days': { ar: '', en: '' }
  };

  return {
    recommendedHours, verdict, fromScratch, realistic, remainingLessons,
    messageAr: messages[verdict].ar, messageEn: messages[verdict].en
  };
};

/**
 * هوية درس المنهج الثابتة اللي بتتختم على جلسة الدراسة
 * (`StudySession.lessonId`): مرحلة + مادة + باب + رقم الدرس جوه الباب.
 * ثابتة عبر إعادة توليد الخطة لنفس المنهج، وبتفرّق درسين بنفس العنوان
 * في بابين/مادتين. مش lessonId بنك الأسئلة — ترقيم البنك مختلف عن
 * ترتيب دروس المنهج في أغلب الكتب (اتقاس على المانيفست)، فالمساواة
 * بينهم كانت هتربط جلسات بدروس غلط.
 */
export const curriculumLessonId = (
  stageId: string,
  subjectId: string,
  chapterId: string,
  lessonNo: number
): string => `${stageId}|${subjectId}|${chapterId}|${lessonNo}`;

type Lesson = {
  /** هوية درس المنهج — بتتنقل لجلسة الدراسة زي ما هي */
  lessonId: string;
  subject: CurriculumSubject;
  chapterIndex: number;
  chapterTitleAr: string;
  chapterTitleEn: string;
  lessonNo: number;
  lessonsInChapter: number;
  lessonTitle?: string;
  page?: number;
  pageTo?: number;
  minutes: number;
};

/**
 * جزء «اسم الباب» في عنوان الجلسة. الباب اللي عنوانه بقى اسم الكتاب نفسه
 * (بعد ما عنوان صفحة مش درس اتشال) مش بيتكرر في العنوان:
 * «اللغة العربية: أجزاء الكلام (ص 13–20)» بدل «اللغة العربية، اللغة العربية: …».
 */
const chapterPart = (chapterTitle: string, subjectName: string, separator: string): string => {
  const chapter = (chapterTitle || '').trim();
  if (!chapter || chapter === (subjectName || '').trim()) return '';
  return `${separator}${chapter}`;
};

/** ترتيب الدروس: داخل كل مادة بترتيب الأبواب، وبين المواد بالتناوب حسب نسبة الإنجاز */
const orderLessons = (
  stageId: string,
  subjects: CurriculumSubject[],
  done: Record<string, number> = {}
): Lesson[] => {
  const queues = subjects.map(subject => {
    const items: Lesson[] = [];
    subject.chapters.forEach((chapter, chapterIndex) => {
      for (let n = 1; n <= chapter.lessons; n++) {
        const real = chapter.lessonList?.[n - 1];
        items.push({
          lessonId: curriculumLessonId(stageId, subject.id, chapter.id, n),
          lessonTitle: real?.title,
          page: real?.page,
          pageTo: real?.pageTo,
          subject,
          chapterIndex,
          chapterTitleAr: chapter.titleAr,
          chapterTitleEn: chapter.titleEn,
          lessonNo: n,
          lessonsInChapter: chapter.lessons,
          minutes: lessonMinutes(subject)
        });
      }
    });
    return { items: items.slice(clampDone(subject, done[subject.id])), done: 0 };
  });

  const out: Lesson[] = [];
  const remaining = () => queues.some(q => q.done < q.items.length);
  while (remaining()) {
    let best = -1;
    let bestProgress = Infinity;
    queues.forEach((q, i) => {
      if (q.done >= q.items.length) return;
      const progress = q.done / q.items.length;
      if (progress < bestProgress) {
        bestProgress = progress;
        best = i;
      }
    });
    const q = queues[best];
    out.push(q.items[q.done++]);
  }
  return out;
};

export const buildCurriculumPlan = (input: CurriculumPlanInput): GeneratedPlan => {
  const startDate = input.startDate || toIsoDate(new Date());
  const examDate = input.examDate || toIsoDate(new Date(Date.now() + 30 * DAY_MS));
  const subjects = selectSubjects(input.curriculum, input.subjectIds);
  const capacity = dailyCapacityMinutes(input.dailyHours);
  const dailyMinutes = Math.max(30, Math.round(input.dailyHours * 60));

  // مفيش يوم مذاكرة صالح (امتحان النهارده/فات، أو كل الأيام راحة):
  // الخطة بتطلع فاضية وكل الدروس unscheduled مع تحذير صريح، مش جلسات
  // مخترعة على يوم راحة أو يوم الامتحان نفسه.
  const usable = usableDayOffsets(startDate, examDate, input.daysOff || []);

  const lessons = orderLessons(input.curriculum.stageId, subjects, input.doneLessons);
  // المراجعة بتغطي كل الأبواب حتى اللي الطالب خلّص دروسها قبل كده
  const allLessons = input.doneLessons ? orderLessons(input.curriculum.stageId, subjects) : lessons;
  const studyMinutesTotal = lessons.reduce((sum, l) => sum + l.minutes, 0);

  // مراجعة جولة واحدة = 35% من زمن الدراسة
  const revisionMinutesPerRound = Math.round(studyMinutesTotal * REVISION_RATIO);
  const daysForStudy = Math.max(1, Math.ceil(studyMinutesTotal / capacity));
  const daysPerRound = Math.max(1, Math.ceil(revisionMinutesPerRound / capacity));

  /* ---- كام جولة مراجعة تتسع فعلاً؟ ---- */
  let rounds = Math.max(0, Math.min(4, Math.round(input.revisionRounds)));
  const fits = (r: number) => daysForStudy + r * daysPerRound + (r > 0 ? 1 : 0) <= usable.length;
  while (rounds > 0 && !fits(rounds)) rounds--;

  const mockDays = rounds > 0 ? 1 : 0;
  const availableDays = usable.length - mockDays;
  const slack = Math.max(0, availableDays - daysForStudy - rounds * daysPerRound);
  // الفائض بيتوزع: أكتر من نصه للدراسة (حِمل أخف) والباقي للمراجعة
  const studyDays = Math.min(availableDays, daysForStudy + (rounds > 0 ? Math.round(slack * 0.55) : slack));
  const revisionDaysTotal = rounds > 0 ? availableDays - studyDays : 0;

  const studyOffsets = usable.slice(0, studyDays);
  const revisionOffsets = usable.slice(studyDays, studyDays + revisionDaysTotal);
  const mockOffset = mockDays ? usable[usable.length - 1] : null;

  /* ---------- 1) الدراسة: توزيع الدروس بالتساوي على أيام الدراسة ---------- */
  const sessions: StudySession[] = [];
  const target = studyMinutesTotal / studyOffsets.length; // المتوسط اليومي المطلوب
  let cursor = 0;
  let cumulative = 0;

  studyOffsets.forEach((offset, dayIdx) => {
    const date = addDays(startDate, offset);
    const isLastDay = dayIdx === studyOffsets.length - 1;
    let dayMinutes = 0;
    while (cursor < lessons.length) {
      const lesson = lessons[cursor];
      const wouldBe = dayMinutes + lesson.minutes;
      if (dayMinutes > 0 && wouldBe > capacity) break; // سقف اليوم
      // لو وصلنا لهدف اليوم المتراكم نوقف (إلا آخر يوم)
      if (!isLastDay && dayMinutes > 0 && cumulative >= target * (dayIdx + 1)) break;
      sessions.push({
        id: `cs-${input.curriculum.stageId}-${offset}-${cursor}`,
        lessonId: lesson.lessonId,
        dayIndex: offset,
        date,
        subjectId: lesson.subject.id,
        subjectNameAr: lesson.subject.nameAr,
        chapterTitle: lesson.chapterTitleEn,
        chapterTitleAr: lesson.chapterTitleAr,
        pageFrom: lesson.page || 0,
        pageTo: lesson.pageTo || lesson.page || 0,
        durationMinutes: lesson.minutes,
        kind: 'study',
        roundNumber: 0,
        title: lesson.lessonTitle
          ? `${lesson.subject.name}${chapterPart(lesson.chapterTitleEn, lesson.subject.name, ' — ')}: ${lesson.lessonTitle}${lesson.page ? ` (p. ${lesson.page}${lesson.pageTo ? `–${lesson.pageTo}` : ''})` : ''}`
          : `${lesson.subject.name}${chapterPart(lesson.chapterTitleEn, lesson.subject.name, ' — ')} (${lesson.lessonNo}/${lesson.lessonsInChapter})`,
        titleAr: lesson.lessonTitle
          ? `${lesson.subject.nameAr}${chapterPart(lesson.chapterTitleAr, lesson.subject.nameAr, '، ')}: ${lesson.lessonTitle}${lesson.page ? ` (ص ${lesson.page}${lesson.pageTo ? `–${lesson.pageTo}` : ''})` : ''}`
          : `${lesson.subject.nameAr}${chapterPart(lesson.chapterTitleAr, lesson.subject.nameAr, '، ')} (درس ${lesson.lessonNo} من ${lesson.lessonsInChapter})`,
        isCompleted: false
      });
      dayMinutes += lesson.minutes;
      cumulative += lesson.minutes;
      cursor++;
    }
  });
  const unscheduledLessons = lessons.length - cursor;

  /* ---------- 2) جولات المراجعة (بتغطي كل الأبواب، بزمن مخفّض) ----------
     جلسة الجولة باب كامل مش درس واحد، فمافيهاش lessonId عن قصد. */
  const roundList: RevisionRound[] = [];
  type RevItem = { subject: CurriculumSubject; titleAr: string; titleEn: string; minutes: number };
  const revItems: RevItem[] = [];
  {
    // نفس ترتيب الدراسة، لكن بباب واحد = مراجعة واحدة
    const seen = new Set<string>();
    for (const l of allLessons) {
      const key = `${l.subject.id}:${l.chapterIndex}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const chapterMinutes = l.lessonsInChapter * l.minutes;
      revItems.push({
        subject: l.subject,
        titleAr: l.chapterTitleAr,
        titleEn: l.chapterTitleEn,
        minutes: Math.min(60, Math.max(20, Math.round(chapterMinutes * REVISION_RATIO)))
      });
    }
  }

  if (rounds > 0 && revisionOffsets.length > 0) {
    const base = Math.floor(revisionOffsets.length / rounds);
    const extra = revisionOffsets.length % rounds;
    for (let round = 1; round <= rounds; round++) {
      const startIdx = (round - 1) * base + Math.min(round - 1, extra);
      const size = base + (round <= extra ? 1 : 0);
      const offsets = revisionOffsets.slice(startIdx, startIdx + size);
      if (offsets.length === 0) continue;

      roundList.push({
        id: `cr-${input.curriculum.stageId}-${round}`,
        roundNumber: round,
        title: `Revision round ${round} — all subjects`,
        titleAr: `جولة مراجعة ${round}، كل المواد`,
        targetSubjects: subjects.map(s => s.name),
        progressPercent: 0,
        status: round === 1 ? 'In Progress' : 'Upcoming',
        startDate: addDays(startDate, offsets[0]),
        targetDate: addDays(startDate, offsets[offsets.length - 1])
      });

      // لو أيام الجولة أقل من اللازم نضغط الزمن بنسبة (مش بنحذف أبواب)
      const roundCapacity = offsets.length * capacity;
      const roundNeed = revItems.reduce((sum, r) => sum + r.minutes, 0);
      // 0.9 هامش لتفتيت الأبواب على الأيام (bin packing)
      const scale = Math.min(1, (roundCapacity * 0.9) / roundNeed);

      let dayPos = 0;
      let dayUsed = 0;
      revItems.forEach((item, i) => {
        let minutes = Math.max(10, Math.round(item.minutes * scale));
        if (dayUsed > 0 && dayUsed + minutes > capacity && dayPos < offsets.length - 1) {
          dayPos++;
          dayUsed = 0;
        }
        // آخر يوم في الجولة: ما نعديش سقف اليوم
        if (dayUsed + minutes > capacity) minutes = Math.max(10, capacity - dayUsed);
        dayUsed += minutes;
        const offset = offsets[dayPos];
        sessions.push({
          id: `cs-rev-${round}-${offset}-${i}`,
          dayIndex: offset,
          date: addDays(startDate, offset),
          subjectId: item.subject.id,
          subjectNameAr: item.subject.nameAr,
          chapterTitle: item.titleEn,
          chapterTitleAr: item.titleAr,
          pageFrom: 0,
          pageTo: 0,
          durationMinutes: minutes,
          kind: 'revision',
          roundNumber: round,
          title: `Revision ${round} — ${item.subject.name}: ${item.titleEn}`,
          titleAr: `مراجعة ${round}، ${item.subject.nameAr}: ${item.titleAr}`,
          isCompleted: false
        });
      });
    }
  }

  /* ---------- 3) امتحان تجريبي في آخر يوم قبل الامتحان ---------- */
  if (mockOffset !== null && rounds > 0) {
    sessions.push({
      id: `cs-mock-${mockOffset}`,
      dayIndex: mockOffset,
      date: addDays(startDate, mockOffset),
      chapterTitle: 'Mock exam',
      chapterTitleAr: 'امتحان تجريبي',
      pageFrom: 0,
      pageTo: 0,
      // التجريبي ٩٠–١٨٠ دقيقة، بس عمره ما يعدّي وقت الطالب اليومي نفسه
      // (طالب ساعة/يوم كان بياخد تجريبي ٩٠ دقيقة فوق سقفه).
      durationMinutes: Math.min(180, Math.max(capacity, Math.min(90, dailyMinutes))),
      kind: 'mock',
      roundNumber: rounds + 1,
      title: 'Full mock exam — all subjects',
      titleAr: 'امتحان تجريبي شامل، كل المواد',
      isCompleted: false
    });
  }

  sessions.sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)));

  /* ---------- تحذيرات صريحة ---------- */
  let warningAr: string | undefined;
  let warningEn: string | undefined;
  if (unscheduledLessons > 0) {
    warningAr = `الوقت مش كافي: ${unscheduledLessons} درس مدخلش الجدول. زوّد ساعات اليوم أو أيام المذاكرة أو قلّل المواد.`;
    warningEn = `Not enough time: ${unscheduledLessons} lessons did not fit. Add study time or drop subjects.`;
  } else if (rounds < Math.round(input.revisionRounds)) {
    warningAr = `قلّلنا جولات المراجعة من ${Math.round(input.revisionRounds)} إلى ${rounds} عشان الجدول يفضل واقعي.`;
    warningEn = `Revision rounds reduced from ${Math.round(input.revisionRounds)} to ${rounds} to keep the plan realistic.`;
  }

  const totalLessonsCount = lessons.length;
  const chapterWeights = new Map<string, { subject: CurriculumSubject; idx: number; n: number; ar: string; en: string }>();
  for (const l of lessons) {
    const key = `${l.subject.id}:${l.chapterIndex}`;
    const cur = chapterWeights.get(key);
    if (cur) cur.n++;
    else chapterWeights.set(key, { subject: l.subject, idx: l.chapterIndex, n: 1, ar: l.chapterTitleAr, en: l.chapterTitleEn });
  }

  return {
    id: `plan-${input.curriculum.stageId}-${Date.now()}`,
    bookId: `curriculum-${input.curriculum.stageId}`,
    bookTitle: `${input.curriculum.labelAr}، المنهج الكامل`,
    subject: subjects.map(s => s.nameAr).join(' • '),
    totalPages: 0,
    chapters: [...chapterWeights.values()].map((c, index) => ({
      id: `${input.curriculum.stageId}-${c.subject.id}-${c.idx}`,
      index: index + 1,
      title: c.en,
      titleAr: c.ar,
      pageFrom: 0,
      pageTo: 0,
      pageCount: c.n,
      weight: totalLessonsCount > 0 ? Number((c.n / totalLessonsCount).toFixed(3)) : 0
    })),
    examDate,
    revisionRounds: rounds,
    dailyMinutes,
    startDate,
    firstPassEndDate: addDays(startDate, studyOffsets[studyOffsets.length - 1] || 0),
    createdAt: new Date().toISOString(),
    sessions,
    rounds: roundList,
    unscheduledLessons,
    warningAr,
    warningEn
  };
};

/** ملخص يومي: كم ساعة وكم جزء لكل مادة */
export const summarizeDayPlan = (
  plan: GeneratedPlan | null | undefined,
  date: string
): { totalMinutes: number; perSubject: Record<string, number> } => {
  const sessions = (plan?.sessions || []).filter(s => s.date === date);
  const perSubject: Record<string, number> = {};
  let totalMinutes = 0;
  for (const session of sessions) {
    totalMinutes += session.durationMinutes;
    perSubject[session.titleAr] = (perSubject[session.titleAr] || 0) + session.durationMinutes;
  }
  return { totalMinutes, perSubject };
};

export { totalLessons };

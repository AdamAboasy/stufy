/**
 * خريطة إتقان المنهج: حالة كل درس في كل باب ومادة، من الخطة الحقيقية.
 * =====================================================================
 * المصادر: منهج المرحلة (`StageCurriculum`) وجلسات خطة الطالب ونتائج
 * اختباراته. مفيش تقدير من عندنا: الدرس اللي مالوش جلسة في الخطة
 * بيبان «مش في الخطة» زي ما هو، مش بيتلوّن كأنه جاي.
 *
 * حالة الدرس من جلسته الأساسية (دراسة، مش مراجعة متباعدة):
 * - `done`: جلسة أساسية مكتملة.
 * - `overdue`: جلسة أساسية لسه ما خلصتش وتاريخها قبل النهارده.
 * - `in-progress`: جلسة أساسية النهارده ولسه ما خلصتش.
 * - `upcoming`: جلسة أساسية جاية، أو تاريخها مش صالح فمش هنخترع لها يوم.
 * - `not-in-plan`: مفيش جلسة أساسية للدرس أصلًا.
 * لو الدرس له أكتر من جلسة أساسية (إعادة توليد مثلًا) الحالة بالأولوية
 * دي نفسها: مكتمل يكسب، وبعده الأقرب لاحتياج الطالب (متأخر، فالنهارده،
 * فالجاي). جلسة المراجعة المتباعدة ما بتكمّلش الدرس لوحدها، لأنها
 * مراجعة لدرس المفروض اتذاكر، مش مذاكرته الأولى.
 *
 * ربط الجلسة بالدرس بهوية درس المنهج (`StudySession.lessonId`:
 * مرحلة|مادة|باب|رقم، نفس صيغة `curriculumLessonId` في المخطط).
 * الخطط القديمة من غير هوية: جلسات الدراسة اللي مادتها وبابها معروفين
 * بتتوزع على دروس الباب بالترتيب الزمني، وبس لو الباب مالوش أي جلسة
 * بهوية، عشان خلط الطريقين ما يربطش درس بجلسة درس تاني.
 *
 * قاعدة ولي الأمر (قرار آدم ٢٠/١٢/٢٠٢٦، نفس `lessonWeakness`): لو
 * تقارير ولي الأمر مشمولة في باقة الطالب، الخريطة اللي بيشوفها الطالب
 * حالة إتمام محايدة بس. تفاصيل الاختبار (محاولات، نسبة، ضعف) ما
 * بتتحسبش أصلًا وبتتشال من شكل البيانات نفسه، فمفيش حقل يتسرب للواجهة
 * ولا ترتيب ولا لون يقولها. لو التقارير مش مشمولة، النتيجة بتاعة
 * الطالب نفسه وبتظهر له: محاولات وآخر نسبة وعلامة «محتاج شغل» تحت
 * حد الضعف نفسه. الربط بنتيجة الاختبار بهوية درس المنهج
 * (`QuizResult.curriculumLessonId`) بس، لأن ترقيم بنك الأسئلة مش هو
 * ترتيب دروس المنهج، والمطابقة بالعنوان العام كانت هتلوّن درس غلط.
 * النتائج اللي مالها هوية منهج بتتعدّ لوحدها في `unmappedQuizLessons`
 * بدل ما تتوزع تخمينًا. المدرس بره الشريحة دي خالص: دوره مراجعة
 * وإضافة أسئلة بس، وغير مرتبط بالطلبة.
 *
 * Pure module, unit-tested with node --test.
 */
import type { StageCurriculum } from '../data/curriculum.ts';
import type { QuizResult, StudySession } from '../types/index.ts';
import { aggregateLessonWeakness } from './lessonWeakness.ts';
import { cairoTodayIso, isIsoDate } from './examCountdown.ts';

/** سقوف حماية من بيانات بايظة ضخمة: المنهج الحقيقي أصغر من كده بكتير */
export const MASTERY_MAX_SUBJECTS = 500;
export const MASTERY_MAX_CHAPTERS_PER_SUBJECT = 500;
export const MASTERY_MAX_LESSONS_PER_CHAPTER = 500;

export type MasteryLessonStatus =
  | 'done'
  | 'in-progress'
  | 'upcoming'
  | 'overdue'
  | 'not-in-plan';

export interface MasteryStatusCounts {
  total: number;
  done: number;
  inProgress: number;
  upcoming: number;
  overdue: number;
  notInPlan: number;
  /** نسبة الدروس المكتملة من الكل، ٠ لحد ١٠٠ */
  completionPercent: number;
}

/** تفاصيل اختبار درس واحد، وبتوجد بس لما النتيجة من حق الطالب */
export interface MasteryLessonQuiz {
  attempts: number;
  /** نسبة آخر محاولة (٠ لحد ١٠٠) */
  latestPercent: number;
  /** آخر محاولة تحت حد الضعف */
  isWeak: boolean;
}

/** عدّادات اختبارات مجموعة دروس، وبتوجد بس لما النتيجة من حق الطالب */
export interface MasteryQuizCounts {
  /** دروس اتعمل لها اختبار واحد على الأقل */
  attemptedLessons: number;
  /** دروس آخر اختبار لها تحت حد الضعف */
  weakLessons: number;
  /** مجموع المحاولات الصالحة */
  attempts: number;
}

export interface MasteryLesson {
  /** هوية درس المنهج (مرحلة|مادة|باب|رقم) */
  lessonId: string;
  /** رقم الدرس جوّه الباب، بيبدأ من ١ */
  lessonNo: number;
  /** عنوان الدرس من فهرس الكتاب لو موجود، وإلا فاضي والواجهة بتسميه برقمه */
  title: string;
  status: MasteryLessonStatus;
  /** تاريخ الجلسة اللي حددت الحالة (YYYY-MM-DD)، وغايب لو مفيش تاريخ صالح */
  sessionDate?: string;
  /** جلسة الدرس اللي الضغط عليها بيفتح أسئلته، وغايبة لو مش في الخطة */
  sessionId?: string;
  /** غايب خالص لما تقارير ولي الأمر في الباقة، وغايب لو مفيش اختبار */
  quiz?: MasteryLessonQuiz;
}

export interface MasteryChapter {
  chapterId: string;
  titleAr: string;
  titleEn: string;
  /** عدد الدروس تقديري من بيانات المنهج */
  lessonsEstimated: boolean;
  counts: MasteryStatusCounts;
  lessons: MasteryLesson[];
  quiz?: MasteryQuizCounts;
}

export interface MasterySubject {
  subjectId: string;
  name: string;
  nameAr: string;
  /** المادة مختارة في خطة الطالب (أو من مواد المرحلة الأساسية) */
  chosen: boolean;
  counts: MasteryStatusCounts;
  chapters: MasteryChapter[];
  quiz?: MasteryQuizCounts;
}

export interface MasteryMap {
  stageId: string;
  /** النهارده بتوقيت القاهرة اللي اتحسبت عليه الحالات */
  today: string;
  /** تفاصيل الاختبار موجودة في البيانات ولا محجوبة لولي الأمر */
  showQuizDetail: boolean;
  subjects: MasterySubject[];
  /** مجمل المواد المختارة بس، فمادة اختيارية بره الخطة ما تنزّلش النسبة */
  totals: MasteryStatusCounts;
  quiz?: MasteryQuizCounts;
  /** دروس اختبار مالها هوية منهج فما اتربطتش بدرس، وغايب عند الحجب */
  unmappedQuizLessons?: number;
}

export interface MasteryMapInput {
  curriculum: StageCurriculum | null | undefined;
  sessions?: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  /** تقارير ولي الأمر مشمولة في الباقة: تفاصيل الاختبار بره البيانات */
  guardianReportingInPlan: boolean;
  /** مواد الطالب المختارة، والفاضي يعني مواد المرحلة الأساسية */
  chosenSubjectIds?: string[] | null;
  /** YYYY-MM-DD، والافتراضي النهارده بتوقيت القاهرة */
  today?: string;
}

const emptyCounts = (): MasteryStatusCounts => ({
  total: 0,
  done: 0,
  inProgress: 0,
  upcoming: 0,
  overdue: 0,
  notInPlan: 0,
  completionPercent: 0
});

const addStatus = (counts: MasteryStatusCounts, status: MasteryLessonStatus): void => {
  counts.total += 1;
  if (status === 'done') counts.done += 1;
  else if (status === 'in-progress') counts.inProgress += 1;
  else if (status === 'upcoming') counts.upcoming += 1;
  else if (status === 'overdue') counts.overdue += 1;
  else counts.notInPlan += 1;
};

const finishCounts = (counts: MasteryStatusCounts): MasteryStatusCounts => {
  counts.completionPercent =
    counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0;
  return counts;
};

const mergeCounts = (into: MasteryStatusCounts, from: MasteryStatusCounts): void => {
  into.total += from.total;
  into.done += from.done;
  into.inProgress += from.inProgress;
  into.upcoming += from.upcoming;
  into.overdue += from.overdue;
  into.notInPlan += from.notInPlan;
};

const emptyQuizCounts = (): MasteryQuizCounts => ({
  attemptedLessons: 0,
  weakLessons: 0,
  attempts: 0
});

const addQuiz = (counts: MasteryQuizCounts, quiz: MasteryLessonQuiz): void => {
  counts.attemptedLessons += 1;
  if (quiz.isWeak) counts.weakLessons += 1;
  counts.attempts += quiz.attempts;
};

const mergeQuiz = (into: MasteryQuizCounts, from: MasteryQuizCounts): void => {
  into.attemptedLessons += from.attemptedLessons;
  into.weakLessons += from.weakLessons;
  into.attempts += from.attempts;
};

const cleanText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/** عدد دروس صالح من بيانات ممكن تبقى بايظة، محصور في السقف المعلن */
const lessonCountOf = (value: unknown): number => {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, MASTERY_MAX_LESSONS_PER_CHAPTER);
};

interface SessionHit {
  session: StudySession;
  status: Exclude<MasteryLessonStatus, 'not-in-plan'>;
  /** أولوية الحالة عند تعدد الجلسات: الأصغر يكسب */
  rank: number;
}

const STATUS_RANK: Record<SessionHit['status'], number> = {
  done: 0,
  overdue: 1,
  'in-progress': 2,
  upcoming: 3
};

const hitOf = (session: StudySession, today: string): SessionHit => {
  let status: SessionHit['status'];
  if (session.isCompleted) status = 'done';
  else if (isIsoDate(session.date) && session.date < today) status = 'overdue';
  else if (session.date === today) status = 'in-progress';
  else status = 'upcoming';
  return { session, status, rank: STATUS_RANK[status] };
};

/** الجلسة الأساسية بس: مراجعة متباعدة أو تجريبي أو مراجعة باب مش مذاكرة أولى */
const isPrimaryStudy = (session: StudySession): boolean =>
  Boolean(session) &&
  typeof session === 'object' &&
  session.kind === 'study' &&
  !session.spacedReviewOf;

/**
 * بيبني خريطة المنهج كاملة. مدخلات بايظة (منهج غايب، جلسات مش قائمة،
 * مواد أو أبواب مش كائنات، أعداد دروس سالبة أو ضخمة) بتطلع خريطة
 * فاضية أو منقوصة بصراحة، مش استثناء يوقع الشاشة.
 */
export const buildMasteryMap = (input: MasteryMapInput): MasteryMap => {
  const today = isIsoDate(input?.today) ? (input.today as string) : cairoTodayIso();
  const showQuizDetail = input?.guardianReportingInPlan !== true;
  const curriculum =
    input?.curriculum && typeof input.curriculum === 'object' ? input.curriculum : null;
  const stageId = cleanText(curriculum?.stageId);
  const rawSubjects = Array.isArray(curriculum?.subjects)
    ? curriculum.subjects.slice(0, MASTERY_MAX_SUBJECTS)
    : [];

  const sessions = (Array.isArray(input?.sessions) ? input.sessions : []).filter(
    isPrimaryStudy
  );

  // جلسات بهوية درس منهج، مجمعة بالهوية. التكرار بيتحسم بالأولوية
  // وبعدين بالتاريخ الأقرب وبعدين بالـid، فالنتيجة ثابتة بين الرندرات.
  const hitByLessonId = new Map<string, SessionHit>();
  // جلسات قديمة من غير هوية، مستنية توزيع الباب بالترتيب
  const legacySessions: StudySession[] = [];
  for (const session of sessions) {
    const lessonId = cleanText(session.lessonId);
    if (!lessonId) {
      legacySessions.push(session);
      continue;
    }
    const hit = hitOf(session, today);
    const prev = hitByLessonId.get(lessonId);
    if (
      !prev ||
      hit.rank < prev.rank ||
      (hit.rank === prev.rank &&
        (cleanText(session.date) < cleanText(prev.session.date) ||
          (cleanText(session.date) === cleanText(prev.session.date) &&
            cleanText(session.id) < cleanText(prev.session.id))))
    ) {
      hitByLessonId.set(lessonId, hit);
    }
  }

  // نتائج الاختبار بتتجمع بس لما من حق الطالب. عند الحجب ما بنقراش
  // النتائج أصلًا، فتغيير أي درجة ما يغيّرش الخريطة في أي حقل.
  const quizByLessonId = new Map<string, MasteryLessonQuiz>();
  const quizLatestAt = new Map<string, string>();
  let unmappedQuizLessons = 0;
  if (showQuizDetail) {
    for (const lesson of aggregateLessonWeakness(input?.quizResults)) {
      if (!lesson.curriculumLessonId) {
        unmappedQuizLessons += 1;
        continue;
      }
      // هويتين بنك مختلفتين لنفس درس المنهج: المحاولات بتتجمع وآخر
      // نسبة هي الأحدث تاريخًا، فمفيش محاولة بتضيع من العدّ
      const prev = quizByLessonId.get(lesson.curriculumLessonId);
      if (!prev) {
        quizByLessonId.set(lesson.curriculumLessonId, {
          attempts: lesson.attempts,
          latestPercent: lesson.latestPercent,
          isWeak: lesson.isWeak
        });
        quizLatestAt.set(lesson.curriculumLessonId, lesson.lastAttemptAt);
      } else {
        prev.attempts += lesson.attempts;
        if (lesson.lastAttemptAt > (quizLatestAt.get(lesson.curriculumLessonId) || '')) {
          prev.latestPercent = lesson.latestPercent;
          prev.isWeak = lesson.isWeak;
          quizLatestAt.set(lesson.curriculumLessonId, lesson.lastAttemptAt);
        }
      }
    }
  }

  // تجميع القديم بعنوان الباب مرة واحدة: البحث في كل الجلسات لكل باب
  // كان هيبقى تربيعي على منهج وخطة كبار
  const legacyByChapterTitle = new Map<string, StudySession[]>();
  for (const session of legacySessions) {
    for (const key of [
      `ar:${cleanText(session.chapterTitleAr)}`,
      `en:${cleanText(session.chapterTitle)}`
    ]) {
      if (key.length <= 3) continue;
      const list = legacyByChapterTitle.get(key) || [];
      list.push(session);
      legacyByChapterTitle.set(key, list);
    }
  }

  const chosenIds = new Set(
    (Array.isArray(input?.chosenSubjectIds) ? input.chosenSubjectIds : [])
      .map(cleanText)
      .filter(Boolean)
  );
  const hasChoice = chosenIds.size > 0;

  const usedLegacy = new Set<StudySession>();
  const totals = emptyCounts();
  const totalQuiz = emptyQuizCounts();
  const subjects: MasterySubject[] = [];
  const seenSubjectIds = new Set<string>();

  for (const rawSubject of rawSubjects) {
    if (!rawSubject || typeof rawSubject !== 'object') continue;
    const subjectId = cleanText(rawSubject.id);
    if (!subjectId || seenSubjectIds.has(subjectId)) continue;
    seenSubjectIds.add(subjectId);
    const name = cleanText(rawSubject.name) || subjectId;
    const nameAr = cleanText(rawSubject.nameAr) || name;
    const chosen = hasChoice
      ? chosenIds.has(subjectId)
      : rawSubject.optionalByDefault !== true;

    const subjectCounts = emptyCounts();
    const subjectQuiz = emptyQuizCounts();
    const chapters: MasteryChapter[] = [];
    const seenChapterIds = new Set<string>();
    const rawChapters = Array.isArray(rawSubject.chapters)
      ? rawSubject.chapters.slice(0, MASTERY_MAX_CHAPTERS_PER_SUBJECT)
      : [];

    for (const rawChapter of rawChapters) {
      if (!rawChapter || typeof rawChapter !== 'object') continue;
      const chapterId = cleanText(rawChapter.id);
      if (!chapterId || seenChapterIds.has(chapterId)) continue;
      seenChapterIds.add(chapterId);
      const titleAr = cleanText(rawChapter.titleAr) || chapterId;
      const titleEn = cleanText(rawChapter.titleEn) || titleAr;
      const lessonTotal = lessonCountOf(rawChapter.lessons);
      const lessonList = Array.isArray(rawChapter.lessonList)
        ? rawChapter.lessonList
        : [];

      // دروس الباب بهوياتها، والجلسة اللي حددت حالة كل درس
      const lessonIds: string[] = [];
      const hits: (SessionHit | undefined)[] = [];
      let chapterHasIdentified = false;
      for (let n = 1; n <= lessonTotal; n += 1) {
        const lessonId = `${stageId}|${subjectId}|${chapterId}|${n}`;
        lessonIds.push(lessonId);
        const hit = hitByLessonId.get(lessonId);
        hits.push(hit);
        if (hit) chapterHasIdentified = true;
      }

      // خطة قديمة: الباب مالوش جلسات بهوية، فجلساته بتتوزع بالترتيب.
      // المادة بتتأكد بالـid لو موجود، وإلا ببداية العنوان زي الشاشة
      // الحالية، والباب بعنوانه العربي أو الإنجليزي بالحرف.
      if (!chapterHasIdentified && lessonTotal > 0 && legacySessions.length > 0) {
        const candidates = new Set<StudySession>([
          ...(legacyByChapterTitle.get(`ar:${titleAr}`) || []),
          ...(legacyByChapterTitle.get(`en:${titleEn}`) || [])
        ]);
        const chapterLegacy = [...candidates]
          .filter(session => {
            if (usedLegacy.has(session)) return false;
            const sessionSubjectId = cleanText(session.subjectId);
            return sessionSubjectId
              ? sessionSubjectId === subjectId
              : cleanText(session.titleAr).startsWith(nameAr) ||
                cleanText(session.title).startsWith(name);
          })
          .sort(
            (a, b) =>
              cleanText(a.date).localeCompare(cleanText(b.date)) ||
              cleanText(a.id).localeCompare(cleanText(b.id))
          );
        chapterLegacy.slice(0, lessonTotal).forEach((session, index) => {
          usedLegacy.add(session);
          hits[index] = hitOf(session, today);
        });
      }

      const chapterCounts = emptyCounts();
      const chapterQuiz = emptyQuizCounts();
      const lessons: MasteryLesson[] = lessonIds.map((lessonId, index) => {
        const hit = hits[index];
        const status: MasteryLessonStatus = hit ? hit.status : 'not-in-plan';
        addStatus(chapterCounts, status);
        const quiz = showQuizDetail ? quizByLessonId.get(lessonId) : undefined;
        if (quiz) addQuiz(chapterQuiz, quiz);
        const sessionId = hit ? cleanText(hit.session.id) : '';
        return {
          lessonId,
          lessonNo: index + 1,
          title: cleanText(lessonList[index]?.title),
          status,
          ...(hit && isIsoDate(hit.session.date)
            ? { sessionDate: hit.session.date }
            : {}),
          ...(sessionId ? { sessionId } : {}),
          ...(quiz ? { quiz } : {})
        };
      });

      finishCounts(chapterCounts);
      mergeCounts(subjectCounts, chapterCounts);
      mergeQuiz(subjectQuiz, chapterQuiz);
      chapters.push({
        chapterId,
        titleAr,
        titleEn,
        lessonsEstimated: rawChapter.lessonsEstimated === true,
        counts: chapterCounts,
        lessons,
        ...(showQuizDetail ? { quiz: chapterQuiz } : {})
      });
    }

    finishCounts(subjectCounts);
    if (chosen) {
      mergeCounts(totals, subjectCounts);
      mergeQuiz(totalQuiz, subjectQuiz);
    }
    subjects.push({
      subjectId,
      name,
      nameAr,
      chosen,
      counts: subjectCounts,
      chapters,
      ...(showQuizDetail ? { quiz: subjectQuiz } : {})
    });
  }

  finishCounts(totals);
  return {
    stageId,
    today,
    showQuizDetail,
    subjects,
    totals,
    ...(showQuizDetail ? { quiz: totalQuiz, unmappedQuizLessons } : {})
  };
};

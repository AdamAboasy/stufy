/**
 * أوراق الامتحانات في الخطة: الورقة تيجي بعد الدروس اللي بتختبرها، مراجعة.
 * =====================================================================
 *
 * المشكلة اللي الملف ده بيحلها: ٣٠ صف في تالتة ثانوي عام (و٥٧ بنك على
 * المنصة) مش دروس خالص — نماذج امتحانات وامتحانات إدارات وأجزاء من أوراق
 * قديمة. الطالب كان بيقابلها في الخطة كأنها دروس، فتاخد وقت درس حقيقي
 * وتتحسب في تقدمه من غير ما تكون جزء من المنهج.
 *
 * القاعدة اللي بيطبّقها (كلام صاحب المنصة): لكل ورقة، الدروس الحقيقية اللي
 * بتغطيها معروفة من محتواها (`src/data/papers/paper-lessons.json`، مولَّد
 * بـ`scripts/curriculum/paper_lessons.py`)، والورقة بتتعرض للطالب بعد ما
 * يخلص الدروس دي، وبتظهر في الأسبوع بعدهم كبند مراجعة — مش بند مذاكرة
 * بينافسهم. ولو لسه فيه درس منها ما اتاخدش، الورقة بتستنى.
 *
 * اللي الملف ده مش بيعمله: مش بيختار أسئلة الورقة ولا بيعرضها. الورقة نفسها
 * في بنكها، والقعدة دي بتقول إمتى تفتح وإزاي تتحط في الجدول.
 *
 * Pure module — unit-tested with node --test.
 */
import type { GeneratedPlan, StudySession } from '../types/index.ts';

/** اللي الورقة بتغطيه، وأصل التغطية، وكل سؤال مالقيش درس. */
export type PaperBasis = 'content' | 'unit' | 'chapter' | 'override' | 'none';

export interface PaperLessonEvidence {
  lessonId: string;
  title: string;
  chapterTitle: string;
  questions: number;
}

export interface PaperUnmappedQuestion {
  questionId: string | null;
  reason: string;
  bestLessonId?: string;
  score?: number;
  runnerUpScore?: number;
}

export interface PaperScope {
  phrase: string;
  lessons: string[];
  contentAgreement?: number;
  questionsInScope?: number;
  questionsMapped?: number;
}

export interface PaperCoverage {
  paperId: string;
  bankKey: string;
  rowSlug: string;
  title: string;
  stage: string;
  subject: string;
  /** كتاب الوزارة اللي التغطية متقاسة عليه */
  bookKey: string;
  questions: number;
  mappedQuestions: number;
  unmappedQuestions: number;
  /** هويات دروس المنهج اللي الورقة بتغطيها، بترتيب الكتاب */
  covers: string[];
  basis: PaperBasis;
  lessonEvidence: PaperLessonEvidence[];
  scope?: PaperScope | null;
  unmapped: PaperUnmappedQuestion[];
}

export interface PaperMap {
  version: number;
  generatedBy: string;
  stages: string[];
  papers: PaperCoverage[];
  skipped: { paperId: string; reason: string }[];
}

export type PaperState = 'available' | 'locked' | 'unmapped';

export interface PaperStatus {
  paper: PaperCoverage;
  state: PaperState;
  /** دروس الورقة اللي لسه ما خلصتش، بترتيب الكتاب */
  missing: string[];
  missingTitles: string[];
  reasonAr?: string;
  reasonEn?: string;
}

/** الحد الأدنى والأقصى لزمن الورقة في الجدول (دقيقتين للسؤال زي محاكاة الامتحان) */
export const PAPER_MINUTES_PER_QUESTION = 2;
export const PAPER_MIN_MINUTES = 15;
export const PAPER_MAX_MINUTES = 90;

export const paperMinutes = (questions: number): number =>
  Math.max(PAPER_MIN_MINUTES, Math.min(PAPER_MAX_MINUTES, Math.round(questions) * PAPER_MINUTES_PER_QUESTION));

/** الأوراق اللي المرحلة دي فيها خريطة. المرحلة اللي مش في الملف سلوكها زي الأول */
export const stageIsMapped = (map: PaperMap, stageId?: string | null): boolean =>
  !!stageId && map.stages.includes(stageId);

export interface PaperFilter {
  stageId?: string | null;
  subjectId?: string | null;
  /** مفاتيح بنوك الطالب: الورقة اللي بنكها مش من بنوكه مش بتتعرض له */
  bankKeys?: string[] | null;
}

/**
 * أوراق الطالب: مرحلة واحدة، ولو المادة اتحددت أوراقها هي، ولو قايمة البنوك
 * وصلت بنفلتر عليها بنفس منطق `banksForStudent` (الورقة من بنك مش من بنوك
 * الطالب مش بتظهر له).
 */
export const papersFor = (map: PaperMap, filter: PaperFilter): PaperCoverage[] => {
  const { stageId, subjectId, bankKeys } = filter;
  if (!stageIsMapped(map, stageId)) return [];
  const allowed = bankKeys && bankKeys.length > 0 ? new Set(bankKeys) : null;
  return map.papers.filter(paper => {
    if (paper.stage !== stageId) return false;
    if (subjectId && paper.subject !== subjectId) return false;
    if (allowed && !allowed.has(paper.bankKey)) return false;
    return true;
  });
};

const completedSet = (completed: Iterable<string> | undefined): Set<string> =>
  completed instanceof Set ? completed : new Set(completed ?? []);

/**
 * حالة الورقة عند طالب بعينه.
 *
 * - `unmapped`: مفيش تغطية موثوقة (الورقة بتضرب في كل الكتاب، أو أسئلتها
 *   مش لاقية دروس). مش بتتعرض في الخطة، وبتفضل زي ما هي لحد ما حد يقرر.
 * - `locked`: فيها درس لسه ما خلصش — والسبب بيسمّي الدروس دي بالاسم.
 * - `available`: كل دروسها خلصت، فبتتحط مراجعة بعدهم.
 */
export const paperStatus = (
  paper: PaperCoverage,
  completed: Iterable<string> | undefined,
  titles: Record<string, string> = {}
): PaperStatus => {
  const done = completedSet(completed);
  if (paper.covers.length === 0) {
    return {
      paper,
      state: 'unmapped',
      missing: [],
      missingTitles: [],
      reasonAr: 'الورقة دي ما اتحددتش دروسها من محتواها، فمش داخلة الخطة.',
      reasonEn: 'This paper has no lessons mapped from its content, so it stays out of the plan.'
    };
  }
  const missing = paper.covers.filter(lessonId => !done.has(lessonId));
  if (missing.length === 0) return { paper, state: 'available', missing: [], missingTitles: [] };
  const missingTitles = missing.map(lessonId => titles[lessonId] ?? lessonId);
  const first = missingTitles[0];
  return {
    paper,
    state: 'locked',
    missing,
    missingTitles,
    reasonAr:
      missing.length === 1
        ? `بتفتح بعد درس «${first}».`
        : `بتفتح بعد ${missing.length} دروس لسه، أولها «${first}».`,
    reasonEn:
      missing.length === 1
        ? `Opens after the lesson “${first}”.`
        : `Opens after ${missing.length} more lessons, starting with “${first}”.`
  };
};

export interface PaperPlacement {
  session: StudySession;
  paper: PaperCoverage;
}

const paperSession = (
  paper: PaperCoverage,
  date: string,
  dayIndex: number,
  subjectNameAr: string
): StudySession => ({
  id: `paper-${paper.paperId}`,
  dayIndex,
  date,
  subjectId: paper.subject,
  subjectNameAr,
  chapterTitle: paper.title,
  chapterTitleAr: paper.title,
  pageFrom: 0,
  pageTo: 0,
  durationMinutes: paperMinutes(paper.questions),
  // بند مراجعة، مش مذاكرة: الورقة بتختبر دروس خلصت خلاص
  kind: 'revision',
  roundNumber: 0,
  title: `Revision paper — ${paper.title}`,
  titleAr: `ورقة مراجعة — ${paper.title}`,
  isCompleted: false,
  paper: {
    bankKey: paper.bankKey,
    paperId: paper.paperId,
    rowSlug: paper.rowSlug,
    title: paper.title,
    covers: paper.covers,
    basis: paper.basis
  }
});

const dayLoad = (plan: GeneratedPlan): Map<string, number> => {
  const load = new Map<string, number>();
  for (const session of plan.sessions) load.set(session.date, (load.get(session.date) ?? 0) + session.durationMinutes);
  return load;
};

const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 24 * 3600 * 1000).toISOString().slice(0, 10);

/**
 * أول يوم ينفع تحط فيه الورقة: يوم بعد آخر درس مغطى (أو نفس اليوم لو الطالب
 * خلّص الدرس بدري وفيه سعة)، وبعدين أول يوم فيه سعة كفاية لزمنها. السقف
 * اليومي هو `dailyMinutes` بتاع الخطة نفسه، فالورقة ما بتزقّش جلسة دراسة.
 */
const placementDate = (
  plan: GeneratedPlan,
  lastLessonDate: string,
  minutes: number,
  load: Map<string, number>
): string => {
  const cap = Math.max(30, plan.dailyMinutes);
  let date = lastLessonDate;
  for (let step = 0; step < 120; step++) {
    const used = load.get(date) ?? 0;
    if (used + minutes <= cap) return date;
    date = addDays(date, 1);
  }
  return addDays(lastLessonDate, 1);
};

/**
 * خطة وفيها أوراقها كبنود مراجعة.
 *
 * - الورقة بتتحط بعد آخر درس فيها داخل الخطة، ومش قبل كده.
 * - الورقة اللي فيها درس لسه ما خلصش ما بتتحطش خالص (بتستنى)، واللي مالها
 *   تغطية ما بتتحطش أبدًا.
 * - لو نفس الورقة موجودة في الخطة (اتظبطت قبل كده) ما بتتكررش، ولو الطالب
 *   خلّصها بتفضل مكانها.
 * - اللي ملقيش مكان بيتقال في `notPlaced` بدل ما يختفي.
 */
export const attachPapersToPlan = (
  plan: GeneratedPlan,
  papers: PaperCoverage[],
  completed: Iterable<string> | undefined,
  options: { subjectNames?: Record<string, string> } = {}
): { plan: GeneratedPlan; placed: PaperPlacement[]; notPlaced: { paperId: string; reason: string }[] } => {
  const done = completedSet(completed);
  const titles: Record<string, string> = {};
  for (const paper of papers) for (const item of paper.lessonEvidence) titles[item.lessonId] = item.title;

  const lessonDates = new Map<string, { date: string; dayIndex: number; completed: boolean }>();
  for (const session of plan.sessions) {
    if (!session.lessonId) continue;
    const current = lessonDates.get(session.lessonId);
    if (!current || session.date > current.date) {
      lessonDates.set(session.lessonId, {
        date: session.date,
        dayIndex: session.dayIndex,
        completed: session.isCompleted
      });
    }
  }

  const existing = new Set(
    plan.sessions.filter(session => session.paper).map(session => session.paper!.paperId)
  );
  const load = dayLoad(plan);
  const placed: PaperPlacement[] = [];
  const notPlaced: { paperId: string; reason: string }[] = [];
  const sessions = plan.sessions.slice();

  for (const paper of papers) {
    if (existing.has(paper.paperId)) continue;
    const status = paperStatus(paper, done, titles);
    if (status.state === 'unmapped') {
      notPlaced.push({ paperId: paper.paperId, reason: 'no lesson coverage' });
      continue;
    }
    if (status.state === 'locked') {
      notPlaced.push({ paperId: paper.paperId, reason: `waiting on ${status.missing.length} lesson(s)` });
      continue;
    }
    let lastDate: string | null = null;
    let lastDay = 0;
    let openLesson = false;
    for (const lessonId of paper.covers) {
      const entry = lessonDates.get(lessonId);
      if (!entry) {
        // درس من دروس الورقة مش في الخطة (اتخطّاه الطالب أو خطة قديمة)
        openLesson = true;
        continue;
      }
      if (!entry.completed && !done.has(lessonId)) openLesson = true;
      if (!lastDate || entry.date > lastDate) {
        lastDate = entry.date;
        lastDay = entry.dayIndex;
      }
    }
    if (!lastDate) {
      notPlaced.push({ paperId: paper.paperId, reason: 'no session for its lessons in this plan' });
      continue;
    }
    if (openLesson) {
      notPlaced.push({ paperId: paper.paperId, reason: 'a lesson of the paper is not completed yet' });
      continue;
    }
    const minutes = paperMinutes(paper.questions);
    const date = placementDate(plan, lastDate, minutes, load);
    const dayIndex = lastDay + Math.max(0, Math.round(
      (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${lastDate}T00:00:00Z`)) / (24 * 3600 * 1000)
    ));
    const session = paperSession(paper, date, dayIndex, options.subjectNames?.[paper.subject] ?? '');
    sessions.push(session);
    load.set(date, (load.get(date) ?? 0) + minutes);
    placed.push({ session, paper });
  }

  if (placed.length === 0) return { plan, placed, notPlaced };
  return {
    plan: { ...plan, sessions: sessions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) },
    placed,
    notPlaced
  };
};

/** ملخص اللي المستخدم بيسأل عنه: كام ورقة متاحة وكام مستنية وكام مش متغطية */
export const paperSummary = (
  papers: PaperCoverage[],
  completed: Iterable<string> | undefined,
  titles: Record<string, string> = {}
) => {
  const out = { available: 0, locked: 0, unmapped: 0, papers: [] as PaperStatus[] };
  for (const paper of papers) {
    const status = paperStatus(paper, completed, titles);
    out[status.state] += 1;
    out.papers.push(status);
  }
  return out;
};

/**
 * خريطة الأوراق من الملف الساكن (`public/data/papers/paper-lessons.json`)،
 * بنفس طريقة المانيفست: الملف بيتطلب مرة واحدة، والفشل بيتشال عشان المحاولة
 * التانية تشتغل. المرحلة اللي مش في الخريطة بترجع فاضية وسلوكها زي الأول.
 */
let paperMapPromise: Promise<PaperMap> | null = null;

export const loadPaperMap = (): Promise<PaperMap> => {
  if (!paperMapPromise) {
    paperMapPromise = fetch('/data/papers/paper-lessons.json')
      .then(res => {
        if (!res.ok) throw new Error(`paper-lessons.json: HTTP ${res.status}`);
        return res.json() as Promise<PaperMap>;
      })
      .catch(error => {
        paperMapPromise = null;
        throw error;
      });
  }
  return paperMapPromise;
};

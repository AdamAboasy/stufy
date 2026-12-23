import type { GeneratedPlan, Student } from '../types';
import type { StageCurriculum } from '../data/curriculum.ts';
import { checkCurriculumFeasibility, recommendDailyHours } from './curriculumPlanner.ts';

export type NoteTone = 'ok' | 'warn' | 'bad';

export interface TodayNote {
  /** جملة واحدة بتقول للطالب حال خطته بالأرقام اللي المحرك حسبها */
  sentence: string;
  tone: NoteTone;
  /** دروس ملقيتش لها مكان قبل الامتحان (رقم صريح، مش تعبير مبهم) */
  unplaced: number;
  /** ساعات يومية مقترحة لو الوقت الحالي مش كافي */
  suggestedHours: number | null;
}

/**
 * المحرك بيحسب `checkCurriculumFeasibility` و `recommendDailyHours` من الأول،
 * والنتيجة كانت بتترمى. الدالة دي بتحوّلها لجملة واحدة تظهر للطالب.
 * خالصة (بدون React) عشان تتختبر لوحدها.
 */
export const buildTodayNote = (params: {
  curriculum: StageCurriculum;
  student: Student;
  plan: GeneratedPlan;
  isArabic: boolean;
}): TodayNote | null => {
  const { curriculum, student, plan, isArabic } = params;
  const profile = student.studyProfile;
  if (!profile) return null;

  const examDate = plan.examDate || profile.examDate;
  if (!examDate) return null;

  const subjectIds = profile.subjectIds?.length ? profile.subjectIds : [];
  const hours = profile.dailyHours || student.preferredDailyHours || 2;
  const daysOff = profile.daysOff ?? [];
  const revisionRounds = profile.revisionRounds ?? plan.revisionRounds ?? 1;
  const startDate = plan.startDate || undefined;
  const doneLessons =
    (student as Student & { doneLessons?: Record<string, number> }).doneLessons ?? {};

  const feas = checkCurriculumFeasibility(
    curriculum,
    subjectIds,
    examDate,
    hours,
    daysOff,
    startDate,
    doneLessons
  );
  const rec = recommendDailyHours(
    curriculum,
    subjectIds,
    examDate,
    hours,
    daysOff,
    startDate,
    doneLessons,
    revisionRounds
  );

  const unplaced = plan.unscheduledLessons ?? 0;
  const tone: NoteTone = feas.isImpossible || unplaced > 0 ? 'bad' : feas.isTight ? 'warn' : 'ok';
  const suggestedHours = tone === 'ok' ? null : rec.recommendedHours > hours ? rec.recommendedHours : null;

  if (tone === 'ok') {
    return {
      tone,
      unplaced,
      suggestedHours: null,
      sentence: isArabic
        ? `الوقت مريح: المنهج محتاج ~${feas.neededHours} ساعة والمتاح ${feas.availableHours}، وفاضل وقت للمراجعة.`
        : `Comfortable: ~${feas.neededHours}h of study needed out of ${feas.availableHours}h available, with room to revise.`
    };
  }

  if (tone === 'warn') {
    return {
      tone,
      unplaced,
      suggestedHours,
      sentence: isArabic
        ? `الجدول مضغوط: ~${feas.neededHours} ساعة من ${feas.availableHours} متاحة. خليك على ${hours} ساعة في اليوم ومتأجّلش جلسة.`
        : `Tight: ~${feas.neededHours}h of study out of ${feas.availableHours}h available. Keep to ${hours}h a day and do not push sessions back.`
    };
  }

  const hoursPart =
    suggestedHours !== null
      ? isArabic
        ? rec.realistic
          ? `يا تخد ${suggestedHours} ساعة في اليوم يا تشيل مادة.`
          : `${suggestedHours} ساعة في اليوم كتير، فالأحسن تشيل مادة من الخطة.`
        : rec.realistic
          ? `Either study ${suggestedHours}h a day or drop a subject.`
          : `${suggestedHours}h a day is not realistic, so dropping a subject is the better move.`
      : isArabic
        ? 'شيل مادة من الخطة أو زوّد أيام المذاكرة.'
        : 'Drop a subject or add study days.';

  // «سيء» بيغطي حالتين مختلفتين: وقت مش كافي فعلاً، أو دروس ملقيتش مكان قبل الامتحان.
  // الصياغة لازم تفرّق بينهم، وإلا بتطلع جملة متناقضة لما المتاح أكبر من المحتاج.
  const lead = feas.isImpossible
    ? isArabic
      ? `الوقت مش كافي: المنهج محتاج ~${feas.neededHours} ساعة والمتاح ${feas.availableHours}.`
      : `Not enough time: ~${feas.neededHours}h of study needed, ${feas.availableHours}h available.`
    : isArabic
      ? `${unplaced} درس ملقاش مكان قبل الامتحان (المنهج محتاج ~${feas.neededHours} ساعة، والمتاح ${feas.availableHours}).`
      : `${unplaced} lesson${unplaced === 1 ? '' : 's'} did not fit before the exam (~${feas.neededHours}h needed, ${feas.availableHours}h available).`;

  return {
    tone,
    unplaced,
    suggestedHours,
    sentence: `${lead} ${hoursPart}`
  };
};

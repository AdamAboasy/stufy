import { findAcademicStage } from '../../../src/data/academicStages';
import {
  BAC_SPECS, BAC_TRACKS, FIQH_MADHHABS, LANG_TRACKS, RELIGIOUS_EDUCATION,
  SECOND_LANGUAGES, STREAMS_BY_STAGE, STUDY_LANGUAGES, sanitizePath, type ChoiceOption, type PathDraft
} from '../../../src/data/academicPath';
import type { AcademicPath } from '../../../src/types';
import { availableSystemsFor } from '../../../src/lib/studentBanks';

const allowed = (choices: ChoiceOption[], value?: string) => choices.some(choice => choice.v === value);
export const hasSecondLanguage = (path: PathDraft) => path.system !== 'baccalaureate' || path.bacTrack === 'literature';

export function cleanNextPath(stageId: string, draft: PathDraft): PathDraft {
  const clean = sanitizePath(stageId, draft);
  if (!hasSecondLanguage(clean) || !allowed(SECOND_LANGUAGES, clean.secondLanguage)) delete clean.secondLanguage;
  if (!allowed(LANG_TRACKS, clean.languageTrack)) delete clean.languageTrack;
  if (clean.languageTrack !== 'languages' || !allowed(STUDY_LANGUAGES, clean.studyLanguage)) delete clean.studyLanguage;
  for (const key of Object.keys(clean) as Array<keyof PathDraft>) {
    if (clean[key] === undefined) delete clean[key];
  }
  return clean;
}

export function missingNextPathField(stageId: string, draft: PathDraft) {
  const path = cleanNextPath(stageId, draft);
  if (!path.languageTrack) return 'لغة الدراسة';
  if (path.languageTrack === 'languages' && !allowed(STUDY_LANGUAGES, path.studyLanguage)) return 'لغة الدراسة (إنجليزي/فرنساوي)';
  if (!path.system) return 'النظام';
  if (path.system === 'general' && STREAMS_BY_STAGE[stageId] && !path.generalStream) return 'الشعبة';
  if (path.system === 'azhar' && !allowed(FIQH_MADHHABS, path.fiqhMadhhab)) return 'مذهب الفقه';
  if (path.system === 'baccalaureate' && !allowed(BAC_TRACKS, path.bacTrack)) return 'مسار البكالوريا';
  if (path.system === 'baccalaureate' && path.bacTrack && !allowed(BAC_SPECS[path.bacTrack], path.bacSpecialization)) return 'مادة التخصص';
  if (hasSecondLanguage(path) && !path.secondLanguage) return 'اللغة التانية';
  return null;
}

export function studentPathPatch(stageId: string, draft: PathDraft) {
  const stage = findAcademicStage(stageId);
  if (!stage || missingNextPathField(stageId, draft)) return null;
  return {
    curriculumStageId: stage.id,
    academicYear: stage.labelEn,
    academicYearAr: stage.labelAr,
    academicPath: cleanNextPath(stageId, draft) as AcademicPath
  };
}

export function previewPath(params: Pick<URLSearchParams, 'get'>) {
  const stageId = findAcademicStage(params.get('stage') || undefined)?.id || 'sec-3';
  const system = availableSystemsFor(stageId).find(candidate => candidate === params.get('system')) || 'general';
  const religion = RELIGIOUS_EDUCATION.find(option => option.v === params.get('religion'))?.v;
  const draft: PathDraft = {
    languageTrack: params.get('lt') === 'languages' ? 'languages' : 'arabic',
    studyLanguage: (params.get('study') === 'french' ? 'french' : params.get('study') === 'english' ? 'english' : undefined) as PathDraft['studyLanguage'],
    system,
    generalStream: (params.get('stream') || 'science') as PathDraft['generalStream'],
    bacTrack: (params.get('track') || 'medicine-life') as PathDraft['bacTrack'],
    bacSpecialization: params.get('spec') || 'math',
    secondLanguage: params.get('lang') || 'english',
    religiousEducation: religion as PathDraft['religiousEducation']
  };
  return { stageId, draft: cleanNextPath(stageId, draft) };
}

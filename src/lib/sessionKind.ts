import type { StudySession } from '../types';

export interface KindStyle {
  bg: string;
  text: string;
  border: string;
  labelAr: string;
  labelEn: string;
}

/** شكل ونص نوع الجلسة (مذاكرة / مراجعة / امتحان تجريبي) في مكان واحد */
export const kindStyles = (kind: StudySession['kind']): KindStyle => {
  if (kind === 'revision') return { bg: 'bg-blue-50/60', text: 'text-blue-700', border: 'border-blue-300/30', labelAr: 'مراجعة', labelEn: 'Revision' };
  if (kind === 'mock') return { bg: 'bg-emerald-50/60', text: 'text-emerald-700', border: 'border-emerald-300/30', labelAr: 'امتحان تجريبي', labelEn: 'Mock exam' };
  return { bg: 'bg-brand-blue/15', text: 'text-brand-blue-dark', border: 'border-brand-blue/30', labelAr: 'مذاكرة', labelEn: 'Study' };
};

import React from 'react';
import type { GeneratedPlan, Student } from '../../types';
import type { StageCurriculum } from '../../data/curriculum.ts';
import { AlertTriangle, FileText, GraduationCap, Library, RefreshCw } from 'lucide-react';
import { MinistryLinks } from './MinistryLinks';

interface CurriculumScreenProps {
  curriculum: StageCurriculum | null;
  student: Student;
  plan: GeneratedPlan | null;
  isArabic: boolean;
  onRebuild: () => void;
}

/** منهج السنة: المواد وأبوابها وحالة كل باب، بعيد عن شاشة النهاردة */
export const CurriculumScreen: React.FC<CurriculumScreenProps> = ({ curriculum, student, plan, isArabic, onRebuild }) => {
  return (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Library aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
                {isArabic ? 'منهج سنتي' : 'My curriculum'}
              </h2>
              <button
                onClick={() => onRebuild()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold"
              >
                <RefreshCw aria-hidden="true" className="w-4 h-4" />
                {isArabic ? 'إعادة ضبط الجدول' : 'Rebuild schedule'}
              </button>
            </div>

            {!curriculum ? (
              <div className="panel rounded-3xl border border-slate-200 p-8 text-center space-y-3">
                <GraduationCap aria-hidden="true" className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-500">
                  {isArabic ? 'اختار سنتك الدراسية عشان نحمّل منهجك.' : 'Pick your academic year to load your curriculum.'}
                </p>
                <button
                  onClick={() => onRebuild()}
                  className="px-5 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold"
                >
                  {isArabic ? 'اختار سنتي' : 'Pick my year'}
                </button>
              </div>
            ) : (
              <>
                <div className="panel rounded-3xl border border-slate-200 p-4 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-slate-900">
                      {isArabic ? curriculum.labelAr : curriculum.labelEn}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30 font-bold">
                      {curriculum.subjects.length} {isArabic ? 'مواد' : 'subjects'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-50 text-slate-600 border border-slate-300 font-bold">
                      {curriculum.subjects.reduce((sum, sub) => sum + sub.chapters.length, 0)}{' '}
                      {isArabic ? 'باب' : 'topics'}
                    </span>
                    {student.academicPath?.languageTrack === 'languages' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-50 text-slate-600 border border-slate-300 font-bold">
                        {isArabic ? 'المواد العلمية بالإنجليزي' : 'Science subjects in English'}
                      </span>
                    )}
                  </div>
                  {(curriculum.sourceNoteAr || curriculum.sourceNoteEn) && (
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      {isArabic ? curriculum.sourceNoteAr : curriculum.sourceNoteEn}
                    </p>
                  )}
                  {student.studyProfile?.routineNotes && (
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {isArabic ? 'طريقة مذاكرتك: ' : 'Your routine: '}
                      {student.studyProfile.routineNotes}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {curriculum.subjects.map(subject => {
                    const chosen = !student.studyProfile?.subjectIds?.length
                      ? true
                      : student.studyProfile.subjectIds.includes(subject.id);
                    const subjectSessions = plan?.sessions.filter(
                      sess => sess.titleAr.startsWith(subject.nameAr) || sess.title.startsWith(subject.name)
                    ) || [];
                    const done = subjectSessions.filter(x => x.isCompleted).length;
                    return (
                      <div
                        key={subject.id}
                        className={`panel rounded-2xl border p-4 space-y-2.5 ${
                          chosen ? 'border-slate-200' : 'border-slate-200/50 opacity-60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xs font-bold text-slate-900">
                            {isArabic ? subject.nameAr : subject.name}
                          </h3>
                          <span className="text-[10px] text-slate-500 font-mono shrink-0">
                            {subject.chapters.length} {isArabic ? 'باب' : 'topics'}
                          </span>
                        </div>

                        {subject.bookSource ? (
                          <a
                            href={subject.bookSource}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-300/40 bg-emerald-50/50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800"
                          >
                            <FileText aria-hidden="true" className="w-3 h-3" />
                            {isArabic ? 'الأبواب من فهرس كتاب الوزارة' : 'Topics from the ministry book index'}
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/50 bg-amber-50/50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                            <AlertTriangle aria-hidden="true" className="w-3 h-3" />
                            {isArabic ? 'تقديري: مفيش فهرس كتاب من الوزارة للمادة دي' : 'Estimated: no ministry book index for this subject'}
                          </span>
                        )}
                        <div className="flex flex-wrap gap-1">
                          {subject.chapters.map(chapter => {
                            const chapterSessions = subjectSessions.filter(
                              sess => sess.chapterTitleAr === chapter.titleAr
                            );
                            const chapterDone =
                              chapterSessions.length > 0 && chapterSessions.every(x => x.isCompleted);
                            return (
                              <span
                                key={chapter.id}
                                className={`px-2 py-0.5 rounded-md text-[10px] border ${
                                  chapterDone
                                    ? 'bg-emerald-50/60 text-emerald-700 border-emerald-300/30'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                              >
                                {isArabic ? chapter.titleAr : chapter.titleEn}
                                {chapter.lessonsEstimated && (
                                  <span className="ms-1 font-bold text-amber-800">
                                    · {isArabic ? 'تقديري' : 'estimated'}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                        {subjectSessions.length > 0 && (
                          <div className="text-[10px] text-slate-500 font-mono">
                            {done}/{subjectSessions.length} {isArabic ? 'جلسة مكتملة' : 'sessions done'}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <MinistryLinks isArabic={isArabic} />
          </div>
  );
};

import React from 'react';
import { BookOpen } from 'lucide-react';
import {
  BAC_SPECS,
  BAC_TRACKS,
  FIQH_MADHHABS,
  LANG_TRACKS,
  RELIGIOUS_EDUCATION,
  SECOND_LANGUAGES,
  STREAMS_BY_STAGE,
  STUDY_LANGUAGES,
  asksReligiousEducation,
  asksSecondLanguage,
  isSecondaryTrackStage,
  patchPath,
  requiredQuestions,
  systemOptions,
  type ChoiceOption,
  type PathDraft
} from '../../data/academicPath';

const ChoiceGrid: React.FC<{
  options: ChoiceOption[];
  value?: string;
  onChange: (v: string) => void;
  isArabic: boolean;
  cols?: string;
}> = ({ options, value, onChange, isArabic, cols = 'grid-cols-2' }) => (
  <div className={`grid gap-2 ${cols}`}>
    {options.map(o => (
      <button
        key={o.v}
        type="button"
        aria-pressed={value === o.v}
        onClick={() => onChange(o.v)}
        className={`min-h-[44px] px-2 py-3 rounded-xl text-xs sm:text-sm font-bold border transition-colors break-words ${
          value === o.v
            ? 'bg-brand-blue/20 text-brand-blue-dark border-brand-blue/50'
            : 'bg-surface text-slate-500 border-slate-200 hover:border-slate-300'
        }`}
      >
        {isArabic ? o.ar : o.en}
      </button>
    ))}
  </div>
);

const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <legend className="block text-xs font-semibold text-slate-600 mb-1.5">{children}</legend>
);

interface PathQuestionsProps {
  stageId: string;
  value: PathDraft;
  onChange: (next: PathDraft) => void;
  isArabic: boolean;
  /** إخفاء العنوان (لما الصفحة بتعرض عنوانها) */
  hideHeader?: boolean;
}

/** أسئلة المسار الدراسي — نفس الكومبوننت في التسجيل والإعدادات */
export const PathQuestions: React.FC<PathQuestionsProps> = ({
  stageId,
  value,
  onChange,
  isArabic,
  hideHeader
}) => {
  const shown = requiredQuestions(stageId, value);
  const patch = (p: PathDraft) => onChange(patchPath(stageId, value, p));
  const secondary = isSecondaryTrackStage(stageId);

  return (
    <div className="space-y-4">
      {!hideHeader && (
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-brand-blue/15 text-brand-blue-dark border border-brand-blue/25">
            <BookOpen aria-hidden="true" className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">{isArabic ? 'المسار الدراسي' : 'Academic path'}</h3>
            <p className="text-[10px] text-slate-500">
              {isArabic
                ? 'أسئلة بتظبط المنهج والمواد على مسارك'
                : 'Questions that tailor your curriculum to your track'}
            </p>
          </div>
        </div>
      )}

      <fieldset>
        <Label>{isArabic ? 'هل أنت لغات ولا عربي؟' : 'Languages or Arabic?'}</Label>
        <ChoiceGrid
          options={LANG_TRACKS}
          value={value.languageTrack}
          onChange={v => patch({ languageTrack: v as PathDraft['languageTrack'] })}
          isArabic={isArabic}
        />
      </fieldset>

      {shown.includes('studyLanguage') && (
        <fieldset>
          <Label>{isArabic ? 'لغة الدراسة' : 'Study language'}</Label>
          <ChoiceGrid
            options={STUDY_LANGUAGES}
            value={value.studyLanguage}
            onChange={v => patch({ studyLanguage: v as PathDraft['studyLanguage'] })}
            isArabic={isArabic}
          />
          <p className="mt-1.5 text-[10px] text-slate-500">
            {isArabic
              ? 'اللغة اللي بتذاكر بيها كتبك، عشان يظهرلك سؤال الدرس بنسختها بس.'
              : 'The language your books are in, so each lesson shows in that copy only.'}
          </p>
        </fieldset>
      )}

      <fieldset>
        <Label>{isArabic ? 'النظام الدراسي' : 'Education system'}</Label>
        <ChoiceGrid
          options={systemOptions(stageId)}
          value={value.system}
          onChange={v => patch({ system: v as PathDraft['system'] })}
          isArabic={isArabic}
          cols={secondary ? 'grid-cols-3' : 'grid-cols-2'}
        />
      </fieldset>

      {shown.includes('fiqhMadhhab') && (
        <fieldset>
          <Label>{isArabic ? 'مذهب الفقه' : 'Fiqh school'}</Label>
          <ChoiceGrid
            options={FIQH_MADHHABS}
            value={value.fiqhMadhhab}
            onChange={v => patch({ fiqhMadhhab: v as PathDraft['fiqhMadhhab'] })}
            isArabic={isArabic}
            cols="grid-cols-3"
          />
        </fieldset>
      )}

      {shown.includes('generalStream') && (
        <fieldset>
          <Label>{isArabic ? 'الشعبة (عام)' : 'Stream (General)'}</Label>
          <ChoiceGrid
            options={STREAMS_BY_STAGE[stageId] || []}
            value={value.generalStream}
            onChange={v => patch({ generalStream: v as PathDraft['generalStream'] })}
            isArabic={isArabic}
            cols={stageId === 'sec-3' ? 'grid-cols-3' : 'grid-cols-2'}
          />
        </fieldset>
      )}

      {shown.includes('bacTrack') && (
        <fieldset>
          <Label>{isArabic ? 'مسار البكالوريا' : 'Baccalaureate track'}</Label>
          <ChoiceGrid
            options={BAC_TRACKS}
            value={value.bacTrack}
            onChange={v => patch({ bacTrack: v as PathDraft['bacTrack'] })}
            isArabic={isArabic}
          />
        </fieldset>
      )}

      {shown.includes('bacSpecialization') && value.bacTrack && (
        <fieldset>
          <Label>{isArabic ? 'مادة التخصص' : 'Specialization subject'}</Label>
          <ChoiceGrid
            options={BAC_SPECS[value.bacTrack] || []}
            value={value.bacSpecialization}
            onChange={v => patch({ bacSpecialization: v })}
            isArabic={isArabic}
          />
        </fieldset>
      )}

      {asksSecondLanguage(stageId) && (
        <fieldset>
          <Label>{isArabic ? 'لغتك التانية' : 'Your second language'}</Label>
          <ChoiceGrid
            options={SECOND_LANGUAGES}
            value={value.secondLanguage}
            onChange={v => patch({ secondLanguage: v })}
            isArabic={isArabic}
            cols="grid-cols-2 sm:grid-cols-3"
          />
          {value.bacSpecialization === 'second-language' && (
            <p className="mt-1.5 text-[10px] text-slate-500">
              {isArabic
                ? 'تخصصك لغة تانية، فاللغة اللي هتختارها هنا هي مادة تخصصك.'
                : 'Your specialization is the second language, this choice is that subject.'}
            </p>
          )}
        </fieldset>
      )}

      {asksReligiousEducation(stageId) && (
        <fieldset>
          <Label>{isArabic ? 'التربية الدينية' : 'Religious education'}</Label>
          <ChoiceGrid
            options={RELIGIOUS_EDUCATION}
            value={value.religiousEducation}
            onChange={v => patch({ religiousEducation: v as PathDraft['religiousEducation'] })}
            isArabic={isArabic}
          />
          <p className="mt-1.5 text-[10px] text-slate-500">
            {isArabic
              ? 'اختار المادة اللي بتدرسها عشان يظهرلك بنك أسئلتها بس.'
              : 'Pick the subject you study, so only its question bank shows up.'}
          </p>
        </fieldset>
      )}
    </div>
  );
};

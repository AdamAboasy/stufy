'use client';

import { Suspense, useId, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ACADEMIC_STAGES, findAcademicStage } from '../../../src/data/academicStages';
import {
  BAC_SPECS, BAC_TRACKS, FIQH_MADHHABS, LANG_TRACKS, RELIGIOUS_EDUCATION,
  SECOND_LANGUAGES, STREAMS_BY_STAGE, STUDY_LANGUAGES, patchPath, type ChoiceOption, type PathDraft
} from '../../../src/data/academicPath';
import { getCurrentAuthUser } from '../../../src/lib/authService';
import { effectivePlan } from '../../../src/lib/plans';
import { COLLECTIONS, db } from '../../../src/lib/firebase';
import type { Student } from '../../../src/types';
import { StudentQuestionsList } from '../_lib/student-questions-list';
import { availableSystemsFor } from '../../../src/lib/studentBanks';
import { cleanNextPath, hasSecondLanguage, missingNextPathField, previewPath, studentPathPatch } from '../_lib/student-path';
import { useCurrentStudent } from '../_lib/use-student';
import { useSession } from '../session';

const SELECT = 'mt-1 min-h-[44px] w-full rounded-xl border border-line bg-white px-2 py-2 text-xs font-bold text-slate-800';
const SYSTEM_AR = { general: 'عام', azhar: 'أزهر', baccalaureate: 'بكالوريا' } as const;

type Choice = { v: string; ar: string };
function SelectField({ label, options, value, onChange, empty }: {
  label: string; options: (Choice | ChoiceOption)[]; value?: string; onChange: (value: string) => void; empty?: string;
}) {
  const id = useId();
  return <div className="block text-[11px] font-bold text-slate-600">
    <label htmlFor={id}>{label}</label>
    <select id={id} className={SELECT} value={value || ''} onChange={event => onChange(event.target.value)}>
      <option value="">{empty || 'اختار'}</option>
      {options.map(o => <option key={o.v} value={o.v}>{o.ar}</option>)}
    </select>
  </div>;
}

function Editor({ initialStage, initialPath, student, uid, canSave }: {
  initialStage: string; initialPath: PathDraft; student: Student | null; uid?: string; canSave: boolean;
}) {
  const [stageId, setStageId] = useState(initialStage);
  const [path, setPath] = useState(initialPath);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const system = path.system || 'general';
  const showLanguage = hasSecondLanguage(path);
  const systems = availableSystemsFor(stageId);
  const keepSavedBac = stageId === initialStage && initialPath.system === 'baccalaureate';
  if (keepSavedBac && !systems.includes('baccalaureate')) systems.push('baccalaureate');

  function update(patch: PathDraft) {
    setFeedback(null);
    setPath(old => cleanNextPath(stageId, patchPath(stageId, old, patch)));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !canSave || !student || !uid || getCurrentAuthUser()?.uid !== uid) return;
    const update = studentPathPatch(stageId, path);
    if (!update) {
      const missing = missingNextPathField(stageId, path);
      setFeedback({ ok: false, text: missing ? `كمّل الاختيار ده قبل الحفظ: ${missing}.` : 'اختار المرحلة الدراسية قبل الحفظ.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await updateDoc(doc(db, COLLECTIONS.students, student.id), { ...update, updatedAt: serverTimestamp() });
      setFeedback({ ok: true, text: 'المسار اتحفظ على حسابك.' });
    } catch {
      setFeedback({ ok: false, text: 'ما قدرناش نحفظ المسار. جرّب تاني.' });
    } finally {
      setSaving(false);
    }
  }

  return <div className="space-y-4">
    <form onSubmit={save} className="rounded-2xl border border-line bg-surface-raised p-3 space-y-3">
      <h1 className="text-sm font-black text-slate-900">مسارك الدراسي</h1>
      <fieldset disabled={saving} className="grid gap-2 sm:grid-cols-3">
        <SelectField label="المرحلة" value={stageId} options={ACADEMIC_STAGES.map(stage => ({ v: stage.id, ar: stage.labelAr }))} onChange={value => {
          if (!value || value === stageId) return;
          setStageId(value);
          setFeedback(null);
          setPath(old => cleanNextPath(value, { ...old, system: availableSystemsFor(value).includes(system) ? system : 'general' }));
        }} />
        <SelectField label="لغة الدراسة" value={path.languageTrack} options={LANG_TRACKS} onChange={value => update({ languageTrack: (value || undefined) as PathDraft['languageTrack'] })} />
        <SelectField label="النظام" value={path.system} options={systems.map(value => ({ v: value, ar: SYSTEM_AR[value] }))} onChange={value => update({ system: (value || undefined) as PathDraft['system'] })} />
        {system === 'general' && STREAMS_BY_STAGE[stageId] && <SelectField label="الشعبة" value={path.generalStream} options={STREAMS_BY_STAGE[stageId]} onChange={value => update({ generalStream: (value || undefined) as PathDraft['generalStream'] })} />}
        {system === 'azhar' && <SelectField label="مذهب الفقه" value={path.fiqhMadhhab} options={FIQH_MADHHABS} onChange={value => update({ fiqhMadhhab: (value || undefined) as PathDraft['fiqhMadhhab'] })} />}
        {system === 'baccalaureate' && <SelectField label="مسار البكالوريا" value={path.bacTrack} options={BAC_TRACKS} onChange={value => update({ bacTrack: (value || undefined) as PathDraft['bacTrack'] })} />}
        {system === 'baccalaureate' && path.bacTrack && <SelectField label="مادة التخصص" value={path.bacSpecialization} options={BAC_SPECS[path.bacTrack]} onChange={value => update({ bacSpecialization: value || undefined })} />}
        {path.languageTrack === 'languages' && <SelectField label="لغة الدراسة" empty="مش محددة" value={path.studyLanguage} options={STUDY_LANGUAGES} onChange={value => update({ studyLanguage: (value || undefined) as PathDraft['studyLanguage'] })} />}
        {showLanguage && <SelectField label="اللغة التانية" value={path.secondLanguage} options={SECOND_LANGUAGES} onChange={value => update({ secondLanguage: value || undefined })} />}
        <SelectField label="التربية الدينية" empty="مش محدد" value={path.religiousEducation} options={RELIGIOUS_EDUCATION} onChange={value => update({ religiousEducation: (value || undefined) as PathDraft['religiousEducation'] })} />
      </fieldset>
      {canSave ? <button type="submit" disabled={saving} className="min-h-[44px] rounded-xl bg-brand-blue px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
        {saving ? 'بنحفظ…' : 'احفظ مسارك'}
      </button> : <p className="text-[11px] text-slate-600">تقدر تستعرض الأسئلة هنا. الحفظ متاح من حساب الطالب.</p>}
      {feedback && <p role={feedback.ok ? 'status' : 'alert'} className={feedback.ok ? 'text-xs text-emerald-700' : 'text-xs text-rose-700'}>{feedback.text}</p>}
      {system === 'baccalaureate' && stageId !== 'sec-2' && <p className="text-[11px] text-slate-600">مفيش بنوك للبكالوريا في المرحلة دي حاليًا.</p>}
    </form>
    <StudentQuestionsList stageId={stageId} system={system} languageTrack={path.languageTrack ?? null} studyLanguage={path.studyLanguage ?? null} secondLanguage={showLanguage ? path.secondLanguage : null}
      bacTrack={system === 'baccalaureate' ? path.bacTrack : null} religiousEducation={path.religiousEducation}
      subjectIds={student?.studyProfile?.subjectIds ?? []} plan={student ? effectivePlan(student) : 'Free'} />
  </div>;
}

function Setup() {
  const { status, session } = useSession();
  const { student, loaded, error } = useCurrentStudent();
  const params = useSearchParams();
  if (status === 'loading' || (session && !loaded && !error)) {
    return <p role="status" className="px-1 text-xs text-slate-500">بنجهّز المسار…</p>;
  }
  if (session && error) return <p role="alert" className="px-1 text-xs text-rose-700">ملفك ما اتحمّلش. حدّث الصفحة وحاول تاني.</p>;
  const preview = previewPath(params);
  const stage = student ? findAcademicStage(student.curriculumStageId) || findAcademicStage(student.academicYearAr) || findAcademicStage(student.academicYear) : undefined;
  const stageId = stage?.id || preview.stageId;
  const path = student ? cleanNextPath(stageId, student.academicPath || {}) : preview.draft;
  const canSave = !!session && !!student && (student.ownerUid === session.uid || student.id === session.uid);
  return <Editor key={session?.uid || params.toString()} initialStage={stageId} initialPath={path} canSave={canSave} student={student} uid={session?.uid} />;
}

export default function PathSetupPage() {
  return <Suspense fallback={<p className="px-1 text-xs text-slate-500">بنجهّز المسار…</p>}><Setup /></Suspense>;
}

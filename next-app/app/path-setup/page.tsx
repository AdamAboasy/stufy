'use client';

/**
 * اختيار المسار: المرحلة · النظام · اللغة التانية.
 * نفس الحقول اللي الطالب بيختارها في معالج الإعداد (`academicPath`)، والقايمة
 * تحت بتتفلتر فورًا بنفس القواعد (`_lib/path-filter.ts`).
 * الاختيار هنا بيتكتب في العنوان ومش بيتحفظ على الحساب — الحفظ في معالج
 * الإعداد الحقيقي اللي لسه مش منقول.
 */
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { getStudentById, upsertStudent } from '../../../src/lib/studentsService';
import { useSession } from '../session';
import { useToast } from '../_lib/toast';
import type { Student } from '../../../src/types';
import { StudentQuestionsList } from '../_lib/student-questions-list';
import { availableSystemsFor, type EducationSystemKey } from '../_lib/path-filter';

const STAGES: { id: string; label: string }[] = [
  { id: 'prep-1', label: 'أولى إعدادي' },
  { id: 'prep-2', label: 'تانية إعدادي' },
  { id: 'prep-3', label: 'تالتة إعدادي' },
  { id: 'sec-1', label: 'أولى ثانوي' },
  { id: 'sec-2', label: 'تانية ثانوي' },
  { id: 'sec-3', label: 'تالتة ثانوي' }
];

const SYSTEM_AR: Record<EducationSystemKey, string> = {
  general: 'عام',
  azhar: 'أزهر',
  baccalaureate: 'بكالوريا'
};

const LANGS: { id: string; label: string }[] = [
  { id: 'english', label: 'إنجليزي' },
  { id: 'french', label: 'فرنسي' },
  { id: 'german', label: 'ألماني' },
  { id: 'italian', label: 'إيطالي' },
  { id: 'spanish', label: 'إسباني' },
  { id: 'chinese', label: 'صيني' }
];

const STREAMS: { id: string; label: string }[] = [
  { id: 'literary', label: 'أدبي' },
  { id: 'science', label: 'علمي علوم' },
  { id: 'science-math', label: 'علمي رياضة' }
];

function Setup() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { session } = useSession();
  const studentId = session?.studentId || session?.uid || null;

  const studentQuery = useQuery<Student | null>({
    queryKey: ['student', studentId],
    queryFn: () => getStudentById(studentId as string),
    enabled: !!studentId,
    staleTime: 30_000
  });
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const stageId = params.get('stage') || 'sec-3';
  const systems = availableSystemsFor(stageId);
  const askedSystem = params.get('system') as EducationSystemKey | null;
  const system: EducationSystemKey = askedSystem && systems.includes(askedSystem) ? askedSystem : 'general';
  const secondLanguage = params.get('lang') || 'english';

  const update = (next: Record<string, string>) => {
    const search = new URLSearchParams(params.toString());
    Object.entries(next).forEach(([key, value]) => search.set(key, value));
    router.replace('/path-setup?' + search.toString());
  };

  /** الحفظ الفعلي: academicPath على مستند الطالب في قاعدة البيانات. */
  const save = async (patch: Record<string, string | undefined>) => {
    const student = studentQuery.data;
    if (!student) return;
    setSaving('saving');
    const current = student.academicPath || ({} as NonNullable<Student['academicPath']>);
    const result = await upsertStudent({
      ...student,
      academicPath: {
        ...current,
        languageTrack: current.languageTrack || 'arabic',
        system: (patch.system as 'general' | 'azhar' | 'baccalaureate') || current.system || 'general',
        secondLanguage: patch.lang || current.secondLanguage,
        generalStream: (patch.stream as NonNullable<Student['academicPath']>['generalStream']) || current.generalStream
      }
    });
    if (result.ok) {
      setSaving('saved');
      toast('المسار اتحفظ على حسابك.');
      void studentQuery.refetch();
    } else {
      setSaving('error');
      toast('ماقدرتش أحفظ المسار: ' + result.error);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface-raised p-3">
        <h1 className="text-sm font-black text-slate-900 mb-2">مسارك الدراسي</h1>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-[11px] font-bold text-slate-600">
            المرحلة
            <select
              value={stageId}
              onChange={event => update({ stage: event.target.value, system: 'general' })}
              className="mt-1 w-full rounded-xl border border-line bg-white px-2 py-2 text-xs font-bold text-slate-800"
            >
              {STAGES.map(stage => (
                <option key={stage.id} value={stage.id}>{stage.label}</option>
              ))}
            </select>
          </label>

          <label className="text-[11px] font-bold text-slate-600">
            النظام
            <select
              value={system}
              onChange={event => {
                update({ system: event.target.value });
                void save({ system: event.target.value });
              }}
              className="mt-1 w-full rounded-xl border border-line bg-white px-2 py-2 text-xs font-bold text-slate-800"
            >
              {systems.map(key => (
                <option key={key} value={key}>{SYSTEM_AR[key]}</option>
              ))}
            </select>
          </label>

          {system === 'general' && (stageId === 'sec-2' || stageId === 'sec-3') && (
            <label className="text-[11px] font-bold text-slate-600">
              الشعبة
              <select
                value={params.get('stream') || studentQuery.data?.academicPath?.generalStream || 'science'}
                onChange={event => {
                  update({ stream: event.target.value });
                  void save({ stream: event.target.value });
                }}
                className="mt-1 w-full rounded-xl border border-line bg-white px-2 py-2 text-xs font-bold text-slate-800"
              >
                {STREAMS.map(stream => (
                  <option key={stream.id} value={stream.id}>{stream.label}</option>
                ))}
              </select>
            </label>
          )}

          <label className="text-[11px] font-bold text-slate-600">
            اللغة التانية
            <select
              value={secondLanguage}
              onChange={event => {
                update({ lang: event.target.value });
                void save({ lang: event.target.value });
              }}
              className="mt-1 w-full rounded-xl border border-line bg-white px-2 py-2 text-xs font-bold text-slate-800"
            >
              {LANGS.map(lang => (
                <option key={lang.id} value={lang.id}>{lang.label}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          «بكالوريا» بتظهر في تانية ثانوي بس، لأنها مالهاش بنوك في المراحل التانية.
          {!studentId && ' الاختيار هنا مش بيتحفظ — مفيش جلسة طالب.'}
          {saving === 'saving' && ' بنحفظ…'}
          {saving === 'saved' && ' اتحفظ على حسابك.'}
          {saving === 'error' && ' الحفظ فشل.'}
        </p>
      </div>

      <StudentQuestionsList stageId={stageId} system={system} secondLanguage={secondLanguage} />
    </div>
  );
}

export default function PathSetupPage() {
  return (
    <Suspense fallback={<p className="text-xs text-slate-500 px-1">بنجهّز المسار…</p>}>
      <Setup />
    </Suspense>
  );
}

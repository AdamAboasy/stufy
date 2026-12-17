'use client';

/** أكواد التفعيل (أدمن): توليد وإلغاء، وكل عملية بتتسجل في سجل التدقيق. */
import { ActivationCodeGenerator } from '../../../../src/components/admin/ActivationCodeGenerator';
import { useActivationCodes, useStudents } from '../../_lib/live';
import { useSession } from '../../session';
import { useToast } from '../../_lib/toast';
import { generateCode, revokeCode, type Actor } from '../../_lib/actions';
import type { GeneratedActivationCode } from '../../../../src/types';

export default function CodeGeneratorPage() {
  const toast = useToast();
  const { session, role } = useSession();
  const { codes, loaded, error } = useActivationCodes();
  const { students } = useStudents();

  const actor: Actor = {
    uid: session?.uid || 'UNKNOWN-ADMIN',
    name: session?.displayName || session?.email || 'Admin'
  };

  return (
    <div className="space-y-3">
      {!loaded && (
        <p className="text-xs text-slate-500 px-1">
          {error ? `تعذّر تحميل الأكواد: ${error}` : 'بنجيب أكواد التفعيل…'}
        </p>
      )}
      <ActivationCodeGenerator
        isArabic
        adminName={actor.name}
        codes={codes}
        students={students}
        onSaveGeneratedCode={role === 'superadmin' ? async (code: GeneratedActivationCode) => {
          const result = await generateCode(code, actor);
          if (!result.ok) toast('ما قدرناش نحفظ الكود. جرّب تاني.');
          return result.ok;
        } : undefined}
        onRevokeCode={async (codeId: string) => {
          const target = codes.find(entry => entry.id === codeId);
          const result = await revokeCode(target?.code || codeId, actor, target?.assignedStudentName);
          toast(result.ok ? 'الكود اتلغى.' : `ماقدرتش ألغي الكود: ${result.error}`);
        }}
      />
    </div>
  );
}

'use client';

/** سجل التدقيق (أدمن): آخر ٣٠٠ حدث من قاعدة البيانات. */
import { AuditLogViewer } from '../../../../src/components/admin/AuditLogViewer';
import { useAuditLogs } from '../../_lib/live';

export default function AuditLogsPage() {
  const { logs, loaded, error } = useAuditLogs();

  return (
    <div className="space-y-3">
      {!loaded && (
        <p className="text-xs text-slate-500 px-1">
          {error ? `تعذّر تحميل السجل: ${error}` : 'بنجيب سجل التدقيق…'}
        </p>
      )}
      <AuditLogViewer logs={logs} isArabic />
    </div>
  );
}

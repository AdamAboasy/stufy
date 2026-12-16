'use client';

/** بانر حالة قاعدة البيانات: نفس منطق التطبيق الحالي، من غير بيانات وهمية. */
import { Cloud, CloudOff } from 'lucide-react';
import type { SyncState } from '../../../src/lib/studentsService';

export function SyncBanner({ sync }: { sync: SyncState }) {
  if (sync.status === 'online') return null;
  return (
    <div className="rounded-2xl border border-amber-300/40 bg-amber-50/30 p-3.5 space-y-1.5">
      <div className="flex items-center gap-2 text-amber-700 text-xs font-bold">
        {sync.status === 'connecting' ? (
          <Cloud className="w-4 h-4 animate-pulse" aria-hidden="true" />
        ) : (
          <CloudOff className="w-4 h-4" aria-hidden="true" />
        )}
        {sync.status === 'connecting'
          ? 'جاري الاتصال بقاعدة البيانات المشتركة...'
          : 'مش متصل بقاعدة البيانات المشتركة'}
      </div>
      <p className="text-[11px] text-amber-800/90 leading-relaxed">
        {sync.error
          ? sync.error
          : 'لو الحالة دي مستمرة: Firebase Console → Firestore → Rules → الصق محتوى firestore.rules → Publish.'}
      </p>
      <p className="text-[11px] text-slate-500">
        التطبيق مش بيعرض بيانات تجريبية، كل الطلاب اللي هتشوفهم جايين من قاعدة البيانات بس.
      </p>
    </div>
  );
}

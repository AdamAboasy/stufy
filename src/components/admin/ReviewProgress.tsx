import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ListChecks } from 'lucide-react';
import { collectionGroup, getDocs, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { loadManifest } from '../../data/questions';
import type { Manifest } from '../../lib/questionIndex';
import { bookParts, subjectLabel, systemLabel, languageLabel } from '../../lib/subjects';
import { progressFromCounts, stagePercent } from '../../lib/reviewProgress';

interface ReviewProgressProps {
  isArabic: boolean;
}

const barTone = (percent: number): string =>
  percent >= 100 ? 'bg-emerald-500' : percent >= 50 ? 'bg-brand-blue' : 'bg-amber-500';

/**
 * عداد «اتأكد» في تاب «اللي اتغير»: إجمالي المراجعات فوق كل البنوك من
 * المانيفست، ونسبة كل كتاب مع ترتيب «الأقل أولًا». المصدر: مانيفست + 
 * `collectionGroup('items')` (القواعد بتفتح القراءة لأي حساب مسجّل).
 */
export const ReviewProgress: React.FC<ReviewProgressProps> = ({ isArabic }) => {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [confirmedByBook, setConfirmedByBook] = useState<Map<string, number> | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const loaded = await loadManifest();
        // قراءة كل صفوف المراجعات مرة واحدة (SDK الويب مافيهوش projection)
        const snap = await getDocs(query(collectionGroup(db, 'items')));
        if (!live) return;
        const counts = new Map<string, number>();
        for (const entry of snap.docs) {
          const data = entry.data() as { bookKey?: string; status?: string; custom?: boolean };
          if (!data.bookKey || data.custom) continue;
          if (data.status !== 'approved' && data.status !== 'edited') continue;
          counts.set(data.bookKey, (counts.get(data.bookKey) ?? 0) + 1);
        }
        setManifest(loaded);
        setConfirmedByBook(counts);
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const progress = useMemo(
    () => (manifest && confirmedByBook ? progressFromCounts(manifest, confirmedByBook) : null),
    [manifest, confirmedByBook]
  );

  if (failed) return null;

  if (!progress) {
    return (
      <div className="rounded-2xl border border-line bg-surface-raised p-4 text-xs text-slate-500" aria-busy="true">
        {isArabic ? 'جاري تحميل عداد «اتأكد»…' : 'Loading confirmation counter…'}
      </div>
    );
  }

  const sec3 = stagePercent(progress, 'sec-3');
  const worst = [...progress.books]
    .filter(bank => bank.total > 0)
    .sort((a, b) => a.percent - b.percent || b.remaining - a.remaining)
    .slice(0, 12);

  return (
    <section className="rounded-2xl border border-line bg-surface-raised p-4 sm:p-5 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <ListChecks aria-hidden="true" className="w-4 h-4 text-brand-blue" />
          <h2 className="text-sm font-black text-ink">{isArabic ? 'عداد «اتأكد»' : 'Confirmation counter'}</h2>
        </div>
        <span className="text-[11px] text-slate-500">
          {isArabic
            ? 'أسئلة وافق عليها مدرس أو عدّلها — من إجمالي المانيفست'
            : 'Questions a teacher confirmed or edited — of the manifest total'}
        </span>
      </div>

      {/* الإجمالي */}
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-black text-ink" dir="ltr">
            {progress.percent}%
          </span>
          <span className="text-xs text-slate-600" dir="ltr">
            {progress.confirmed.toLocaleString('en-US')} / {progress.total.toLocaleString('en-US')}
          </span>
        </div>
        <div
          className="h-3 rounded-full bg-slate-200 overflow-hidden"
          role="progressbar"
          aria-valuenow={progress.percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className={`h-full rounded-full transition-all ${barTone(progress.percent)}`} style={{ width: `${progress.percent}%` }} />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
          <span>
            {isArabic
              ? `${progress.booksDone} من ${progress.books.length} كتاب خلص`
              : `${progress.booksDone} of ${progress.books.length} books done`}
          </span>
          <span>
            {isArabic
              ? `المرحلة الثالثة: ${sec3.percent}% (${sec3.confirmed} من ${sec3.total})`
              : `Stage 3: ${sec3.percent}% (${sec3.confirmed} of ${sec3.total})`}
          </span>
        </div>
      </div>

      {/* قايمة الكتب: الأقل أولًا */}
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className="min-h-[44px] w-full flex items-center justify-between gap-2 text-xs font-bold text-slate-700 hover:text-ink"
        aria-expanded={open}
      >
        {isArabic ? 'الكتب الأقل تأكيدًا' : 'Least-confirmed books'}
        {open ? <ChevronUp aria-hidden="true" className="w-4 h-4" /> : <ChevronDown aria-hidden="true" className="w-4 h-4" />}
      </button>

      {open && (
        <ul className="space-y-2 max-h-80 overflow-y-auto pe-1">
          {worst.map(bank => (
            <li key={bank.bookKey} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-[11px]">
                <span className="text-slate-700 truncate" title={bank.bookKey}>
                  {(() => {
                    const parts = bookParts(bank.bookKey);
                    const lang = languageLabel(parts.language, isArabic);
                    return `${subjectLabel(parts.subject, isArabic)} · ${systemLabel(parts.system, isArabic)}${lang ? ` · ${lang}` : ''}`;
                  })()}
                </span>
                <span className="text-slate-500 shrink-0" dir="ltr">
                  {bank.confirmed}/{bank.total} · {bank.percent}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div className={`h-full rounded-full ${barTone(bank.percent)}`} style={{ width: `${bank.percent}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

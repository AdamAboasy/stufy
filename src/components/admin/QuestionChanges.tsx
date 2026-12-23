import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '../ui/button';
import { fetchChangesSince, revertChange } from '../../lib/questionReviews';
import type { ActorRole, QuestionChange } from '../../lib/reviewMerge';
import { bookParts, subjectLabel, systemLabel, languageLabel } from '../../lib/subjects';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import { ReviewProgress } from './ReviewProgress';

interface QuestionChangesProps {
  isArabic: boolean;
  adminUid: string;
  adminName: string;
  /** دور اللي فاتح الشاشة: الرجوع للسوبر أدمن بس، زي القواعد */
  adminRole?: ActorRole;
}

type ChangeFilter = 'all' | 'delete_requested' | 'edited';

const startOfToday = (): string => {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now.toISOString();
};

const ACTION_LABEL: Record<QuestionChange['action'], { ar: string; en: string; cls: string }> = {
  approved: { ar: 'اتأكد', en: 'Confirmed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  edited: { ar: 'اتعدّل', en: 'Edited', cls: 'bg-brand-blue/10 text-brand-blue-dark border-brand-blue/30' },
  flagged: { ar: 'فيه مشكلة', en: 'Flagged', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  delete_requested: { ar: 'طلب حذف', en: 'Delete requested', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  reverted: { ar: 'رجوع', en: 'Reverted', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
};

/**
 * شاشة «اللي اتغير»: كل تعديلات المدرسين من أول النهاردة في قايمة واحدة،
 * الأحدث الأول، مع زرار رجوع على أي تعديل.
 *
 * الحذف مش بيتنفذ من هنا: طلبات الحذف بتظهر في الفلتر، والتنفيذ من شاشة
 * «الأسئلة» الموجودة، عشان الحذف قرار الإدارة مش قرار المدرس.
 */
export const QuestionChanges: React.FC<QuestionChangesProps> = ({
  isArabic,
  adminUid,
  adminName,
  adminRole = 'SUPER_ADMIN'
}) => {
  const [changes, setChanges] = useState<QuestionChange[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<ChangeFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setFailed(false);
    fetchChangesSince(startOfToday())
      .then(rows => {
        if (live) {
          setChanges(rows);
          setLoading(false);
        }
      })
      .catch(() => {
        if (live) {
          setFailed(true);
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const visible = useMemo(
    () => (filter === 'all' ? changes : changes.filter(change => change.action === filter)),
    [changes, filter]
  );

  const revert = async (change: QuestionChange) => {
    setBusyId(change.id);
    setMessage(null);
    const result = await revertChange(change, adminUid, adminName, adminRole);
    setBusyId(null);
    if (result.ok) {
      setMessage({ kind: 'ok', text: isArabic ? 'رجعت الحالة اللي قبل التعديل.' : 'The previous state is restored.' });
      setAttempt(prev => prev + 1);
    } else {
      setMessage({ kind: 'error', text: isArabic ? 'الرجوع مافيش. جرّب تاني.' : 'The revert did not go through. Try again.' });
    }
  };

  const filterButton = (value: ChangeFilter, labelAr: string, labelEn: string) => (
    <button
      type="button"
      onClick={() => setFilter(value)}
      aria-pressed={filter === value}
      className={`min-h-[44px] rounded-xl border px-3 text-[11px] font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 ${
        filter === value
          ? 'border-brand-blue bg-brand-blue text-white'
          : 'border-line bg-surface-raised text-ink hover:bg-slate-100'
      }`}
    >
      {isArabic ? labelAr : labelEn}
    </button>
  );

  return (
    <div className="space-y-3">
      <ReviewProgress isArabic={isArabic} />

      <div className="rounded-2xl border border-line bg-surface-raised p-4 sm:p-5 space-y-3">
        <div>
          <h2 className="text-sm font-black text-ink">{isArabic ? 'اللي اتغير النهاردة' : 'Changed today'}</h2>
          <p className="text-xs text-slate-600 leading-relaxed mt-1">
            {isArabic
              ? 'كل تعديل عمله مدرس، بمين وامتى وقبل وبعد. زرار الرجوع بيرجّع الحالة اللي كانت قبل التعديل.'
              : 'Every teacher edit with who, when, before and after. Revert restores the state before that edit.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {filterButton('all', 'الكل', 'All')}
          {filterButton('edited', 'اتعدّل', 'Edited')}
          {filterButton('delete_requested', 'طلبات الحذف', 'Delete requests')}
        </div>
      </div>

      {message && (
        <p className={`text-xs font-semibold ${message.kind === 'ok' ? 'text-emerald-700' : 'text-rose-700'}`} role="status">
          {message.text}
        </p>
      )}

      {loading && (
        <div className="space-y-2" aria-busy="true">
          <div className="h-14 rounded-2xl border border-line bg-surface-raised" />
          <div className="h-14 rounded-2xl border border-line bg-surface-raised" />
        </div>
      )}

      {failed && !loading && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 space-y-2">
          <p className="text-xs font-bold text-rose-700">
            {isArabic ? 'السجل ماجاش. يمكن الشبكة قطعت.' : 'The log did not load. The network may have dropped.'}
          </p>
          <Button variant="secondary" size="sm" onClick={() => setAttempt(prev => prev + 1)}>
            {isArabic ? 'حاول تاني' : 'Try again'}
          </Button>
        </div>
      )}

      {!loading && !failed && visible.length === 0 && (
        <p className="rounded-2xl border border-line bg-surface-raised p-3 text-xs text-slate-500">
          {filter === 'all'
            ? isArabic
              ? 'مفيش تعديلات من مدرسين النهاردة.'
              : 'No teacher edits today.'
            : isArabic
              ? 'مفيش صفوف بالفلتر ده النهاردة.'
              : 'Nothing matches this filter today.'}
        </p>
      )}

      {!loading && !failed && visible.length > 0 && (
        <ul className="space-y-2">
          {visible.map(change => {
            const parts = bookParts(change.bookKey);
            const stageLabel = ACADEMIC_STAGES.find(item => item.id === parts.stage);
            const action = ACTION_LABEL[change.action];
            return (
              <li key={change.id} className="rounded-2xl border border-line bg-surface-raised p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${action.cls}`}>
                    {isArabic ? action.ar : action.en}
                  </span>
                  <span className="text-[11px] font-bold text-ink">{change.teacherName}</span>
                  {change.actorRole && (
                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {change.actorRole === 'TEACHER'
                        ? isArabic ? 'مدرس' : 'Teacher'
                        : change.actorRole === 'SUPER_ADMIN'
                          ? isArabic ? 'سوبر أدمن' : 'Super admin'
                          : isArabic ? 'أدمن' : 'Admin'}
                    </span>
                  )}
                  <span className="text-[10px] text-slate-500">
                    {new Date(change.at).toLocaleTimeString(isArabic ? 'ar-EG' : 'en-GB', {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </span>
                  <span className="flex-1" />
                  {change.action !== 'reverted' && adminRole === 'SUPER_ADMIN' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyId === change.id}
                      onClick={() => void revert(change)}
                    >
                      <RotateCcw aria-hidden="true" className="w-3 h-3" />
                      {isArabic ? 'رجوع' : 'Revert'}
                    </Button>
                  )}
                </div>

                <p className="text-[11px] text-slate-600">
                  {subjectLabel(parts.subject, isArabic)}
                  {' · '}
                  {stageLabel ? (isArabic ? stageLabel.labelAr : stageLabel.labelEn) : parts.stage}
                  {' · '}
                  {systemLabel(parts.system, isArabic)}
                  {languageLabel(parts.language, isArabic) && (
                    <>
                      {' · '}
                      {languageLabel(parts.language, isArabic)}
                    </>
                  )}
                </p>

                {change.after && (
                  <p className="text-xs text-ink">
                    <span className="font-bold">{isArabic ? 'بعد: ' : 'After: '}</span>
                    {change.after.answer ?? change.after.prompt ?? '...'}
                  </p>
                )}
                {change.before && (
                  <p className="text-xs text-slate-600">
                    <span className="font-bold">{isArabic ? 'قبل: ' : 'Before: '}</span>
                    {change.before.answer ?? change.before.prompt ?? '...'}
                  </p>
                )}
                {!change.after && !change.before && (
                  <p className="text-[11px] text-slate-500">
                    {change.action === 'approved'
                      ? isArabic ? 'تأكيد بدون تعديل.' : 'Confirmed with no edit.'
                      : change.action === 'delete_requested'
                        ? isArabic ? 'طلب حذف، لسه محتاج قرارك من شاشة الأسئلة.' : 'Delete request, still needs your call from the Questions screen.'
                        : isArabic ? 'من غير فرق في النص.' : 'No text difference.'}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

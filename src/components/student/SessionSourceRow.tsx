import React, { useState } from 'react';
import type { SessionDoneSource, StudySession } from '../../types';
import { Check, ExternalLink, Link2, Pencil, Trash2, X } from 'lucide-react';
import {
  DONE_AT_SOURCES,
  doneAtSourceLabel,
  parseSessionSourceUrl,
  sessionSourceLabel
} from '../../lib/sessionSource';

interface SessionSourceRowProps {
  session: StudySession;
  isArabic: boolean;
  /** غايبة في وضع المعاينة: الرابط بيظهر للفتح بس، من غير تعديل */
  onSaveSource?: (session: StudySession, url: string | null) => void;
  /** دوسة على مكان: لو الجلسة لسه ما خلصتش بتعلّمها خلصت بالمكان ده */
  onMarkDoneAt?: (session: StudySession, source: SessionDoneSource) => void;
}

const errorText = (reason: string, isArabic: boolean): string => {
  if (reason === 'empty') return isArabic ? 'الصق الرابط الأول.' : 'Paste the link first.';
  if (reason === 'scheme') {
    return isArabic
      ? 'الرابط لازم يبدأ بـ http أو https.'
      : 'The link must start with http or https.';
  }
  if (reason === 'too-long') return isArabic ? 'الرابط طويل زيادة.' : 'That link is too long.';
  return isArabic
    ? 'ده مش رابط مظبوط. انسخ رابط الدرس زي ما هو والصقه هنا.'
    : 'That does not look like a link. Copy the lesson link as-is and paste it here.';
};

/**
 * سطر مصدر الدرس تحت جلسة النهاردة: رابط الطالب نفسه (يوتيوب/منصة)
 * بيفتح في تاب جديد، وشرائح «خلصتها فين؟» بتسجّل مكان الإنجاز.
 * الجلسة المخلّصة بتفضل عارضة مصدرها ومكانها — ده سجل اللي حصل فعلاً.
 */
export const SessionSourceRow: React.FC<SessionSourceRowProps> = ({
  session,
  isArabic,
  onSaveSource,
  onMarkDoneAt
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const startEditing = () => {
    setDraft(session.sourceUrl || '');
    setError(null);
    setEditing(true);
  };

  // قفل التحرير بيشيل الخانة والأزرار من الصفحة، فالتركيز يرجع لزرار
  // الربط/التغيير بدل ما يضيع على body (خصوصاً مع Escape)
  const closeEditing = () => {
    setEditing(false);
    requestAnimationFrame(() =>
      document.getElementById(`source-edit-${session.id}`)?.focus()
    );
  };

  const save = () => {
    const parsed = parseSessionSourceUrl(draft);
    if (!parsed.ok) {
      setError(errorText(parsed.reason, isArabic));
      return;
    }
    onSaveSource?.(session, parsed.url);
    setError(null);
    closeEditing();
  };

  const remove = () => {
    onSaveSource?.(session, null);
    closeEditing();
  };

  const doneLabel = doneAtSourceLabel(session.doneAtSource, isArabic);
  const storedSource = session.sourceUrl ? parseSessionSourceUrl(session.sourceUrl) : null;

  return (
    <div className="mt-2.5 space-y-2">
      {editing ? (
        <div className="space-y-2">
          <label className="block text-[11px] font-bold text-slate-600" htmlFor={`source-${session.id}`}>
            {isArabic ? 'رابط الدرس من مصدرك (يوتيوب أو منصة مدرسك)' : 'Your lesson link (YouTube or your teacher platform)'}
          </label>
          <input
            id={`source-${session.id}`}
            type="url"
            inputMode="url"
            dir="ltr"
            autoFocus
            value={draft}
            onChange={e => {
              setDraft(e.target.value);
              setError(null);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') save();
              if (e.key === 'Escape') closeEditing();
            }}
            placeholder="https://www.youtube.com/watch?v=..."
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `source-error-${session.id}` : undefined}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-surface px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-brand-blue"
          />
          {error && (
            <p id={`source-error-${session.id}`} role="alert" className="text-[11px] font-semibold text-red-700">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={save}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-blue-dark"
            >
              <Check aria-hidden="true" className="w-3.5 h-3.5" />
              {isArabic ? 'احفظ الرابط' : 'Save link'}
            </button>
            <button
              onClick={closeEditing}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <X aria-hidden="true" className="w-3.5 h-3.5" />
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            {session.sourceUrl && (
              <button
                onClick={remove}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-300/60 bg-surface px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
              >
                <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
                {isArabic ? 'شيل الرابط' : 'Remove link'}
              </button>
            )}
          </div>
        </div>
      ) : session.sourceUrl && storedSource?.ok ? (
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={storedSource.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-brand-blue/40 bg-brand-blue/10 px-3.5 py-2 text-xs font-bold text-brand-blue-dark hover:bg-brand-blue/15"
          >
            <ExternalLink aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            {isArabic ? 'افتح ' : 'Open '}
            <bdi>{sessionSourceLabel(session.sourceUrl, isArabic)}</bdi>
          </a>
          {onSaveSource && (
            <button
              id={`source-edit-${session.id}`}
              onClick={startEditing}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
              {isArabic ? 'غيّر الرابط' : 'Change link'}
            </button>
          )}
        </div>
      ) : onSaveSource ? (
        <button
          id={`source-edit-${session.id}`}
          onClick={startEditing}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-surface px-3.5 py-2 text-xs font-bold text-slate-600 hover:border-brand-blue/50 hover:text-brand-blue-dark"
        >
          <Link2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
          {isArabic ? 'اربط رابط الدرس (يوتيوب أو منصة)' : 'Attach the lesson link (YouTube or platform)'}
        </button>
      ) : null}

      {onMarkDoneAt ? (
        <div>
          <p className="text-[11px] font-bold text-slate-500">
            {session.isCompleted
              ? (isArabic ? 'خلصتها فين؟' : 'Where did you do it?')
              : (isArabic ? 'خلصتها فين؟ دوسة واحدة تعلّمها خلصت' : 'Done it somewhere? One tap marks it done')}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={isArabic ? 'مكان إنجاز الجلسة' : 'Where the session was done'}>
            {DONE_AT_SOURCES.map(source => {
              const selected = session.isCompleted && session.doneAtSource === source.id;
              return (
                <button
                  key={source.id}
                  onClick={() => onMarkDoneAt(session, source.id)}
                  aria-pressed={selected}
                  className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-bold ${
                    selected
                      ? 'border-emerald-500/60 bg-emerald-50 text-emerald-800'
                      : 'border-slate-300 bg-surface text-slate-600 hover:border-brand-blue/50 hover:text-brand-blue-dark'
                  }`}
                >
                  {selected && <Check aria-hidden="true" className="w-3 h-3" />}
                  {isArabic ? source.ar : source.en}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        session.isCompleted && doneLabel && (
          <p className="text-[11px] font-semibold text-slate-500">
            {isArabic ? `خلصها ${doneLabel}` : `Done: ${doneLabel}`}
          </p>
        )
      )}
    </div>
  );
};

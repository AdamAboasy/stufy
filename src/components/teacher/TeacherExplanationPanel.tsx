import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../ui/button';
import {
  APPROVE_BLOCK_TEXT,
  ISSUE_TEXT,
  MAX_BODY_CHARS,
  MAX_HEADING_CHARS,
  MAX_SECTIONS,
  approveBlock,
  countWords,
  sameSections,
  type ExplanationLang,
  type ExplanationSection,
  type ExplanationStatus,
  type LessonExplanation
} from '../../lib/lessonExplanations';
import {
  fetchExplanationForReview,
  reviewExplanation,
  saveExplanationDraft,
  type Actor
} from '../../lib/lessonExplanationsStore';

interface Props {
  isArabic: boolean;
  bookKey: string;
  lessonId: string;
  actor: Actor;
}

const STATUS_LABEL: Record<ExplanationStatus, { ar: string; en: string; cls: string }> = {
  draft: { ar: 'مسودة', en: 'Draft', cls: 'bg-slate-50 text-slate-700 border-slate-200' },
  changes_requested: { ar: 'مطلوب تعديل', en: 'Changes requested', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved: { ar: 'متوافق عليه (ظاهر للطلبة)', en: 'Approved (visible to students)', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
};

const FIELD =
  'w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-xs text-ink focus:border-brand-blue focus:outline-none';

const emptySection = (): ExplanationSection => ({ heading: '', body: '' });

/**
 * شرح الدرس المكتوب من جانب المدرس: كتابة مسودة، وموافقة أو طلب تعديل من
 * مدرس تاني (أو السوبر أدمن). الشرح مش بيظهر للطلبة إلا بعد الموافقة، وأي
 * تعديل في المحتوى بيسحب الموافقة ويرجّعه مسودة.
 */
export const TeacherExplanationPanel: React.FC<Props> = ({ isArabic, bookKey, lessonId, actor }) => {
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<LessonExplanation | null>(null);
  const [sections, setSections] = useState<ExplanationSection[]>([emptySection()]);
  const [lang, setLang] = useState<ExplanationLang>('ar');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const apply = useCallback((found: LessonExplanation | null) => {
    setSaved(found);
    setSections(found ? found.sections.map(s => ({ ...s })) : [emptySection()]);
    setLang(found?.lang ?? 'ar');
    setNote('');
  }, []);

  useEffect(() => {
    let alive = true;
    setLoaded(false);
    setMessage(null);
    fetchExplanationForReview(bookKey, lessonId)
      .then(found => {
        if (alive) apply(found);
      })
      .catch(() => {
        if (alive) setMessage({ kind: 'error', text: isArabic ? 'تعذّر تحميل الشرح.' : 'Could not load the explanation.' });
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  // isArabic خارج الاعتماديات عن قصد: تبديل اللغة ما يعيدش التحميل ويمسح اللي اتكتب
  }, [bookKey, lessonId, apply]);

  const dirty = !saved || saved.lang !== lang || !sameSections(saved.sections, sections.map(s => ({ heading: s.heading.trim(), body: s.body.trim() })));
  const words = countWords(sections);
  const status = saved?.status;
  const block = saved ? approveBlock(saved, actor.uid, actor.isSuperAdmin) : null;

  const setSection = (index: number, patch: Partial<ExplanationSection>) =>
    setSections(list => list.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const result = await saveExplanationDraft({ bookKey, lessonId, lang, sections, seenVersion: saved?.version ?? 0, actor });
    setBusy(false);
    if (result.ok) {
      apply(result.explanation);
      setMessage({ kind: 'ok', text: isArabic ? 'اتحفظ كمسودة.' : 'Saved as a draft.' });
      return;
    }
    const text =
      result.error === 'conflict'
        ? isArabic ? 'الشرح اتغيّر من حد تاني. حمّل الصفحة تاني.' : 'Someone else changed it. Reload the page.'
        : result.error === 'unchanged'
          ? isArabic ? 'مفيش تغيير يتحفظ.' : 'Nothing changed.'
          : result.error === 'failed'
            ? isArabic ? 'تعذّر الحفظ. جرّب تاني.' : 'Could not save. Try again.'
            : isArabic ? ISSUE_TEXT[result.error].ar : ISSUE_TEXT[result.error].en;
    setMessage({ kind: 'error', text });
  };

  const decide = async (decision: 'approved' | 'changes_requested') => {
    if (!saved) return;
    setBusy(true);
    setMessage(null);
    const result = await reviewExplanation({ bookKey, lessonId, decision, note, seenVersion: saved.version, actor });
    setBusy(false);
    if (result.ok) {
      apply(result.explanation);
      setMessage({
        kind: 'ok',
        text:
          decision === 'approved'
            ? isArabic ? 'اتوافق عليه وبقى ظاهر للطلبة.' : 'Approved, now visible to students.'
            : isArabic ? 'اتبعت طلب التعديل.' : 'Change request sent.'
      });
      return;
    }
    const text =
      result.error === 'conflict'
        ? isArabic ? 'الشرح اتغيّر من حد تاني. حمّل الصفحة تاني.' : 'Someone else changed it. Reload the page.'
        : result.error === 'not-draft'
          ? isArabic ? 'القرار بيتاخد على المسودة بس.' : 'Only a draft can be reviewed.'
          : result.error === 'failed'
            ? isArabic ? 'تعذّر الحفظ. جرّب تاني.' : 'Could not save. Try again.'
            : isArabic ? APPROVE_BLOCK_TEXT[result.error].ar : APPROVE_BLOCK_TEXT[result.error].en;
    setMessage({ kind: 'error', text });
  };

  return (
    <details className="rounded-2xl border border-line bg-surface-raised">
      <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 px-3 text-xs font-black text-ink">
        <span>{isArabic ? 'شرح الدرس المكتوب' : 'Written lesson explanation'}</span>
        {status && (
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS_LABEL[status].cls}`}>
            {isArabic ? STATUS_LABEL[status].ar : STATUS_LABEL[status].en}
          </span>
        )}
      </summary>

      <div className="space-y-3 border-t border-line p-3">
        {!loaded ? (
          <p className="text-[11px] text-slate-500">{isArabic ? 'بيتحمّل…' : 'Loading…'}</p>
        ) : (
          <>
            {saved?.status === 'changes_requested' && saved.reviewNote && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-2 text-[11px] font-semibold text-amber-800">
                {isArabic ? `المراجع طلب تعديل: ${saved.reviewNote}` : `Reviewer asked for changes: ${saved.reviewNote}`}
              </p>
            )}

            <div className="flex items-center gap-2 text-[11px] font-bold text-slate-600">
              <label htmlFor="expl-lang">{isArabic ? 'لغة الشرح' : 'Language'}</label>
              <select id="expl-lang" value={lang} onChange={e => setLang(e.target.value as ExplanationLang)} className="min-h-[44px] rounded-xl border border-line bg-surface-raised px-2 text-xs">
                <option value="ar">{isArabic ? 'عربي' : 'Arabic'}</option>
                <option value="en">{isArabic ? 'إنجليزي' : 'English'}</option>
              </select>
              <span className="ms-auto">{isArabic ? `${words} كلمة` : `${words} words`}</span>
            </div>

            {sections.map((section, index) => (
              <div key={index} className="space-y-1.5 rounded-xl border border-line p-2">
                <input
                  value={section.heading}
                  maxLength={MAX_HEADING_CHARS}
                  onChange={e => setSection(index, { heading: e.target.value })}
                  placeholder={isArabic ? 'عنوان القسم' : 'Section heading'}
                  aria-label={isArabic ? `عنوان القسم ${index + 1}` : `Section ${index + 1} heading`}
                  className={FIELD}
                />
                <textarea
                  value={section.body}
                  maxLength={MAX_BODY_CHARS}
                  rows={5}
                  onChange={e => setSection(index, { body: e.target.value })}
                  placeholder={isArabic ? 'نص القسم' : 'Section text'}
                  aria-label={isArabic ? `نص القسم ${index + 1}` : `Section ${index + 1} text`}
                  className={FIELD}
                />
                {sections.length > 1 && (
                  <Button variant="dangerQuiet" size="sm" onClick={() => setSections(list => list.filter((_, i) => i !== index))}>
                    <Trash2 aria-hidden="true" className="w-4 h-4" />
                    {isArabic ? 'احذف القسم' : 'Remove section'}
                  </Button>
                )}
              </div>
            ))}

            <div className="flex flex-wrap gap-2">
              {sections.length < MAX_SECTIONS && (
                <Button variant="secondary" size="sm" onClick={() => setSections(list => [...list, emptySection()])}>
                  <Plus aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? 'قسم جديد' : 'Add section'}
                </Button>
              )}
              <Button variant="primary" size="sm" disabled={busy || !dirty} onClick={save}>
                {isArabic ? 'احفظ كمسودة' : 'Save as draft'}
              </Button>
            </div>

            {saved?.status === 'draft' && !dirty && (
              <div className="space-y-2 rounded-xl border border-line p-2">
                <label htmlFor="expl-note" className="block text-[11px] font-bold text-slate-600">
                  {isArabic ? 'ملاحظة للكاتب (لطلب التعديل)' : 'Note to the author (for a change request)'}
                </label>
                <input id="expl-note" value={note} maxLength={500} onChange={e => setNote(e.target.value)} className={FIELD} />
                {block && (
                  <p className="text-[11px] font-semibold text-amber-700">
                    {isArabic ? APPROVE_BLOCK_TEXT[block].ar : APPROVE_BLOCK_TEXT[block].en}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button variant="success" size="sm" disabled={busy || !!block} onClick={() => decide('approved')}>
                    {isArabic ? 'وافق وانشر للطلبة' : 'Approve and publish'}
                  </Button>
                  <Button variant="dangerQuiet" size="sm" disabled={busy || !note.trim()} onClick={() => decide('changes_requested')}>
                    {isArabic ? 'اطلب تعديل' : 'Request changes'}
                  </Button>
                </div>
              </div>
            )}

            {message && (
              <p role="status" className={`text-xs font-semibold ${message.kind === 'ok' ? 'text-emerald-700' : 'text-rose-700'}`}>
                {message.text}
              </p>
            )}
          </>
        )}
      </div>
    </details>
  );
};

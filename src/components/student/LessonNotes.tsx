import React, { useState } from 'react';
import { Check, NotebookPen, Pencil, Search, Trash2, X } from 'lucide-react';
import type { LessonNote, StudySession } from '../../types';
import {
  MAX_LESSON_NOTES,
  MAX_LESSON_NOTE_CHARS,
  deleteLessonNote,
  lessonNoteIdentity,
  noteForLesson,
  sanitizeLessonNotes,
  searchLessonNotes,
  upsertLessonNote,
  type LessonNoteIdentity
} from '../../lib/lessonNotes';

const errorText = (reason: string, isArabic: boolean): string => {
  if (reason === 'empty') {
    return isArabic ? 'اكتب حاجة الأول، أو امسح الملاحظة لو مش عايزها.' : 'Write something first, or delete the note.';
  }
  if (reason === 'too-long') {
    return isArabic
      ? `الملاحظة أطول من ${MAX_LESSON_NOTE_CHARS} حرف. اختصرها شوية.`
      : `The note is longer than ${MAX_LESSON_NOTE_CHARS} characters. Shorten it a little.`;
  }
  if (reason === 'full') {
    return isArabic
      ? `وصلت لسقف ${MAX_LESSON_NOTES} ملاحظة. امسح ملاحظة قديمة من «ملاحظاتي» في منهجي الأول.`
      : `You reached the ${MAX_LESSON_NOTES} note limit. Delete an old note from My notes in the curriculum tab first.`;
  }
  return isArabic ? 'مش عارفين نربط الملاحظة بالدرس ده.' : 'We could not attach the note to this lesson.';
};

const dateLabel = (note: LessonNote, isArabic: boolean): string =>
  note.updatedAt
    ? (isArabic ? `آخر تعديل ${note.updatedAt.slice(0, 10)}` : `Edited ${note.updatedAt.slice(0, 10)}`)
    : (isArabic ? 'من غير تاريخ تعديل' : 'No edit date');

interface LessonNoteEditorProps {
  identity: LessonNoteIdentity;
  existing: LessonNote | null;
  notes: LessonNote[] | undefined;
  isArabic: boolean;
  idPrefix: string;
  onSaveNotes: (notes: LessonNote[]) => void;
  onClose: () => void;
}

/**
 * محرّر ملاحظة درس واحد: حفظ صريح بزرار (مفيش حفظ تلقائي من ورا
 * الطالب)، عدّاد حروف، ومسح بتأكيد خطوتين جوّه نفس المكان.
 */
const LessonNoteEditor: React.FC<LessonNoteEditorProps> = ({
  identity,
  existing,
  notes,
  isArabic,
  idPrefix,
  onSaveNotes,
  onClose
}) => {
  const [draft, setDraft] = useState(existing?.text ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const dirty = draft.trim() !== (existing?.text ?? '');

  const save = () => {
    const result = upsertLessonNote(notes, identity, draft, new Date().toISOString());
    if (!result.ok) {
      setError(errorText(result.reason, isArabic));
      return;
    }
    onSaveNotes(result.notes);
    onClose();
  };

  const remove = () => {
    onSaveNotes(deleteLessonNote(notes, identity.lessonKey));
    onClose();
  };

  return (
    <div className="space-y-2">
      <label className="block text-[11px] font-bold text-slate-600" htmlFor={`${idPrefix}-text`}>
        {isArabic ? 'ملاحظتي على الدرس ده' : 'My note on this lesson'}
      </label>
      <textarea
        id={`${idPrefix}-text`}
        dir="auto"
        autoFocus
        rows={4}
        maxLength={MAX_LESSON_NOTE_CHARS}
        value={draft}
        onChange={e => {
          setDraft(e.target.value);
          setError(null);
          setConfirmingDelete(false);
        }}
        onKeyDown={e => {
          if (e.key === 'Escape') onClose();
        }}
        placeholder={
          isArabic
            ? 'اكتب اللي عايز تفتكره من الدرس: قانون، مثال، أو غلطة وقعت فيها.'
            : 'Write what you want to remember: a rule, an example, or a mistake to avoid.'
        }
        aria-invalid={error ? true : undefined}
        aria-describedby={`${idPrefix}-count${error ? ` ${idPrefix}-error` : ''}`}
        className="w-full rounded-xl border border-slate-300 bg-surface px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-brand-blue"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${idPrefix}-count`} className="text-[10px] text-slate-500">
          {draft.length}/{MAX_LESSON_NOTE_CHARS} {isArabic ? 'حرف' : 'characters'}
          {dirty && (isArabic ? ' · فيه تعديل لسه ما اتحفظش' : ' · unsaved changes')}
        </p>
        {existing && <p className="text-[10px] text-slate-500">{dateLabel(existing, isArabic)}</p>}
      </div>
      {error && (
        <p id={`${idPrefix}-error`} role="alert" className="text-[11px] font-semibold text-red-700">
          {error}
        </p>
      )}
      {confirmingDelete ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-300/60 bg-red-50/50 px-3 py-2">
          <p className="flex-1 text-[11px] font-bold text-red-800">
            {isArabic ? 'تمسح الملاحظة دي خالص؟ مش هترجع.' : 'Delete this note for good? It will not come back.'}
          </p>
          <button
            onClick={remove}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700"
          >
            <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
            {isArabic ? 'أيوه، امسحها' : 'Yes, delete it'}
          </button>
          <button
            onClick={() => setConfirmingDelete(false)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            {isArabic ? 'لا، خلّيها' : 'No, keep it'}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={save}
            disabled={!dirty || draft.trim().length === 0}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-blue-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check aria-hidden="true" className="w-3.5 h-3.5" />
            {isArabic ? 'احفظ الملاحظة' : 'Save note'}
          </button>
          <button
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            <X aria-hidden="true" className="w-3.5 h-3.5" />
            {isArabic ? 'إلغاء' : 'Cancel'}
          </button>
          {existing && (
            <button
              onClick={() => setConfirmingDelete(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-300/60 bg-surface px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
            >
              <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
              {isArabic ? 'امسح الملاحظة' : 'Delete note'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

interface SessionNoteRowProps {
  session: StudySession;
  notes: LessonNote[] | undefined;
  isArabic: boolean;
  /** غايبة في وضع المعاينة: الملاحظة الموجودة بتظهر للقراءة بس */
  onSaveNotes?: (notes: LessonNote[]) => void;
}

/**
 * سطر ملاحظة الطالب تحت جلسة النهاردة، جنب سطر رابط المصدر.
 * الملاحظة مربوطة بالدرس مش بالجلسة، فبتظهر في كل جلسة لنفس الدرس
 * وبتعيش بعد إعادة بناء الخطة.
 */
export const SessionNoteRow: React.FC<SessionNoteRowProps> = ({ session, notes, isArabic, onSaveNotes }) => {
  const [editing, setEditing] = useState(false);
  const identity = lessonNoteIdentity(session);
  if (!identity) return null;
  const existing = noteForLesson(notes, identity.lessonKey);
  if (!existing && !onSaveNotes) return null;

  const closeEditing = () => {
    setEditing(false);
    requestAnimationFrame(() =>
      document.getElementById(`note-edit-${session.id}`)?.focus()
    );
  };

  return (
    <div className="mt-2.5">
      {editing && onSaveNotes ? (
        <LessonNoteEditor
          identity={identity}
          existing={existing}
          notes={notes}
          isArabic={isArabic}
          idPrefix={`note-${session.id}`}
          onSaveNotes={onSaveNotes}
          onClose={closeEditing}
        />
      ) : existing ? (
        <div className="rounded-xl border border-slate-200 bg-surface px-3 py-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
              <NotebookPen aria-hidden="true" className="w-3.5 h-3.5 text-brand-blue-dark" />
              {isArabic ? 'ملاحظتي' : 'My note'}
              <span className="font-normal text-slate-500">· {dateLabel(existing, isArabic)}</span>
            </p>
            {onSaveNotes && (
              <button
                id={`note-edit-${session.id}`}
                onClick={() => setEditing(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
                {isArabic ? 'عدّل الملاحظة' : 'Edit note'}
              </button>
            )}
          </div>
          <p dir="auto" className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
            {existing.text}
          </p>
        </div>
      ) : (
        <button
          id={`note-edit-${session.id}`}
          onClick={() => setEditing(true)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-surface px-3.5 py-2 text-xs font-bold text-slate-600 hover:border-brand-blue/50 hover:text-brand-blue-dark"
        >
          <NotebookPen aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
          {isArabic ? 'اكتب ملاحظة على الدرس ده' : 'Write a note on this lesson'}
        </button>
      )}
    </div>
  );
};

interface LessonNotesCardProps {
  notes: LessonNote[] | undefined;
  isArabic: boolean;
  /** غايبة في وضع المعاينة: القائمة والبحث للقراءة بس */
  onSaveNotes?: (notes: LessonNote[]) => void;
}

/**
 * «ملاحظاتي» في شاشة المنهج: كل ملاحظات الطالب على دروسه، الأحدث
 * الأول، ببحث عربي في العنوان والمادة والنص. التعديل والمسح من نفس
 * المحرّر بتاع جلسة النهاردة.
 */
export const LessonNotesCard: React.FC<LessonNotesCardProps> = ({ notes, isArabic, onSaveNotes }) => {
  const [query, setQuery] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const all = sanitizeLessonNotes(notes);
  const results = searchLessonNotes(notes, query);
  const searching = query.trim().length > 0;

  return (
    <section className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3" aria-labelledby="lesson-notes">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="lesson-notes" className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <NotebookPen aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
          {isArabic ? 'ملاحظاتي' : 'My notes'}
        </h3>
        <span className="text-[11px] text-slate-500 font-mono">
          {all.length}/{MAX_LESSON_NOTES}
        </span>
      </div>
      <p className="text-[11px] leading-relaxed text-slate-500">
        {isArabic
          ? `ملاحظاتك على الدروس بكلامك، الأحدث الأول. بتتكتب وتتعدّل من جلسة الدرس في شاشة النهاردة أو من هنا، وسقفها ${MAX_LESSON_NOTES} ملاحظة و${MAX_LESSON_NOTE_CHARS} حرف للملاحظة.`
          : `Your own lesson notes, newest first. Write and edit them from today's session or here. Limit: ${MAX_LESSON_NOTES} notes, ${MAX_LESSON_NOTE_CHARS} characters each.`}
      </p>

      {all.length === 0 ? (
        <p className="text-xs leading-relaxed text-slate-500">
          {isArabic
            ? 'لسه ما كتبتش ملاحظات. افتح جلسة النهاردة ودوس «اكتب ملاحظة على الدرس ده» تحت الدرس.'
            : 'No notes yet. Open today\'s session and tap "Write a note on this lesson" under the lesson.'}
        </p>
      ) : (
        <>
          <div>
            <label className="block text-[11px] font-bold text-slate-600" htmlFor="lesson-notes-search">
              {isArabic ? 'دوّر في ملاحظاتك' : 'Search your notes'}
            </label>
            <div className="mt-1.5 flex gap-2">
              <div className="relative flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute start-3 top-1/2 w-4 h-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="lesson-notes-search"
                  type="search"
                  dir="auto"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder={isArabic ? 'عنوان درس، مادة، أو كلمة من الملاحظة' : 'Lesson title, subject, or a word from the note'}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-surface ps-9 pe-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-brand-blue"
                />
              </div>
              {searching && (
                <button
                  onClick={() => setQuery('')}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <X aria-hidden="true" className="w-3.5 h-3.5" />
                  {isArabic ? 'امسح البحث' : 'Clear search'}
                </button>
              )}
            </div>
            <p role="status" className="mt-1.5 text-[10px] text-slate-500">
              {searching
                ? (isArabic ? `${results.length} ملاحظة مطابقة من ${all.length}` : `${results.length} matching note(s) of ${all.length}`)
                : (isArabic ? `عندك ${all.length} ملاحظة` : `You have ${all.length} note(s)`)}
            </p>
          </div>

          {results.length === 0 ? (
            <p className="text-xs leading-relaxed text-slate-500">
              {isArabic
                ? `مفيش ملاحظة مطابقة لـ«${query.trim()}». جرّب كلمة تانية أو امسح البحث.`
                : `No note matches "${query.trim()}". Try another word or clear the search.`}
            </p>
          ) : (
            <ul className="space-y-2">
              {results.map((note, index) => (
                <li key={note.lessonKey} className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3 space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p dir="auto" className="break-words text-xs font-bold text-slate-900">
                        {note.title || (isArabic ? 'درس من غير عنوان محفوظ' : 'Lesson with no saved title')}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                        {note.subject && (
                          <span className="rounded bg-surface px-1.5 py-0.5 font-bold text-slate-600 border border-slate-200">
                            {note.subject}
                          </span>
                        )}
                        {note.chapter && note.chapter !== note.title && <span>{note.chapter}</span>}
                        <span>{dateLabel(note, isArabic)}</span>
                      </p>
                    </div>
                    {onSaveNotes && editingKey !== note.lessonKey && (
                      <button
                        id={`notes-edit-${index}`}
                        onClick={() => setEditingKey(note.lessonKey)}
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
                        {isArabic ? 'عدّل أو امسح' : 'Edit or delete'}
                      </button>
                    )}
                  </div>
                  {editingKey === note.lessonKey && onSaveNotes ? (
                    <LessonNoteEditor
                      identity={{
                        lessonKey: note.lessonKey,
                        title: note.title,
                        ...(note.subject ? { subject: note.subject } : {}),
                        ...(note.chapter ? { chapter: note.chapter } : {})
                      }}
                      existing={note}
                      notes={notes}
                      isArabic={isArabic}
                      idPrefix={`notes-${index}`}
                      onSaveNotes={onSaveNotes}
                      onClose={() => {
                        setEditingKey(null);
                        requestAnimationFrame(() =>
                          document.getElementById(`notes-edit-${index}`)?.focus()
                        );
                      }}
                    />
                  ) : (
                    <p dir="auto" className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
                      {note.text}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
};

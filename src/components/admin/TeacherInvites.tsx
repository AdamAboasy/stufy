import React, { useEffect, useState } from 'react';
import { Check, Copy, GraduationCap, Mail, Pencil, UserPlus, X } from 'lucide-react';
import { Button } from '../ui/button';
import { ContactField } from '../ui/ContactField';
import { contactError } from '../../lib/contact';
import { inviteEmailIssue } from '../../lib/teacherInviteRules';
import {
  buildTeacherInviteLink,
  createTeacherInvite,
  listTeacherInvites,
  revokeTeacherInvite,
  teacherInviteIsOpen,
  type TeacherInvite
} from '../../lib/teacherInvites';
import { listTeachers, setTeacherScope, setTeacherStatus, type TeacherProfile } from '../../lib/teachersService';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import { loadManifest } from '../../data/questions';
import { subjectLabel, subjectOptions } from '../../lib/subjects';

interface TeacherInvitesProps {
  isArabic: boolean;
  adminUid: string;
  adminName: string;
}

/**
 * إدارة المدرسين: لينك دعوة مفتوح (من غير إيميل، وأكتر من مدرس يقدر يستخدمه)،
 * وطلبات المدرسين اللي مستنية الموافقة، وقايمة المدرسين مع إيقاف وتفعيل
 * وتعديل المواد.
 *
 * المدرس ما بيدخلش لوحة الإدارة: الشاشة دي بتدير مين مدرس، مش بتفتحله
 * صلاحيات إدارية.
 */
export const TeacherInvites: React.FC<TeacherInvitesProps> = ({ isArabic, adminUid, adminName }) => {
  const [email, setEmail] = useState('');
  const [invites, setInvites] = useState<TeacherInvite[]>([]);
  const [teachers, setTeachers] = useState<TeacherProfile[]>([]);
  const [options, setOptions] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ uid: string; subjects: string[]; stages: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = async () => {
    const [nextInvites, nextTeachers] = await Promise.all([listTeacherInvites(), listTeachers()]);
    setInvites(nextInvites);
    setTeachers(nextTeachers);
  };

  useEffect(() => {
    void refresh();
    loadManifest()
      .then(manifest => setOptions(subjectOptions(manifest.banks.map(bank => bank.bookKey))))
      .catch(() => setOptions([]));
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    // الإيميل اختياري: فاضي = لينك مفتوح. لو اتكتب، لازم يبقى مظبوط (وإلا
    // الدعوة بتروح لحد تاني). الفحص القديم كان بيرفض الفاضي، فالشاشة كانت
    // بتطلب الإيميل رغم إنه اختياري.
    const emailProblem = inviteEmailIssue(email);
    if (emailProblem) {
      setMessage({
        kind: 'error',
        text: contactError(emailProblem, 'email', isArabic, email).text
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    setCopied(false);
    const result = await createTeacherInvite(email.trim() || null, adminUid, adminName);
    if (result.ok && result.token) {
      setLastLink(buildTeacherInviteLink(result.token));
      setEmail('');
      setMessage({
        kind: 'ok',
        text: isArabic
          ? 'الدعوة اتكتبت. ابعت اللينك للمدرس، وهو بيسجل ويختار مادته.'
          : 'Invite created. Send the link to the teacher; they sign up and pick their subject.'
      });
      await refresh();
    } else {
      setMessage({
        kind: 'error',
        text:
          result.error === 'invalid-email'
            ? isArabic ? 'اكتب إيميل صح.' : 'Enter a valid email.'
            : isArabic ? 'الدعوة مااتكتبتش. جرّب تاني.' : 'The invite was not created. Try again.'
      });
    }
    setBusy(false);
  };

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage({
        kind: 'error',
        text: isArabic ? 'المتصفح منع النسخ. اختار اللينك وانسخه بإيدك.' : 'The browser blocked copying. Select the link and copy it yourself.'
      });
    }
  };

  const statusPill = (invite: TeacherInvite) => {
    const map: Record<TeacherInvite['status'], { ar: string; en: string; cls: string }> = {
      pending: { ar: 'مستنية', en: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
      redeemed: { ar: 'اتستخدمت', en: 'Used', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
      revoked: { ar: 'اتلغت', en: 'Revoked', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
    };
    const item = map[invite.status];
    return (
      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${item.cls}`}>
        {isArabic ? item.ar : item.en}
      </span>
    );
  };

  const saveSubjects = async () => {
    if (!editing) return;
    if (editing.subjects.length === 0) {
      setMessage({ kind: 'error', text: isArabic ? 'اختار مادة واحدة على الأقل.' : 'Pick at least one subject.' });
      return;
    }
    if (editing.stages.length === 0) {
      setMessage({ kind: 'error', text: isArabic ? 'اختار مرحلة واحدة على الأقل.' : 'Pick at least one stage.' });
      return;
    }
    const saved = await setTeacherScope(editing.uid, editing.subjects, editing.stages);
    if (saved) {
      setEditing(null);
      setMessage({ kind: 'ok', text: isArabic ? 'المواد اتحدّثت.' : 'Subjects updated.' });
      await refresh();
    } else {
      setMessage({ kind: 'error', text: isArabic ? 'مااتحفظتش. جرّب تاني.' : 'Not saved. Try again.' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface-raised p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-1">
          <UserPlus aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
          <h2 className="text-sm font-black text-ink">{isArabic ? 'دعوة مدرس' : 'Invite a teacher'}</h2>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed mb-4">
          {isArabic
            ? 'اعمل لينك وانسخه وابعته للمدرس زي ما تحب. اللينك بيفضل شغال لحد ما تلغيه، وأكتر من مدرس يقدر يستخدمه. المدرس بيسجل ويختار مواده ومراحله، وطلبك بيوصلك هنا عشان تقبله أو ترفضه.'
            : 'Create a link, copy it and send it however you like. It stays live until you revoke it, and more than one teacher can use it. The teacher registers and picks their subjects and stages, then the request lands here for you to accept or reject.'}
        </p>

        <form onSubmit={submit} className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1">
            {/* الإيميل اختياري: فاضي = لينك مفتوح، مكتوب = اللينك مقفول على العنوان ده */}
            <ContactField
              kind="email"
              id="teacher-invite-email"
              value={email}
              onChange={setEmail}
              isArabic={isArabic}
              placeholder={isArabic ? 'إيميل المدرس (اختياري)' : 'Teacher email (optional)'}
              inputClassName="min-h-[44px] bg-slate-50"
            />
          </div>
          <Button type="submit" disabled={busy}>
            <Mail aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'اعمل لينك' : 'Create link'}
          </Button>
        </form>
        <p className="mt-2 text-[11px] text-slate-500">
          {isArabic
            ? 'سيب الإيميل فاضي = لينك مفتوح لأي مدرس. اكتبه = اللينك يبقى للإيميل ده بس.'
            : 'Leave the email empty for an open link anyone can use, or type one to lock the link to that address.'}
        </p>

        {message && (
          <p className={`mt-3 text-xs font-semibold ${message.kind === 'ok' ? 'text-emerald-700' : 'text-rose-700'}`} role="status">
            {message.text}
          </p>
        )}

        {lastLink && (
          <div className="mt-3 rounded-xl border border-line bg-slate-50 p-3">
            <span className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'لينك الدعوة' : 'Invite link'}
            </span>
            <p dir="ltr" className="text-[11px] text-slate-700 break-all select-all">
              {lastLink}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void copy(lastLink)} className="mt-2">
              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
              {copied ? (isArabic ? 'اتنسخ' : 'Copied') : isArabic ? 'انسخ اللينك' : 'Copy link'}
            </Button>
          </div>
        )}
      </div>

      {teachers.some(teacher => teacher.status === 'pending') && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
          <h3 className="text-xs font-black text-ink mb-1">
            {isArabic ? 'طلبات مستنية موافقتك' : 'Requests waiting for you'}
          </h3>
          <p className="text-[11px] text-slate-600 mb-3">
            {isArabic
              ? 'المدرس سجّل من اللينك، ومش قادر يعمل أي حاجة لحد ما تقرر.'
              : 'The teacher registered from the link and can do nothing until you decide.'}
          </p>
          <ul className="space-y-2">
            {teachers
              .filter(teacher => teacher.status === 'pending')
              .map(teacher => (
                <li key={teacher.uid} className="rounded-xl border border-amber-200 bg-white p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <GraduationCap aria-hidden="true" className="w-3.5 h-3.5 text-slate-500" />
                    <span className="text-xs font-bold text-ink break-all">{teacher.name}</span>
                    <span dir="ltr" className="text-[11px] text-slate-600 break-all">{teacher.email}</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {teacher.subjects.map(subject => subjectLabel(subject, isArabic)).join(' · ')}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {(teacher.stages ?? []).length > 0
                      ? (teacher.stages ?? [])
                          .map(stageId => ACADEMIC_STAGES.find(item => item.id === stageId))
                          .filter(Boolean)
                          .map(item => (isArabic ? item?.labelAr : item?.labelEn))
                          .join(' · ')
                      : isArabic ? 'كل المراحل' : 'All stages'}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={async () => {
                        await setTeacherStatus(teacher.uid, 'active');
                        await refresh();
                      }}
                    >
                      <Check aria-hidden="true" className="w-3 h-3" />
                      {isArabic ? 'قبول' : 'Accept'}
                    </Button>
                    <Button
                      variant="dangerQuiet"
                      size="sm"
                      onClick={async () => {
                        await setTeacherStatus(teacher.uid, 'rejected');
                        await refresh();
                      }}
                    >
                      <X aria-hidden="true" className="w-3 h-3" />
                      {isArabic ? 'رفض' : 'Reject'}
                    </Button>
                  </div>
                </li>
              ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-line bg-surface-raised p-4 sm:p-5">
        <h3 className="text-xs font-black text-ink mb-3">{isArabic ? 'المدرسين' : 'Teachers'}</h3>
        {teachers.length === 0 ? (
          <p className="text-xs text-slate-500">{isArabic ? 'مفيش مدرسين لسه.' : 'No teachers yet.'}</p>
        ) : (
          <ul className="space-y-2">
            {teachers.map(teacher => (
              <li key={teacher.uid} className="rounded-xl border border-line bg-slate-50 p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <GraduationCap aria-hidden="true" className="w-3.5 h-3.5 text-slate-500" />
                  <span dir="ltr" className="text-xs font-semibold text-ink break-all">{teacher.email}</span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      teacher.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : teacher.status === 'pending'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {teacher.status === 'active'
                      ? isArabic ? 'شغّال' : 'Active'
                      : teacher.status === 'pending'
                        ? isArabic ? 'مستني موافقة' : 'Pending'
                        : teacher.status === 'rejected'
                          ? isArabic ? 'مرفوض' : 'Rejected'
                          : isArabic ? 'موقوف' : 'Stopped'}
                  </span>
                  <span className="flex-1" />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setEditing({ uid: teacher.uid, subjects: teacher.subjects, stages: teacher.stages ?? [] })
                    }
                  >
                    <Pencil aria-hidden="true" className="w-3 h-3" />
                    {isArabic ? 'المواد' : 'Subjects'}
                  </Button>
                  <Button
                    variant={teacher.status === 'active' ? 'dangerQuiet' : 'secondary'}
                    size="sm"
                    onClick={async () => {
                      await setTeacherStatus(teacher.uid, teacher.status === 'active' ? 'stopped' : 'active');
                      await refresh();
                    }}
                  >
                    <X aria-hidden="true" className="w-3 h-3" />
                    {teacher.status === 'active'
                      ? isArabic ? 'إيقاف' : 'Stop'
                      : teacher.status === 'rejected'
                        ? isArabic ? 'قبول' : 'Accept'
                        : isArabic ? 'تفعيل' : 'Activate'}
                  </Button>
                </div>
                <p className="text-[11px] text-slate-600">
                  {teacher.subjects.map(subject => subjectLabel(subject, isArabic)).join(' · ')}
                </p>
                <p className="text-[11px] text-slate-500">
                  {(teacher.stages ?? []).length > 0
                    ? (teacher.stages ?? [])
                        .map(stageId => ACADEMIC_STAGES.find(item => item.id === stageId))
                        .filter(Boolean)
                        .map(item => (isArabic ? item?.labelAr : item?.labelEn))
                        .join(' · ')
                    : isArabic ? 'كل المراحل' : 'All stages'}
                </p>

                {editing?.uid === teacher.uid && (
                  <div className="space-y-2 border-t border-line pt-2">
                    <div className="flex flex-wrap gap-1.5">
                      {options.map(subject => {
                        const active = editing.subjects.includes(subject);
                        return (
                          <button
                            key={subject}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setEditing({
                                ...editing,
                                subjects: active
                                  ? editing.subjects.filter(item => item !== subject)
                                  : [...editing.subjects, subject]
                              })
                            }
                            className={`min-h-[44px] rounded-xl border px-3 text-[11px] font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 ${
                              active
                                ? 'border-brand-blue bg-brand-blue text-white'
                                : 'border-line bg-surface-raised text-ink hover:bg-slate-100'
                            }`}
                          >
                            {subjectLabel(subject, isArabic)}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ACADEMIC_STAGES.map(stage => {
                        const active = editing.stages.includes(stage.id);
                        return (
                          <button
                            key={stage.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setEditing({
                                ...editing,
                                stages: active
                                  ? editing.stages.filter(item => item !== stage.id)
                                  : [...editing.stages, stage.id]
                              })
                            }
                            className={`min-h-[44px] rounded-xl border px-3 text-[11px] font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 ${
                              active
                                ? 'border-brand-blue bg-brand-blue text-white'
                                : 'border-line bg-surface-raised text-ink hover:bg-slate-100'
                            }`}
                          >
                            {isArabic ? stage.labelAr : stage.labelEn}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => void saveSubjects()}>
                        {isArabic ? 'حفظ المواد والمراحل' : 'Save subject and stages'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        {isArabic ? 'إلغاء' : 'Cancel'}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-surface-raised p-4 sm:p-5">
        <h3 className="text-xs font-black text-ink mb-3">{isArabic ? 'الدعوات' : 'Invites'}</h3>
        {invites.length === 0 ? (
          <p className="text-xs text-slate-500">{isArabic ? 'مفيش دعوات لسه.' : 'No invites yet.'}</p>
        ) : (
          <ul className="space-y-2">
            {invites.map(invite => (
              <li key={invite.token} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-slate-50 px-3 py-2">
                <span dir="ltr" className="text-xs font-semibold text-ink break-all">
                  {teacherInviteIsOpen(invite)
                    ? isArabic ? 'لينك مفتوح' : 'Open link'
                    : invite.email}
                </span>
                {statusPill(invite)}
                <span className="text-[10px] text-slate-500">
                  {isArabic ? 'استُخدم' : 'used'} {invite.uses ?? 0}
                </span>
                <span className="text-[10px] text-slate-500">
                  {isArabic ? 'لحد' : 'until'} {new Date(invite.expiresAt).toLocaleDateString(isArabic ? 'ar-EG' : 'en-GB')}
                </span>
                <span className="flex-1" />
                {invite.status === 'pending' && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => void copy(buildTeacherInviteLink(invite.token))}>
                      <Copy aria-hidden="true" className="w-3 h-3" />
                      {isArabic ? 'اللينك' : 'Link'}
                    </Button>
                    <Button
                      variant="dangerQuiet"
                      size="sm"
                      onClick={async () => {
                        await revokeTeacherInvite(invite.token);
                        await refresh();
                      }}
                    >
                      <X aria-hidden="true" className="w-3 h-3" />
                      {isArabic ? 'إلغاء' : 'Revoke'}
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

import React, { useRef, useState } from 'react';
import {
  Gender,
  Student,
  AcademicPath,
  LanguageTrack,
  EducationSystem,
  GeneralStream,
  BacTrack
} from '../../types';
import {
  QUESTION_ERRORS,
  finalizePath,
  firstMissingQuestion,
  sanitizePath,
  type PathDraft
} from '../../data/academicPath';
import { PathQuestions } from './PathQuestions';
import { ReminderSettings } from './ReminderSettings';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import {
  User,
  Camera,
  Save,
  Phone,
  GraduationCap,
  BookOpen,
  Mail,
  CheckCircle2,
  AlertTriangle,
  Image as ImageIcon,
  X
} from 'lucide-react';

import { ParentInviteCard } from '../parent/ParentInviteCard';
import {
  buildArabicSummary,
  buildStudentDataExport,
  exportFilenames
} from '../../lib/dataExport';
import { Download, FileJson, FileText } from 'lucide-react';

/** تنزيل ملف من المتصفح مباشرة — مفيش سيرفر ومفيش إرسال لأي حد */
const downloadTextFile = (filename: string, content: string, type: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

interface StudentSettingsProps {
  student: Student;
  isArabic: boolean;
  onSave: (updated: Student) => void;
  onBack?: () => void;
}

const AVATAR_PRESETS = [
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80'
];

export const StudentSettings: React.FC<StudentSettingsProps> = ({
  student,
  isArabic,
  onSave,
  onBack
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState(student.fullNameAr || student.fullName);
  const [email, setEmail] = useState(student.email);
  const [phoneNumber, setPhoneNumber] = useState(student.phoneNumber);
  const [gender, setGender] = useState<Gender>(student.gender || 'male');
  const [stageId, setStageId] = useState(
    student.curriculumStageId ||
      ACADEMIC_STAGES.find(s => s.labelAr === student.academicYearAr || s.labelEn === student.academicYear)?.id ||
      'sec-3'
  );
  const [avatarUrl, setAvatarUrl] = useState(student.avatarUrl);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* ---------- المسار الدراسي (أسئلة الصفحة) ---------- */
  const [path, setPath] = useState<PathDraft>(() =>
    sanitizePath(stageId, student.academicPath ? { ...student.academicPath } : {})
  );

  /** تغيير السنة — بيطهر الإجابات اللي مش متاحة في السنة الجديدة */
  const handleStageChange = (nextStageId: string) => {
    setStageId(nextStageId);
    setPath(prev => sanitizePath(nextStageId, prev));
  };

  const handleImageFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(isArabic ? 'اختار صورة بصيغة JPG أو PNG.' : 'Please choose a JPG or PNG image.');
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      setError(isArabic ? 'حجم الصورة كبير (الحد 2.5 ميجابايت).' : 'Image too large (2.5MB max).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAvatarUrl(String(reader.result));
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError(isArabic ? 'الاسم لا يمكن أن يكون فارغاً.' : 'Name cannot be empty.');
      return;
    }
    if (!email.includes('@')) {
      setError(isArabic ? 'البريد الإلكتروني غير صحيح.' : 'Please enter a valid email.');
      return;
    }

    /* أسئلة المسار الدراسي — إلزامي قبل الحفظ */
    const missing = firstMissingQuestion(stageId, path);
    const academicPath = finalizePath(stageId, path);
    if (missing || !academicPath) {
      const msg = QUESTION_ERRORS[missing || 'languageTrack'];
      setError(isArabic ? msg.ar : msg.en);
      return;
    }

    const samePath = JSON.stringify(student.academicPath || null) === JSON.stringify(academicPath);
    const pathChanged = !(student.curriculumStageId === stageId && samePath);
    const stage = ACADEMIC_STAGES.find(s => s.id === stageId);

    // تغيير السنة أو المسار معناه جدول جديد — بنحذّر الأول، وبنسبة الجدول القديم
    // مكانه لحد ما الطالب يبني الجديد بنفسه (مش بنمسحه من تحت رجليه).
    if (pathChanged && student.generatedPlan) {
      const ok = window.confirm(
        isArabic
          ? 'تغيير السنة أو النظام هيعيد بناء جدولك من الأول. جدولك الحالي هيفضل زي ما هو لحد ما تبني الجديد. متأكد؟'
          : 'Changing your year or system rebuilds your schedule from scratch. Your current schedule stays until you build the new one. Continue?'
      );
      if (!ok) return;
    }

    const updated: Student = {
      ...student,
      fullNameAr: fullName.trim(),
      fullName: student.fullName === student.fullNameAr ? fullName.trim() : student.fullName,
      email: email.trim(),
      phoneNumber: phoneNumber.trim(),
      gender,
      avatarUrl,
      academicYear: stage?.labelEn || student.academicYear,
      academicYearAr: stage?.labelAr || student.academicYearAr,
      curriculumStageId: stageId,
      // الجدول القديم بيفضل مكانه؛ إعادة البناء بتحصل من المعالج، والطالب وافق قبلها
      generatedPlan: student.generatedPlan,
      studyProfile: student.studyProfile,
      academicPath,
      lastActivity: new Date().toISOString()
    };

    onSave(updated);
    setSaved(true);
    setError(null);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-5">
      <div className="panel rounded-3xl border border-slate-200 p-5 sm:p-7 space-y-6">

        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30">
            <User aria-hidden="true" className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{isArabic ? 'إعدادات حسابي' : 'My Account Settings'}</h2>
            <p className="text-[11px] text-slate-500">
              {isArabic ? 'غيّر اسمك أو صورتك أو رقم تليفونك في أي وقت' : 'Update your name, photo or phone number anytime'}
            </p>
          </div>
        </div>

        {/* Avatar */}
        <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-surface border border-slate-200">
          <div className="relative">
            <img
              src={avatarUrl}
              alt={fullName}
              className="w-24 h-24 rounded-3xl object-cover border-2 border-brand-blue/40"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label={isArabic ? 'تغيير الصورة' : 'Change photo'}
              className="absolute -bottom-2 -left-2 rtl:-left-auto rtl:-right-2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-brand-blue text-white shadow-md active:scale-95"
              title={isArabic ? 'تغيير الصورة' : 'Change photo'}
            >
              <Camera aria-hidden="true" className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 w-full space-y-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              aria-label={isArabic ? 'ارفع صورة من جهازك' : 'Upload a photo'}
              tabIndex={-1}
              className="hidden"
              onChange={(e) => handleImageFile(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-100 hover:bg-slate-300 text-slate-700 text-xs font-bold flex items-center justify-center gap-2"
            >
              <ImageIcon aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'ارفع صورة من جهازك' : 'Upload a photo'}
            </button>

            <div className="flex items-center gap-1.5 justify-center">
              {AVATAR_PRESETS.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setAvatarUrl(p)}
                  aria-pressed={avatarUrl === p}
                  aria-label={isArabic ? `اختيار صورة جاهزة ${i + 1}` : `Choose preset photo ${i + 1}`}
                  className={`w-11 h-11 rounded-xl overflow-hidden border-2 transition-all ${
                    avatarUrl === p ? 'border-brand-blue-dark scale-105' : 'border-transparent opacity-70'
                  }`}
                >
                  <img src={p} alt="" width={200} height={200} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-red-50/60 border border-red-300/40 text-red-800 text-xs flex items-start gap-2">
            <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {saved && (
          <div role="status" className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-300/40 text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
            <span>{isArabic ? 'تم حفظ بياناتك بنجاح!' : 'Your details were saved successfully!'}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="settings-name" className="block text-xs font-semibold text-slate-600 mb-1.5">
              {isArabic ? 'الاسم بالكامل' : 'Full name'}
            </label>
            <div className="relative">
              <User aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3.5 left-3.5 rtl:left-auto rtl:right-3.5" />
              <input
                id="settings-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-surface border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm pl-10 rtl:pl-4 rtl:pr-10"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="settings-email" className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'البريد الإلكتروني' : 'Email'}
              </label>
              <div className="relative">
                <Mail aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3.5 left-3.5 rtl:left-auto rtl:right-3.5" />
                <input
                  id="settings-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-surface border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm pl-10 rtl:pl-4 rtl:pr-10"
                  dir="ltr"
                />
              </div>
            </div>

            <div>
              <label htmlFor="settings-phone" className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'رقم التليفون' : 'Phone number'}
              </label>
              <div className="relative">
                <Phone aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3.5 left-3.5 rtl:left-auto rtl:right-3.5" />
                <input
                  id="settings-phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="w-full px-4 py-3 rounded-xl bg-surface border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm pl-10 rtl:pl-4 rtl:pr-10 font-mono"
                  dir="ltr"
                />
              </div>
            </div>
          </div>

          <div>
            <p id="settings-gender-label" className="block text-xs font-semibold text-slate-600 mb-1.5">
              {isArabic ? 'الجنس' : 'Gender'}
            </p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="settings-gender-label">
              {([
                { v: 'male', ar: 'ذكر', en: 'Male' },
                { v: 'female', ar: 'أنثى', en: 'Female' }
              ] as { v: Gender; ar: string; en: string }[]).map(g => (
                <button
                  key={g.v}
                  type="button"
                  aria-pressed={gender === g.v}
                  onClick={() => setGender(g.v)}
                  className={`min-h-[44px] py-3 rounded-xl text-sm font-bold border transition-colors ${
                    gender === g.v
                      ? 'bg-brand-blue/20 text-brand-blue-dark border-brand-blue/50'
                      : 'bg-surface text-slate-500 border-slate-200'
                  }`}
                >
                  {isArabic ? g.ar : g.en}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="settings-stage" className="block text-xs font-semibold text-slate-600 mb-1.5">
              {isArabic ? 'المرحلة الدراسية' : 'Academic stage'}
            </label>
            <div className="relative">
              <GraduationCap aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3.5 left-3.5 rtl:left-auto rtl:right-3.5 pointer-events-none" />
              <select
                id="settings-stage"
                value={stageId}
                onChange={(e) => handleStageChange(e.target.value)}
                className="w-full appearance-none px-4 py-3 rounded-xl bg-surface border border-slate-300 text-slate-900 text-sm pl-10 rtl:pl-4 rtl:pr-10"
              >
                {ACADEMIC_STAGES.map(s => (
                  <option key={s.id} value={s.id}>
                    {isArabic ? s.labelAr : s.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* ===== المسار الدراسي ===== */}
          <div className="pt-4 border-t border-slate-200">
            <PathQuestions stageId={stageId} value={path} onChange={setPath} isArabic={isArabic} />
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="sm:flex-1 py-3.5 rounded-xl bg-slate-100 hover:bg-slate-300 text-slate-700 text-sm font-bold flex items-center justify-center gap-2"
              >
                <X aria-hidden="true" className="w-4 h-4" />
                {isArabic ? 'إلغاء' : 'Cancel'}
              </button>
            )}
            <button
              type="submit"
              className="sm:flex-[2] py-3.5 rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-sm font-bold flex items-center justify-center gap-2 "
            >
              <Save aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'حفظ التعديلات' : 'Save changes'}
            </button>
          </div>
        </form>

      </div>

      <ReminderSettings student={student} isArabic={isArabic} onSave={onSave} />

      {/* بياناتي: نسخة تنزّل على جهاز الطالب بس — ثقة وشفافية */}
      <div className="panel rounded-3xl border border-slate-200 p-5 sm:p-7 space-y-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30">
            <Download aria-hidden="true" className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{isArabic ? 'بياناتي' : 'My data'}</h2>
            <p className="text-[11px] text-slate-500">
              {isArabic
                ? 'نزّل نسخة من بياناتك المحفوظة: ملفك وخطتك وجلساتك ونتائج اختباراتك وملاحظاتك على الدروس'
                : 'Download a copy of your saved data: profile, plan, sessions, quiz results and your lesson notes'}
            </p>
          </div>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          {isArabic
            ? 'الملف بيتبني وينزّل على جهازك بس، مش بيتبعت لأي حد. ومش شامل الرقم القومي ولا كلمة المرور ولا أكواد التفعيل ولا بيانات الأجهزة ولا رقم تليفون ولي الأمر.'
            : 'The file is built and downloaded on your device only: it is not sent anywhere. It excludes your national ID, password, activation codes, device data and your guardian’s phone.'}
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              downloadTextFile(
                exportFilenames(now).json,
                JSON.stringify(buildStudentDataExport(student, now), null, 2),
                'application/json'
              );
            }}
            className="sm:flex-1 py-3 rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-colors"
          >
            <FileJson aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'نزّل بياناتي (JSON)' : 'Download my data (JSON)'}
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              downloadTextFile(
                exportFilenames(now).summary,
                buildArabicSummary(buildStudentDataExport(student, now)),
                'text/plain;charset=utf-8'
              );
            }}
            className="sm:flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-300 text-slate-700 text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-colors"
          >
            <FileText aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'نزّل ملخص عربي' : 'Download Arabic summary'}
          </button>
        </div>
      </div>

      {/* دعوة ولي الأمر — بتظهر لباقة «بطل» بعد ما الطالب يعملها، عشان الكود
          ما يضيعش ويقدر يبعته تاني أو يعمل كود جديد */}
      {student.parentInvite?.code && (
        <ParentInviteCard
          student={student}
          isArabic={isArabic}
          onUpdated={invite => onSave({ ...student, parentInvite: invite })}
        />
      )}

      {/* Account meta */}
      <div className="panel rounded-2xl border border-slate-200 p-4 text-[11px] text-slate-500 space-y-1.5">
        <div className="flex justify-between gap-3">
          <span>{isArabic ? 'كود الطالب' : 'Student ID'}</span>
          <span className="font-mono text-slate-600 min-w-0 break-all text-end">{student.studentId}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span>{isArabic ? 'الباقة' : 'Plan'}</span>
          <span className="font-bold text-brand-blue-dark">{student.subscriptionPlan}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span>{isArabic ? 'تاريخ الانتهاء' : 'Expires'}</span>
          <span className="font-mono text-slate-600">
            {student.subscriptionExpiryDate ? new Date(student.subscriptionExpiryDate).toLocaleDateString() : '—'}
          </span>
        </div>
      </div>
    </div>
  );
};

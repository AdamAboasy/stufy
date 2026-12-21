import React, { useMemo, useState } from 'react';
import { ClipboardCopy, Download } from 'lucide-react';
import type { MistakeEntry, QuizResult, StudySession } from '../types';
import {
  buildGuardianDigest,
  guardianDigestShareText,
  type GuardianDigestAudience
} from '../lib/guardianDigest';
import { whatsappShareUrl } from '../lib/parentAccount';

/**
 * «ملخص الأسبوع»: معاينة نصية بنفس كلام المشاركة بالحرف، من أرقام
 * الطالب الحقيقية. النسخ والتنزيل والواتساب بيد المستخدم دايمًا:
 * الواتساب بيفتح النص جاهز من غير رقم وهو اللي يختار يبعته لمين،
 * ومفيش أي إرسال تلقائي. قاعدة الجمهور في guardianDigest.ts: الكارت
 * ما بيظهرش أصلًا للجمهور الغلط، وشكل البيانات نفسه فاضي عنده.
 */

interface GuardianDigestCardProps {
  sessions: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  mistakeNotebook?: MistakeEntry[] | null;
  today: string;
  isArabic: boolean;
  daysOff?: number[];
  planStartDate?: string | null;
  /** مين اللي بيقرا الملخص من الشاشة دي */
  audience: GuardianDigestAudience;
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ */
  guardianReportingInPlan: boolean;
  studentName?: string;
  stageLabel?: string;
}

export const GuardianDigestCard: React.FC<GuardianDigestCardProps> = ({
  sessions,
  quizResults,
  mistakeNotebook,
  today,
  isArabic,
  daysOff = [],
  planStartDate,
  audience,
  guardianReportingInPlan,
  studentName,
  stageLabel
}) => {
  const digest = useMemo(
    () =>
      buildGuardianDigest({
        sessions,
        quizResults,
        mistakeNotebook,
        today,
        daysOff,
        planStartDate,
        audience,
        guardianReportingInPlan,
        studentName,
        stageLabel
      }),
    [
      sessions,
      quizResults,
      mistakeNotebook,
      today,
      daysOff,
      planStartDate,
      audience,
      guardianReportingInPlan,
      studentName,
      stageLabel
    ]
  );
  const shareText = useMemo(
    () => guardianDigestShareText(digest, isArabic),
    [digest, isArabic]
  );
  const [notice, setNotice] = useState('');

  // الجمهور الغلط ما يشوفش الكارت أصلًا، زي كارت الإنذار ونقاط الضعف
  if (digest.status === 'not-allowed') return null;

  const fileName = `ssp-weekly-digest-${digest.weekStart || today}.txt`;

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setNotice(isArabic ? 'الملخص اتنسخ. الصقه في أي مكان تحبه.' : 'The digest was copied. Paste it wherever you like.');
    } catch {
      setNotice(
        isArabic
          ? 'النسخ ما اشتغلش على الجهاز ده. نزّل الملخص كملف بدل كده.'
          : 'Copy did not work on this device. Download the digest as a file instead.'
      );
    }
  };

  const onDownload = () => {
    const url = URL.createObjectURL(new Blob([shareText + '\n'], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(isArabic ? 'الملخص نزل على جهازك كملف نصي.' : 'The digest was downloaded to your device as a text file.');
  };

  const emptyText =
    digest.status === 'no-plan'
      ? isArabic
        ? 'لسه مفيش خطة مذاكرة، فمفيش ملخص أسبوعي دلوقتي. أول ما الخطة تتبني والجلسات تبدأ، الملخص هيظهر هنا بأرقام حقيقية.'
        : 'No study plan yet, so there is no weekly digest right now. Once the plan is built and sessions start, the digest will appear here with real numbers.'
      : isArabic
        ? 'لسه مفيش نشاط متسجل الأسبوع ده، فمفيش ملخص يتشارك دلوقتي. أول جلسة أو اختبار هيملا الملخص هنا.'
        : 'No recorded activity this week yet, so there is no digest to share right now. The first session or quiz will fill the digest here.';

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-5 space-y-3"
      aria-labelledby="guardian-digest-title"
    >
      <div>
        <h3 id="guardian-digest-title" className="text-sm font-bold text-slate-900">
          {isArabic ? 'ملخص الأسبوع' : 'Weekly digest'}
        </h3>
        <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
          {digest.status === 'ready'
            ? audience === 'guardian'
              ? isArabic
                ? 'معاينة أسبوع ابنك من خطته واختباراته، بنفس النص اللي هيتشارك. انسخه أو نزّله أو ابعته واتساب، وإنت اللي تختار يروح لمين.'
                : "A preview of your child's week from his plan and quizzes, in the exact text that gets shared. Copy, download, or send it on WhatsApp; you choose who receives it."
              : isArabic
                ? 'معاينة أسبوعك من خطتك واختباراتك، بنفس النص اللي هيتشارك. انسخه أو نزّله أو ابعته واتساب، وإنت اللي تختار يروح لمين.'
                : 'A preview of your week from your plan and quizzes, in the exact text that gets shared. Copy, download, or send it on WhatsApp; you choose who receives it.'
            : emptyText}
        </p>
      </div>

      {digest.status === 'ready' && (
        <>
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
            <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
              {shareText}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onCopy}
              aria-label={isArabic ? 'انسخ نص ملخص الأسبوع' : 'Copy the weekly digest text'}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold flex items-center gap-2"
            >
              <ClipboardCopy aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'انسخ الملخص' : 'Copy digest'}
            </button>
            <a
              href={whatsappShareUrl(shareText)}
              target="_blank"
              rel="noreferrer"
              aria-label={isArabic ? 'ابعت ملخص الأسبوع واتساب كنص' : 'Send the weekly digest on WhatsApp as text'}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2"
            >
              {isArabic ? 'ابعتها واتساب' : 'Send on WhatsApp'}
            </a>
            <button
              type="button"
              onClick={onDownload}
              aria-label={isArabic ? 'نزّل ملخص الأسبوع كملف نصي' : 'Download the weekly digest as a text file'}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2"
            >
              <Download aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
              {isArabic ? 'نزّل ملف نصي' : 'Download text file'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {isArabic
              ? 'الواتساب بيفتح النص جاهز من غير رقم، وإنت اللي تختار تبعته لمين. مفيش حاجة بتتبعت من التطبيق لوحدها.'
              : 'WhatsApp opens the text ready-made with no number; you choose who receives it. Nothing is sent by the app on its own.'}
          </p>
          {notice && (
            <p role="status" className="text-[11px] font-semibold text-slate-600">
              {notice}
            </p>
          )}
        </>
      )}
    </section>
  );
};

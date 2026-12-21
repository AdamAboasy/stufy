import React, { useState } from 'react';
import { CheckCircle2, Circle, Copy, Share2, Users } from 'lucide-react';
import type { QuizResult, StudySession } from '../../types';
import {
  STUDY_BUDDY_CHECKIN_EVENT,
  STUDY_BUDDY_NAME_MAX,
  buildStudyBuddySummary,
  cleanBuddyName,
  emptyStudyBuddyState,
  parseStudyBuddyState,
  serializeStudyBuddyState,
  studyBuddyCheckInText,
  studyBuddyStorageKey,
  studyBuddyWhatsAppUrl,
  toggleBuddyCheckIn,
  withBuddyName,
  type StudyBuddyState,
  type StudyBuddySummary
} from '../../lib/studyBuddy';

/** «يوم واحد / يومين / ٣ أيام / ١١ يوم» لعدد أيام السلسلة */
const daysPhraseAr = (n: number): string =>
  n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;

const readState = (studentId: string | undefined): StudyBuddyState => {
  const key = studyBuddyStorageKey(studentId);
  if (!key) return emptyStudyBuddyState();
  try {
    return parseStudyBuddyState(window.localStorage.getItem(key));
  } catch {
    return emptyStudyBuddyState();
  }
};

/** بيحفظ على الجهاز بس، وبيرجع نجح ولا التخزين مقفول على الجهاز ده */
const writeState = (studentId: string | undefined, state: StudyBuddyState): boolean => {
  const key = studyBuddyStorageKey(studentId);
  if (!key) return false;
  try {
    window.localStorage.setItem(key, serializeStudyBuddyState(state));
    return true;
  } catch {
    return false;
  }
};

const statusSentence = (summary: StudyBuddySummary, buddyName: string, ar: boolean): string => {
  const buddy = buddyName || (ar ? 'رفيقك' : 'your buddy');
  switch (summary.status) {
    case 'no-plan':
      return ar
        ? 'اعمل خطتك الأول، وبعدها تقدر تبعت لرفيقك تشيك-إن يومي من جلساتك الحقيقية وتعدّوا سلسلة مع بعض.'
        : 'Build your plan first, then you can send your buddy a daily check-in from your real sessions and count a streak together.';
    case 'both-done':
      return ar
        ? `النهاردة اتحسب ليك ولـ${buddy} مع بعض. كمّلوا كده بكرة.`
        : `Today counts for you and ${buddy} together. Keep it going tomorrow.`;
    case 'rest-day':
      return ar
        ? 'النهاردة يوم راحة في خطتك، فاليوم مش هيكسر سلسلتكم لو ما ذاكرتوش فيه.'
        : 'Today is a rest day in your plan, so it will not break your streak if neither of you studies.';
    case 'empty-day':
      return ar
        ? 'مفيش جلسات مجدولة النهاردة في خطتك، فمفيش تشيك-إن مذاكرة يتبعت من جلسات النهاردة.'
        : 'No sessions are scheduled today in your plan, so there is no study check-in to send from today.';
    case 'waiting-buddy':
      return ar
        ? `إنت خلّصت جلسة النهاردة. لما ${buddy} يبعتلك تشيك-إنه، علّم هنا عشان اليوم يتحسب ليكم.`
        : `You finished a session today. When ${buddy} sends you their check-in, mark it here so the day counts for both of you.`;
    case 'waiting-you':
      return ar
        ? `${buddy} بعت تشيك-إنه وعلّمت عليه. فاضل تخلّص جلسة النهاردة عشان اليوم يتحسب ليكم.`
        : `${buddy} checked in and you marked it. Finish a session today so the day counts for both of you.`;
    default:
      return ar
        ? 'ابعت تشيك-إنك لرفيقك من النص الجاهز تحت، ولما يرد عليك علّم تشيك-إنه هنا.'
        : 'Send your check-in to your buddy from the ready text below, and mark their check-in here when they reply.';
  }
};

/**
 * كارت رفيق المذاكرة على شاشة النهارده.
 * من غير باك إند ولا حساب رفيق: الاسم وتشيك-إن الرفيق على الجهاز ده
 * بس لكل طالب، والطالب بيبعت النص بنفسه وبيعلّم رد رفيقه يدويًا.
 * أرقام النص من جلسات واختبارات النهاردة الحقيقية، ودرجة الاختبار
 * ما بتظهرش فيه لما تقارير ولي الأمر مشمولة في باقة الطالب.
 */
export const StudyBuddyCard: React.FC<{
  /** عشان حالة الرفيق ما تتخلطش بين طلبة على نفس الجهاز */
  studentId?: string;
  /** جلسات الخطة، أو null لو لسه مفيش خطة */
  sessions: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  today: string;
  isArabic: boolean;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[];
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ الدرجة بره النص وقتها */
  guardianReportingInPlan?: boolean;
}> = ({
  studentId,
  sessions,
  quizResults,
  today,
  isArabic,
  daysOff = [],
  guardianReportingInPlan = false
}) => {
  const [state, setState] = useState<StudyBuddyState>(() => readState(studentId));
  const [nameDraft, setNameDraft] = useState(() => readState(studentId).buddyName);
  const [notice, setNotice] = useState('');

  // طالب تاني على نفس الجهاز: الحالة بتتبدل في نفس الـrender، مش في
  // effect بعده، عشان رفيق الطالب اللي قبله ما يبانش ولو للحظة
  const [stateStudentId, setStateStudentId] = useState(studentId);
  if (stateStudentId !== studentId) {
    const next = readState(studentId);
    setStateStudentId(studentId);
    setState(next);
    setNameDraft(next.buddyName);
    setNotice('');
  }

  const summary = buildStudyBuddySummary({
    sessions,
    quizResults,
    today,
    daysOff,
    state,
    guardianReportingInPlan
  });
  const shareText = studyBuddyCheckInText(summary, {
    isArabic,
    buddyName: state.buddyName
  });
  const buddyLabel = state.buddyName || (isArabic ? 'رفيقي' : 'My buddy');

  const persist = (next: StudyBuddyState, savedNotice: string) => {
    setState(next);
    const saved = writeState(studentId, next);
    setNotice(
      saved
        ? savedNotice
        : isArabic
          ? 'التخزين على الجهاز مش متاح دلوقتي، فالتغيير ده هيعيش لحد ما تقفل الصفحة بس.'
          : 'Storage on this device is unavailable right now, so this change only lives until you close the page.'
    );
  };

  const onSaveName = () => {
    const next = withBuddyName(state, nameDraft);
    setNameDraft(next.buddyName);
    persist(
      next,
      next.buddyName
        ? isArabic
          ? `اسم ${next.buddyName} اتحفظ على الجهاز ده بس.`
          : `${next.buddyName}'s name is saved on this device only.`
        : isArabic
          ? 'اسم الرفيق اتشال من الجهاز ده.'
          : 'The buddy name was removed from this device.'
    );
  };

  const onToggleBuddyToday = () => {
    const wasChecked = summary.buddyCheckedToday;
    persist(
      toggleBuddyCheckIn(state, today, today),
      wasChecked
        ? isArabic
          ? 'تشيك-إن رفيقك النهاردة اتشال من الجهاز ده.'
          : "Your buddy's check-in for today was removed from this device."
        : isArabic
          ? 'تشيك-إن رفيقك النهاردة اتعلّم على الجهاز ده.'
          : "Your buddy's check-in for today is marked on this device."
    );
    // شارة تاب الرفيق بره الكارت: بنبلّغ الشاشة المضيفة فورًا عشان
    // الشارة تتشال أول ما يتعلم وترجع لو اتشال، حتى لو التخزين المحلي
    // مش متاح والحالة عايشة في الكارت بس
    window.dispatchEvent(
      new CustomEvent(STUDY_BUDDY_CHECKIN_EVENT, {
        detail: { studentId, today, checked: !wasChecked }
      })
    );
  };

  const onCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(shareText);
      setNotice(
        isArabic
          ? 'نص التشيك-إن اتنسخ. الصقه لرفيقك في المكان اللي تختاره.'
          : 'Check-in text copied. Paste it to your buddy wherever you choose.'
      );
    } catch {
      setNotice(
        isArabic
          ? 'النسخ ما اشتغلش على جهازك. جرّب زرار واتساب، النص بيفتح جاهز هناك.'
          : 'Copy did not work on your device. Try the WhatsApp button, the text opens ready there.'
      );
    }
  };

  const todayRows = [
    {
      done: summary.ownDoneToday,
      label: isArabic
        ? summary.ownDoneToday
          ? 'إنت خلّصت جلسة النهاردة'
          : 'إنت لسه ما خلّصتش جلسة النهاردة'
        : summary.ownDoneToday
          ? 'You finished a session today'
          : 'You have not finished a session today yet'
    },
    {
      done: summary.buddyCheckedToday,
      label: isArabic
        ? summary.buddyCheckedToday
          ? `${buddyLabel} بعت تشيك-إنه وعلّمت عليه`
          : `${buddyLabel} لسه ما علّمتش تشيك-إنه النهاردة`
        : summary.buddyCheckedToday
          ? `${buddyLabel} checked in and you marked it`
          : `You have not marked ${buddyLabel}'s check-in today yet`
    }
  ];

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="study-buddy-title"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
          <Users aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="study-buddy-title" className="text-sm font-bold text-slate-900">
              {isArabic ? 'رفيق مذاكرة' : 'Study buddy'}
            </h2>
            {summary.hasPlan && summary.buddyStreak > 0 && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                {isArabic
                  ? `سلسلتكم مع بعض: ${daysPhraseAr(summary.buddyStreak)}`
                  : `Your streak together: ${summary.buddyStreak} day${summary.buddyStreak === 1 ? '' : 's'}`}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {statusSentence(summary, state.buddyName, isArabic)}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="study-buddy-name" className="block text-xs font-bold text-slate-700">
          {isArabic ? 'اسم رفيقك (اختياري، على الجهاز ده بس)' : "Your buddy's name (optional, on this device only)"}
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="study-buddy-name"
            type="text"
            value={nameDraft}
            maxLength={STUDY_BUDDY_NAME_MAX}
            autoComplete="off"
            placeholder={isArabic ? 'مثال: كريم' : 'For example: Karim'}
            onChange={event => setNameDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') onSaveName();
            }}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800"
          />
          <button
            type="button"
            onClick={onSaveName}
            aria-label={isArabic ? 'احفظ اسم رفيق المذاكرة على الجهاز ده' : 'Save the study buddy name on this device'}
            className="min-h-[44px] rounded-xl bg-brand-blue px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-blue-dark"
          >
            {isArabic ? 'احفظ الاسم' : 'Save name'}
          </button>
          {state.buddyName && cleanBuddyName(nameDraft) === state.buddyName && (
            <button
              type="button"
              onClick={() => {
                setNameDraft('');
                persist(
                  withBuddyName(state, ''),
                  isArabic
                    ? 'اسم الرفيق اتشال من الجهاز ده.'
                    : 'The buddy name was removed from this device.'
                );
              }}
              aria-label={isArabic ? 'شيل اسم رفيق المذاكرة من الجهاز ده' : 'Remove the study buddy name from this device'}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700"
            >
              {isArabic ? 'شيل الاسم' : 'Remove name'}
            </button>
          )}
        </div>
      </div>

      {summary.hasPlan && (
        <>
          <ul className="space-y-1.5">
            {todayRows.map(row => (
              <li key={row.label} className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                {row.done ? (
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Circle aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                )}
                <span>{row.label}</span>
              </li>
            ))}
          </ul>

          <p className="text-[11px] leading-relaxed text-slate-500">
            {summary.totalBothDays === 0
              ? isArabic
                ? 'لسه مفيش يوم اتحسب ليكم مع بعض. اليوم بيتحسب لما تخلّص جلسة ورفيقك يبعت تشيك-إنه في نفس اليوم.'
                : 'No day has counted for both of you yet. A day counts when you finish a session and your buddy checks in on the same day.'
              : summary.buddyStreakAtRisk
                ? isArabic
                  ? `سلسلتكم ${daysPhraseAr(summary.buddyStreak)}، والنهاردة لسه ما كملش. جلسة منك وتشيك-إن من رفيقك ويومكم يتحسب.`
                  : `Your streak together is ${summary.buddyStreak} day${summary.buddyStreak === 1 ? '' : 's'}, and today is not complete yet. A session from you and a check-in from your buddy and the day counts.`
                : isArabic
                  ? `أيام اتحسبت ليكم مع بعض لحد دلوقتي: ${summary.totalBothDays}.`
                  : `Days that have counted for both of you so far: ${summary.totalBothDays}.`}
          </p>

          <button
            type="button"
            onClick={onToggleBuddyToday}
            aria-pressed={summary.buddyCheckedToday}
            aria-label={
              isArabic
                ? summary.buddyCheckedToday
                  ? 'شيل تعليم تشيك-إن رفيقك النهاردة'
                  : 'علّم إن رفيقك بعت تشيك-إنه النهاردة'
                : summary.buddyCheckedToday
                  ? "Remove today's buddy check-in mark"
                  : 'Mark that your buddy sent their check-in today'
            }
            className={`min-h-[44px] w-full rounded-xl px-4 py-2.5 text-xs font-bold ${
              summary.buddyCheckedToday
                ? 'border border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'bg-brand-blue text-white hover:bg-brand-blue-dark'
            }`}
          >
            {isArabic
              ? summary.buddyCheckedToday
                ? `${buddyLabel} بعت تشيك-إنه النهاردة. اضغط للشيل لو علّمت بالغلط`
                : `${buddyLabel} بعتلي إنه ذاكر النهاردة`
              : summary.buddyCheckedToday
                ? `${buddyLabel} checked in today. Tap to remove if marked by mistake`
                : `${buddyLabel} told me they studied today`}
          </button>

          {summary.canShare && (
            <>
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-700">
                  {isArabic ? 'نص تشيك-إنك النهاردة، راجعه قبل ما تبعته' : "Your check-in text for today, review it before sending"}
                </p>
                <p
                  aria-label={isArabic ? 'معاينة نص تشيك-إن رفيق المذاكرة' : 'Study buddy check-in text preview'}
                  className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-700"
                >
                  {shareText}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={studyBuddyWhatsAppUrl(shareText)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={isArabic ? 'ابعت تشيك-إن رفيق المذاكرة على واتساب' : 'Send the study buddy check-in on WhatsApp'}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  <Share2 aria-hidden="true" className="h-4 w-4" />
                  {isArabic ? 'ابعتها واتساب' : 'Send on WhatsApp'}
                </a>
                <button
                  type="button"
                  onClick={onCopy}
                  aria-label={isArabic ? 'انسخ نص تشيك-إن رفيق المذاكرة' : 'Copy the study buddy check-in text'}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700"
                >
                  <Copy aria-hidden="true" className="h-4 w-4 text-brand-blue-dark" />
                  {isArabic ? 'انسخ النص' : 'Copy text'}
                </button>
              </div>
            </>
          )}
        </>
      )}

      <p className="border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500">
        {isArabic
          ? 'بصراحة: ده يدوي ومحلي. اسم رفيقك وتشيك-إنه بيتحفظوا على الجهاز ده بس، ومش بيتزامنوا مع حساب رفيقك ولا بيتبعتوا لحد. إنت اللي بتختار تبعت الرسالة لمين في واتساب، وإنت اللي بتعلّم هنا لما يرد عليك. التطبيق ما بيبعتش رسائل لوحده ومش بيطلب وصول لجهات اتصالك.'
          : 'Honestly: this is manual and local. Your buddy name and check-ins are saved on this device only, never synced with your buddy account or sent anywhere. You choose who receives the message in WhatsApp, and you mark it here when they reply. The app never sends messages by itself and does not ask for your contacts.'}
      </p>
      {notice && (
        <p role="status" className="text-[11px] font-semibold text-slate-600">
          {notice}
        </p>
      )}
    </section>
  );
};

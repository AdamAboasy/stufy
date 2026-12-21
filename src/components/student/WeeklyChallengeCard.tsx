import React, { useState } from 'react';
import { CalendarCheck2, CheckCircle2, Copy, Share2 } from 'lucide-react';
import type { QuizResult, StudySession } from '../../types';
import {
  buildWeeklyChallenge,
  weeklyChallengeShareText,
  weeklyGoalLabel,
  weeklyLevelLabel,
  type WeeklyChallenge
} from '../../lib/weeklyChallenge';

/** «يوم واحد / يومين / ٣ أيام / ١١ يوم» لعدد الأيام الفاضلة */
const daysPhraseAr = (n: number): string =>
  n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;

const statusSentence = (challenge: WeeklyChallenge, ar: boolean): string => {
  if (challenge.status === 'no-plan') {
    return ar
      ? 'اعمل خطتك الأول، وبعدها هيظهر لك تحدي أسبوعي من جلساتك نفسها، من السبت للجمعة.'
      : 'Build your plan first, then a weekly challenge from your own sessions will appear here, Saturday to Friday.';
  }
  if (challenge.status === 'empty-week') {
    return ar
      ? 'مفيش جلسات في خطتك الأسبوع ده، فمفيش تحدي الأسبوع ده. التحدي الجاي بيبدأ السبت من خطتك.'
      : 'No sessions in your plan this week, so there is no challenge this week. The next one starts Saturday from your plan.';
  }
  if (challenge.completed) {
    return ar
      ? 'خلّصت كل أهداف تحدي الأسبوع. برافو عليك، ولو حابب شارك نتيجتك بنفسك.'
      : 'Every weekly challenge goal is done. Well done, and share your result yourself if you like.';
  }
  const left = ar
    ? challenge.daysLeft === 1
      ? 'النهارده آخر يوم في التحدي.'
      : `فاضل ${daysPhraseAr(challenge.daysLeft)} على نهاية التحدي، شامل النهارده.`
    : challenge.daysLeft === 1
      ? 'Today is the last day of the challenge.'
      : `${challenge.daysLeft} days left in the challenge, including today.`;
  const rest = challenge.isRestToday
    ? ar
      ? ' النهارده يوم راحة في خطتك، والتحدي مش بيطلب منك مذاكرة فيه.'
      : ' Today is a rest day in your plan, and the challenge does not ask you to study on it.'
    : '';
  return `${left}${rest}`;
};

/**
 * كارت تحدي الأسبوع على شاشة النهارده.
 * الأهداف من خطة الطالب والتقدم من إتمامه الفعلي بس، من غير درجات
 * اختبار ولا نسب ضعف، فالكارت ونص مشاركته آمنين سواء تقارير ولي
 * الأمر في باقة الطالب أو لا. المشاركة والنسخ بيحصلوا بضغطة الطالب
 * بس، ومفيش حاجة بتتبعت من نفسها.
 */
export const WeeklyChallengeCard: React.FC<{
  /** جلسات الخطة، أو null لو لسه مفيش خطة */
  sessions: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  today: string;
  isArabic: boolean;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[];
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ الأرقام واحدة في الحالتين */
  guardianReportingInPlan?: boolean;
}> = ({ sessions, quizResults, today, isArabic, daysOff = [], guardianReportingInPlan = false }) => {
  const challenge = buildWeeklyChallenge({
    sessions,
    quizResults,
    today,
    daysOff,
    guardianReportingInPlan
  });
  const shareText = weeklyChallengeShareText(challenge, isArabic);
  const [notice, setNotice] = useState('');
  const [canShare] = useState(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  );
  const hasChallenge = challenge.goals.length > 0;
  const sessionsCapped = challenge.goals[0]?.capped ?? false;

  const onShare = async () => {
    try {
      await navigator.share({
        title: isArabic ? 'تحدي الأسبوع' : 'Weekly challenge',
        text: shareText
      });
    } catch {
      // الطالب لغى المشاركة من نافذة النظام، مفيش حاجة تتعمل
    }
  };

  const onCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(shareText);
      setNotice(
        isArabic
          ? 'نص التحدي اتنسخ. الصقه في المكان اللي تختاره.'
          : 'Challenge text copied. Paste it wherever you choose.'
      );
    } catch {
      setNotice(
        isArabic
          ? 'النسخ ما اشتغلش على جهازك. جرّب زرار المشاركة لو ظاهر.'
          : 'Copy did not work on your device. Try the share button if it is shown.'
      );
    }
  };

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="weekly-challenge-title"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
          <CalendarCheck2 aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="weekly-challenge-title" className="text-sm font-bold text-slate-900">
              {isArabic ? 'تحدي الأسبوع' : 'Weekly challenge'}
            </h2>
            {hasChallenge && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  challenge.level === 'gold'
                    ? 'bg-emerald-100 text-emerald-900'
                    : challenge.level === 'none'
                      ? 'bg-slate-100 text-slate-600'
                      : 'bg-brand-blue/10 text-brand-blue-dark'
                }`}
              >
                {isArabic
                  ? `المستوى: ${weeklyLevelLabel(challenge.level, true)}`
                  : `Level: ${weeklyLevelLabel(challenge.level, false)}`}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {statusSentence(challenge, isArabic)}
          </p>
        </div>
        {challenge.completed && (
          <CheckCircle2 aria-hidden="true" className="w-5 h-5 shrink-0 text-emerald-600" />
        )}
      </div>

      {hasChallenge && (
        <>
          <ul className="space-y-2.5">
            {challenge.goals.map(goal => (
              <li key={goal.kind}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    {weeklyGoalLabel(goal.kind, isArabic)}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {isArabic
                      ? `${goal.current} من ${goal.target} · ${goal.percent}٪`
                      : `${goal.current} of ${goal.target} · ${goal.percent}%`}
                  </span>
                </div>
                <div
                  className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden"
                  role="progressbar"
                  aria-label={weeklyGoalLabel(goal.kind, isArabic)}
                  aria-valuemin={0}
                  aria-valuemax={goal.target}
                  aria-valuenow={goal.current}
                  aria-valuetext={
                    isArabic
                      ? `${goal.current} من ${goal.target}`
                      : `${goal.current} of ${goal.target}`
                  }
                >
                  <div
                    className={`h-full rounded-full ${goal.done ? 'bg-emerald-500' : 'bg-brand-blue'}`}
                    style={{ width: `${goal.percent}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>

          <p className="text-[11px] leading-relaxed text-slate-500">
            {challenge.nextLevel
              ? isArabic
                ? `${challenge.percent}٪ من أهداف الأسبوع. المستوى ${weeklyLevelLabel(challenge.nextLevel.level, true)} بيبدأ من ${challenge.nextLevel.atPercent}٪.`
                : `${challenge.percent}% of the week goals. ${weeklyLevelLabel(challenge.nextLevel.level, false)} starts at ${challenge.nextLevel.atPercent}%.`
              : isArabic
                ? `${challenge.percent}٪ من أهداف الأسبوع، ووصلت للمستوى الذهبي.`
                : `${challenge.percent}% of the week goals, and you reached Gold.`}
            {challenge.streakDays > 0 &&
              (isArabic
                ? ` سلسلة مذاكرتك ${daysPhraseAr(challenge.streakDays)}.`
                : ` Your study streak is ${challenge.streakDays} day${challenge.streakDays === 1 ? '' : 's'}.`)}
          </p>

          {sessionsCapped && (
            <p className="text-[11px] leading-relaxed text-slate-500">
              {isArabic
                ? `خطتك الأسبوع ده فيها ${challenge.plannedSessions} جلسة، وهدف التحدي محصور في ${challenge.goals[0].target} عشان يفضل قابل للتحقيق. باقي جلساتك في خطتك زي ما هي.`
                : `Your plan has ${challenge.plannedSessions} sessions this week, and the challenge goal is capped at ${challenge.goals[0].target} so it stays reachable. The rest of your plan is unchanged.`}
            </p>
          )}
        </>
      )}

      {challenge.previousWeek && (
        <p className="border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500">
          {isArabic
            ? `الأسبوع اللي فات: ${challenge.previousWeek.percent}٪، المستوى ${weeklyLevelLabel(challenge.previousWeek.level, true)}، وخلّصت ${challenge.previousWeek.sessionsDone} من ${challenge.previousWeek.sessionsTarget} جلسة.`
            : `Last week: ${challenge.previousWeek.percent}%, ${weeklyLevelLabel(challenge.previousWeek.level, false)}, and you finished ${challenge.previousWeek.sessionsDone} of ${challenge.previousWeek.sessionsTarget} sessions.`}
        </p>
      )}

      {hasChallenge && (
        <div className="flex flex-wrap gap-2">
          {canShare && (
            <button
              type="button"
              onClick={onShare}
              aria-label={isArabic ? 'شارك تحدي الأسبوع' : 'Share the weekly challenge'}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-xs font-bold flex items-center gap-2"
            >
              <Share2 aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'شارك التحدي' : 'Share challenge'}
            </button>
          )}
          <button
            type="button"
            onClick={onCopy}
            aria-label={isArabic ? 'انسخ نص تحدي الأسبوع' : 'Copy the weekly challenge text'}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2"
          >
            <Copy aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
            {isArabic ? 'انسخ النص' : 'Copy text'}
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="text-[11px] font-semibold text-slate-600">
          {notice}
        </p>
      )}
    </section>
  );
};

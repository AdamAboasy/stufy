import React from 'react';
import { Award, CheckCircle2, Target } from 'lucide-react';
import type { QuizResult, StudySession } from '../../types';
import { buildDailyQuest, type DailyQuest } from '../../lib/dailyQuest';

/** صيغة العدد بالعربي للجلسات والمراجعات: جلسة، جلستين، ٣ جلسات */
const countPhraseAr = (n: number, one: string, two: string, few: string, many: string): string =>
  n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;

const questSentence = (quest: DailyQuest, ar: boolean): string => {
  if (quest.status === 'no-plan') {
    return ar
      ? 'اعمل خطتك الأول، وبعدها هتظهر لك مهمة صغيرة كل يوم من جلساتك نفسها.'
      : 'Build your plan first, then a small daily quest will come from your own sessions.';
  }
  if (quest.status === 'rest') {
    return ar
      ? 'النهارده يوم راحة في خطتك، فمفيش مهمة. ارتاح، وبكره نكمّل.'
      : 'Today is a rest day in your plan, so there is no quest. Rest, and we continue tomorrow.';
  }
  if (quest.status === 'empty-day') {
    return ar
      ? 'مفيش جلسات متجدولة النهارده، فمفيش مهمة النهارده.'
      : 'No sessions are scheduled today, so there is no quest today.';
  }
  if (quest.completed) {
    return ar
      ? 'خلّصت مهمة النهارده. برافو عليك، كمّل يومك بهدوء.'
      : 'Daily quest done. Well done, carry on with your day.';
  }
  if (quest.kind === 'review') {
    return ar
      ? `خلّص ${countPhraseAr(quest.target, 'مراجعة سريعة واحدة', 'مراجعتين سريعتين', 'مراجعات سريعة', 'مراجعة سريعة')} من اللي معادها النهارده.`
      : `Finish ${quest.target} quick review${quest.target === 1 ? '' : 's'} due today.`;
  }
  if (quest.kind === 'quiz') {
    return ar
      ? 'بعد ما تخلّص جلسة، اعمل الاختبار السريع بتاع درسها. المهمة بتتحسب إنك عملته، مش نتيجته.'
      : 'After finishing a session, take the quick quiz for its lesson. The quest counts doing it, not the result.';
  }
  return ar
    ? `خلّص ${countPhraseAr(quest.target, 'جلسة واحدة', 'جلستين', 'جلسات', 'جلسة')} النهارده من خطتك.`
    : `Finish ${quest.target} session${quest.target === 1 ? '' : 's'} from your plan today.`;
};

/**
 * كارت مهمة اليوم والشارات على شاشة النهارده.
 * الأرقام من جلسات الطالب واختباراته اللي اتعملت بس، من غير درجات ولا
 * نسب ضعف، فالكارت آمن للطالب سواء تقارير ولي الأمر في باقته أو لا.
 * مفيش أزرار هنا: المهمة بتتقدم من جلسات الشاشة نفسها، مش من الكارت.
 */
export const DailyQuestCard: React.FC<{
  /** جلسات الخطة، أو null لو لسه مفيش خطة */
  sessions: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  today: string;
  isArabic: boolean;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[];
}> = ({ sessions, quizResults, today, isArabic, daysOff = [] }) => {
  const { quest, earnedBadges, nextBadge } = buildDailyQuest({
    sessions,
    quizResults,
    today,
    daysOff
  });
  const hasQuest = quest.kind !== null;

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      aria-labelledby="daily-quest-title"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
          <Target aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="daily-quest-title" className="text-sm font-bold text-slate-900">
              {isArabic ? 'مهمة النهاردة' : 'Daily quest'}
            </h2>
            {hasQuest && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  quest.completed ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {quest.completed
                  ? isArabic
                    ? 'خلصت'
                    : 'Done'
                  : isArabic
                    ? 'لسه شغالة'
                    : 'In progress'}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {questSentence(quest, isArabic)}
          </p>
        </div>
        {quest.completed && (
          <CheckCircle2 aria-hidden="true" className="w-5 h-5 shrink-0 text-emerald-600" />
        )}
      </div>

      {hasQuest && (
        <div>
          <div
            className="h-2 rounded-full bg-slate-100 overflow-hidden"
            role="progressbar"
            aria-label={isArabic ? 'تقدم مهمة النهاردة' : 'Daily quest progress'}
            aria-valuemin={0}
            aria-valuemax={quest.target}
            aria-valuenow={quest.current}
            aria-valuetext={
              isArabic
                ? `${quest.current} من ${quest.target}`
                : `${quest.current} of ${quest.target}`
            }
          >
            <div
              className={`h-full rounded-full ${quest.completed ? 'bg-emerald-500' : 'bg-brand-blue'}`}
              style={{ width: `${quest.percent}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {isArabic
              ? `${quest.current} من ${quest.target} · ${quest.percent}٪`
              : `${quest.current} of ${quest.target} · ${quest.percent}%`}
          </p>
        </div>
      )}

      <div className="border-t border-slate-100 pt-3 space-y-2">
        <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
          <Award aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
          {isArabic ? 'شاراتك' : 'Your badges'}
          {earnedBadges.length > 0 && (
            <span className="text-[11px] font-semibold text-slate-500">
              {isArabic ? `(${earnedBadges.length})` : `(${earnedBadges.length})`}
            </span>
          )}
        </h3>
        {earnedBadges.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {earnedBadges.map(badge => (
              <li
                key={badge.id}
                className="rounded-full border border-emerald-300/60 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900"
                title={isArabic ? badge.hintAr : badge.hintEn}
              >
                {isArabic ? badge.labelAr : badge.labelEn}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs leading-relaxed text-slate-500">
            {isArabic
              ? 'لسه ما كسبتش شارات. أول جلسة تخلّصها هتجيب لك أول شارة.'
              : 'No badges yet. Your first finished session earns the first one.'}
          </p>
        )}
        {nextBadge ? (
          <p className="text-[11px] leading-relaxed text-slate-500">
            {isArabic
              ? `الشارة الجاية: ${nextBadge.labelAr}، ${nextBadge.hintAr} (${nextBadge.current} من ${nextBadge.target}).`
              : `Next badge: ${nextBadge.labelEn}. ${nextBadge.hintEn} (${nextBadge.current} of ${nextBadge.target}).`}
          </p>
        ) : (
          <p className="text-[11px] leading-relaxed text-slate-500">
            {isArabic
              ? 'كسبت كل الشارات المتاحة دلوقتي. كمّل على نفس الإيقاع.'
              : 'You have earned every badge available right now. Keep the same rhythm.'}
          </p>
        )}
      </div>
    </section>
  );
};

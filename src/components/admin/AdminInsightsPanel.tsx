import React, { useEffect, useMemo, useState } from 'react';
import { collectionGroup, getDocs, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { loadManifest } from '../../data/questions';
import type { Manifest } from '../../lib/questionIndex';
import { planDisplayName } from '../../lib/plans';
import { subjectLabel } from '../../lib/subjects';
import type { Student } from '../../types';
import {
  inactivityInsights,
  insightFunnel,
  planInsights,
  signupCohorts,
  subjectCoverage,
  teacherReviewInsights,
  type InsightFunnelStep,
  type SignupCohort
} from '../../lib/adminInsights';

interface AdminInsightsPanelProps {
  isArabic: boolean;
  /** نفس قائمة الطلاب اللي لوحة الأدمن محملاها أصلًا، من غير قراءة زيادة */
  students: Student[];
}

const FUNNEL_LABELS: Record<InsightFunnelStep, { ar: string; en: string }> = {
  signed_up: { ar: 'عمل حساب', en: 'Signed up' },
  plan_built: { ar: 'اتبناله خطة', en: 'Plan built' },
  first_session_done: { ar: 'خلّص أول جلسة', en: 'Finished a first session' },
  first_quiz: { ar: 'عمل أول اختبار', en: 'Took a first quiz' },
  active_7d: { ar: 'فتح التطبيق آخر ٧ أيام', en: 'Opened the app in the last 7 days' }
};

const COHORT_LABELS: Record<SignupCohort['key'], { ar: string; en: string }> = {
  last_7d: { ar: 'سجّلوا آخر ٧ أيام', en: 'Signed up in the last 7 days' },
  d8_14: { ar: 'سجّلوا من ٨ لـ١٤ يوم', en: 'Signed up 8 to 14 days ago' },
  d15_21: { ar: 'سجّلوا من ١٥ لـ٢١ يوم', en: 'Signed up 15 to 21 days ago' },
  d22_28: { ar: 'سجّلوا من ٢٢ لـ٢٨ يوم', en: 'Signed up 22 to 28 days ago' },
  older: { ar: 'سجّلوا من أكتر من ٢٨ يوم', en: 'Signed up over 28 days ago' },
  unknown_date: { ar: 'تاريخ التسجيل ناقص', en: 'Registration date missing' }
};

const pct = (value: number | null): string => (value === null ? '—' : `${value}%`);

/** شريط نسبة بسيط: العرض هو النسبة نفسها، والرقم مكتوب جنبه دايمًا */
const Bar: React.FC<{ percent: number | null; tone?: string }> = ({ percent, tone = 'bg-brand-blue' }) => (
  <div
    className="h-2 rounded-full bg-slate-200 overflow-hidden min-w-[64px]"
    role="progressbar"
    aria-valuenow={percent ?? 0}
    aria-valuemin={0}
    aria-valuemax={100}
  >
    <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }} />
  </div>
);

const Section: React.FC<{ title: string; note?: string; children: React.ReactNode }> = ({ title, note, children }) => (
  <div className="rounded-2xl border border-line bg-surface p-3 sm:p-4 space-y-3">
    <div>
      <h3 className="text-sm font-black text-ink">{title}</h3>
      {note && <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{note}</p>}
    </div>
    {children}
  </div>
);

/**
 * رؤى مجمعة للأدمن من بيانات موجودة أصلًا: مستندات الطلاب المحملة في
 * اللوحة، ومانيفست الأسئلة، وصفوف مراجعات المدرسين. أعداد ونسب بس،
 * من غير أسماء ولا وسائل تواصل، ومن غير أي تتبع جديد.
 */
export const AdminInsightsPanel: React.FC<AdminInsightsPanelProps> = ({ isArabic, students }) => {
  const t = (ar: string, en: string) => (isArabic ? ar : en);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [reviews, setReviews] = useState<unknown[] | null>(null);
  const [bankFailed, setBankFailed] = useState(false);
  const [showAllSubjects, setShowAllSubjects] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [loaded, snap] = await Promise.all([
          loadManifest(),
          getDocs(query(collectionGroup(db, 'items')))
        ]);
        if (!live) return;
        setManifest(loaded);
        setReviews(
          snap.docs.map(entry => {
            const data = entry.data() as { bookKey?: string; status?: string; custom?: boolean };
            return { bookKey: data.bookKey, status: data.status, custom: data.custom };
          })
        );
      } catch {
        if (live) setBankFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const now = Date.now();
  const funnel = useMemo(() => insightFunnel(students, now), [students]); // eslint-disable-line react-hooks/exhaustive-deps
  const cohorts = useMemo(() => signupCohorts(students, now), [students]); // eslint-disable-line react-hooks/exhaustive-deps
  const plans = useMemo(() => planInsights(students, now), [students]); // eslint-disable-line react-hooks/exhaustive-deps
  const inactive = useMemo(() => inactivityInsights(students, now), [students]); // eslint-disable-line react-hooks/exhaustive-deps
  const coverage = useMemo(() => (manifest ? subjectCoverage(manifest) : null), [manifest]);
  const teacher = useMemo(
    () => (manifest && reviews ? teacherReviewInsights(manifest, reviews) : null),
    [manifest, reviews]
  );

  const total = students.length;
  const funnelBase = funnel[0]?.reached ?? 0;
  const visibleSubjects = coverage
    ? showAllSubjects
      ? coverage.subjects
      : coverage.subjects.slice(0, 12)
    : [];

  return (
    <section className="space-y-4" aria-labelledby="admin-insights-heading">
      <div>
        <h2 id="admin-insights-heading" className="text-base font-black text-ink">
          {t('رؤى الطلاب والباقات وبنك الأسئلة', 'Student, plan and question-bank insights')}
        </h2>
        <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
          {t(
            `أعداد مجمعة من ${total} حساب طالب محمّل في اللوحة، ومن مانيفست الأسئلة ومراجعات المدرسين. مفيش أسماء هنا ومفيش تتبع جديد.`,
            `Aggregate counts from the ${total} student accounts loaded in this panel, the question manifest and teacher reviews. No names here and no new tracking.`
          )}
        </p>
      </div>

      {total === 0 ? (
        <p className="rounded-2xl border border-line bg-surface px-3 py-3 text-xs text-slate-600">
          {t(
            'مفيش حسابات طلاب محملة لسه، فمفيش فانل ولا باقات تتحسب. أول ما طالب يسجل هتظهر الأرقام هنا.',
            'No student accounts are loaded yet, so there is no funnel or plan mix to compute. Numbers appear here once a student signs up.'
          )}
        </p>
      ) : (
        <>
          <Section
            title={t('فين الطالب بيوقف', 'Where students stop')}
            note={t(
              'كل خطوة محسوبة على اللي وصلوا اللي قبلها كلها. النسبة مقامها اللي وصلوا الخطوة اللي قبلها، واللي حقلهم ناقص في عمود لوحده ومش محسوبين واصلين ولا واقفين. «أول جلسة» هي أول جلسة اتعلّمت خلصت، و«نشط» معناها فتح التطبيق مش ذاكر.',
              'Each step counts students who reached every previous step. Percentages use the previous step as the denominator, and missing fields sit in their own column, counted neither as reached nor stopped. A first session means first session marked done, and active means opened the app, not studied.'
            )}
          >
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-[10px] font-bold text-slate-500">
                    <th className="text-start pb-1">{t('الخطوة', 'Step')}</th>
                    <th className="text-center pb-1">{t('وصلوا', 'Reached')}</th>
                    <th className="text-center pb-1">{t('من اللي قبله', 'From previous')}</th>
                    <th className="text-center pb-1">{t('وقفوا قبلها', 'Stopped before')}</th>
                    <th className="text-center pb-1">{t('بيانات ناقصة', 'Missing data')}</th>
                    <th className="pb-1 w-[28%]" aria-label={t('نسبة من كل الحسابات', 'Share of all accounts')} />
                  </tr>
                </thead>
                <tbody>
                  {funnel.map(row => (
                    <tr key={row.step} className="border-t border-line">
                      <td className="py-2 text-start text-xs font-semibold text-ink">
                        {isArabic ? FUNNEL_LABELS[row.step].ar : FUNNEL_LABELS[row.step].en}
                      </td>
                      <td className="py-2 text-center text-xs font-black text-ink tabular-nums">{row.reached}</td>
                      <td className="py-2 text-center text-xs text-slate-600 tabular-nums">{pct(row.fromPreviousPercent)}</td>
                      <td className="py-2 text-center text-xs tabular-nums">
                        {row.stoppedBefore > 0 ? (
                          <span className="font-bold text-amber-900">{row.stoppedBefore}</span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="py-2 text-center text-xs text-slate-500 tabular-nums">{row.unknown}</td>
                      <td className="py-2 ps-3">
                        <Bar percent={funnelBase > 0 ? (row.reached / funnelBase) * 100 : null} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section
            title={t('دفعات التسجيل', 'Signup cohorts')}
            note={t(
              'النسب هنا مقامها عدد الدفعة نفسها، واللي بياناتهم ناقصة محسوبين ما وصلوش، فاقرا النسبة مع حجم الدفعة.',
              'Percentages here use the cohort size as the denominator, and missing data counts as not reached, so read each percent with its cohort size.'
            )}
          >
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-[10px] font-bold text-slate-500">
                    <th className="text-start pb-1">{t('الدفعة', 'Cohort')}</th>
                    <th className="text-center pb-1">{t('طلاب', 'Students')}</th>
                    <th className="text-center pb-1">{t('اتبنالهم خطة', 'Plan built')}</th>
                    <th className="text-center pb-1">{t('خلّصوا جلسة', 'Session done')}</th>
                    <th className="text-center pb-1">{t('نشطين آخر ٧ أيام', 'Active in 7 days')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cohorts.map(cohort => (
                    <tr key={cohort.key} className="border-t border-line">
                      <td className="py-2 text-start text-xs font-semibold text-ink">
                        {isArabic ? COHORT_LABELS[cohort.key].ar : COHORT_LABELS[cohort.key].en}
                      </td>
                      <td className="py-2 text-center text-xs font-black text-ink tabular-nums">{cohort.students}</td>
                      <td className="py-2 text-center text-xs text-slate-600 tabular-nums">{pct(cohort.planBuiltPercent)}</td>
                      <td className="py-2 text-center text-xs text-slate-600 tabular-nums">{pct(cohort.sessionDonePercent)}</td>
                      <td className="py-2 text-center text-xs text-slate-600 tabular-nums">{pct(cohort.active7dPercent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Section
              title={t('الباقات والتجربة', 'Plans and trial')}
              note={t(
                'الباقة الفعلية دلوقتي، والمنتهية راجعة مجاني زي ما الطالب شايفها. النسبة من كل الطلاب.',
                'The effective plan right now; expired plans fall back to Free, as the student sees it. Percents are of all students.'
              )}
            >
              <ul className="space-y-2">
                {plans.mix.map(row => (
                  <li key={row.plan} className="flex items-center gap-3 text-xs">
                    <span className="w-16 shrink-0 font-semibold text-ink">{planDisplayName(row.plan, isArabic)}</span>
                    <span className="flex-1">
                      <Bar percent={row.percent} />
                    </span>
                    <span className="w-20 shrink-0 text-end tabular-nums text-slate-600">
                      {row.students} · {pct(row.percent)}
                    </span>
                  </li>
                ))}
              </ul>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs border-t border-line pt-3">
                <div>
                  <dt className="text-slate-500">{t('تجربة شغالة', 'Trial running')}</dt>
                  <dd className="font-black text-ink tabular-nums">{plans.trialActive}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">{t('تجربتهم بتخلص خلال يوم', 'Trial ends within a day')}</dt>
                  <dd className={`font-black tabular-nums ${plans.trialExpiringSoon > 0 ? 'text-amber-900' : 'text-ink'}`}>
                    {plans.trialExpiringSoon}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">{t('تجربتهم خلصت ولسه مجاني', 'Trial ended, still Free')}</dt>
                  <dd className="font-black text-ink tabular-nums">{plans.trialEndedOnFree}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">{t('مدفوعين دلوقتي', 'Paid right now')}</dt>
                  <dd className="font-black text-ink tabular-nums">{plans.paidNow}</dd>
                </div>
              </dl>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {plans.everTrial > 0
                  ? t(
                      `من ${plans.everTrial} طالب كان عندهم تجربة في سجل التفعيل، ${plans.trialToPaid} مدفوعين دلوقتي (${pct(plans.trialToPaidPercent)}).`,
                      `Of ${plans.everTrial} students with a trial in their activation history, ${plans.trialToPaid} are paid now (${pct(plans.trialToPaidPercent)}).`
                    )
                  : t(
                      'مفيش تجربة مسجلة في سجل تفعيل أي طالب لسه، فنسبة تحويل التجربة مش محسوبة.',
                      'No trial is recorded in any activation history yet, so trial conversion is not computed.'
                    )}
                {plans.unknownHistory > 0 &&
                  t(
                    ` سجل التفعيل ناقص عند ${plans.unknownHistory}، ودول بره مقام النسبة.`,
                    ` Activation history is missing for ${plans.unknownHistory}, outside that denominator.`
                  )}
                {plans.unknownPlan > 0 &&
                  t(
                    ` وفي ${plans.unknownPlan} قيمة باقة مش معروفة اتحسبت مجاني.`,
                    ` And ${plans.unknownPlan} unknown plan values were counted as Free.`
                  )}
              </p>
            </Section>

            <Section
              title={t('الوقوف عن فتح التطبيق', 'Stopped opening the app')}
              note={t(
                `من آخر فتح مسجل في مستند الطالب. المقام ${inactive.known} اللي آخر نشاطهم معروف، و${inactive.unknown} بياناتهم ناقصة بره الحساب.`,
                `From the last open recorded on the student document. The denominator is the ${inactive.known} with known last activity; ${inactive.unknown} with missing data sit outside.`
              )}
            >
              <ul className="space-y-2 text-xs">
                {[
                  { label: t('فتحوا من أقل من ٣ أيام', 'Opened under 3 days ago'), value: inactive.activeUnder3d, tone: 'bg-emerald-500' },
                  { label: t('وقفوا من ٣ لـ٦ أيام', 'Stopped 3 to 6 days ago'), value: inactive.stopped3to6d, tone: 'bg-amber-500' },
                  { label: t('وقفوا من ٧ لـ١٣ يوم', 'Stopped 7 to 13 days ago'), value: inactive.stopped7to13d, tone: 'bg-amber-500' },
                  { label: t('وقفوا من ١٤ يوم أو أكتر', 'Stopped 14 or more days ago'), value: inactive.stopped14dPlus, tone: 'bg-red-500' }
                ].map(row => (
                  <li key={row.label} className="flex items-center gap-3">
                    <span className="w-40 shrink-0 font-semibold text-ink">{row.label}</span>
                    <span className="flex-1">
                      <Bar percent={inactive.known > 0 ? (row.value / inactive.known) * 100 : null} tone={row.tone} />
                    </span>
                    <span className="w-10 shrink-0 text-end font-black text-ink tabular-nums">{row.value}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-slate-600 leading-relaxed border-t border-line pt-3">
                {t(
                  `تراكمي: ${inactive.stopped3Plus} وقفوا ٣ أيام أو أكتر، و${inactive.stopped7Plus} وقفوا ٧ أيام أو أكتر.`,
                  `Cumulative: ${inactive.stopped3Plus} stopped 3 or more days ago, and ${inactive.stopped7Plus} stopped 7 or more days ago.`
                )}
              </p>
            </Section>
          </div>
        </>
      )}

      {bankFailed && (
        <p className="rounded-2xl border border-red-300/50 bg-red-50/40 px-3 py-2 text-xs text-red-900">
          {t(
            'تعذّر تحميل مانيفست الأسئلة أو مراجعات المدرسين، فجزء بنك الأسئلة مش معروض. أرقام الطلاب اللي فوق زي ما هي.',
            'The question manifest or teacher reviews could not load, so the question-bank part is hidden. The student numbers above are unaffected.'
          )}
        </p>
      )}

      {!bankFailed && !coverage && (
        <p className="rounded-2xl border border-line bg-surface px-3 py-3 text-xs text-slate-500" aria-busy="true">
          {t('جاري تحميل تغطية بنك الأسئلة ومراجعة المدرسين…', 'Loading question-bank coverage and teacher review…')}
        </p>
      )}

      {coverage && teacher && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section
            title={t('فجوات بنك الأسئلة لكل مادة', 'Question-bank gaps by subject')}
            note={t(
              `من المانيفست: ${coverage.totalWithoutQuestions} صف درس من غير أسئلة من ${coverage.totalLessons}، و${coverage.totalQuestions.toLocaleString('en-US')} سؤال إجمالًا. صف الدرس ممكن يكون عنوان باب، فالفجوة محتاجة نظرة قبل ما تتعد نقص حقيقي.`,
              `From the manifest: ${coverage.totalWithoutQuestions} lesson rows without questions of ${coverage.totalLessons}, and ${coverage.totalQuestions.toLocaleString('en-US')} questions in total. A lesson row can be a chapter heading, so a gap needs a look before it counts as a real shortage.`
            )}
          >
            {coverage.subjects.length === 0 ? (
              <p className="text-xs text-slate-600">
                {t('المانيفست فاضي، مفيش مواد تتحسب تغطيتها.', 'The manifest is empty, so there are no subjects to measure.')}
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="text-[10px] font-bold text-slate-500">
                        <th className="text-start pb-1">{t('المادة', 'Subject')}</th>
                        <th className="text-center pb-1">{t('دروس من غير أسئلة', 'Lessons without questions')}</th>
                        <th className="text-center pb-1">{t('من كل الدروس', 'Of all lessons')}</th>
                        <th className="text-center pb-1">{t('التغطية', 'Coverage')}</th>
                        <th className="text-center pb-1">{t('أسئلة', 'Questions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleSubjects.map(row => (
                        <tr key={row.subject} className="border-t border-line">
                          <td className="py-2 text-start text-xs font-semibold text-ink">
                            {row.subject === 'unknown' ? t('مادة مش معروفة', 'Unknown subject') : subjectLabel(row.subject, isArabic)}
                          </td>
                          <td className="py-2 text-center text-xs font-black tabular-nums">
                            <span className={row.lessonsWithoutQuestions > 0 ? 'text-amber-900' : 'text-ink'}>
                              {row.lessonsWithoutQuestions}
                            </span>
                          </td>
                          <td className="py-2 text-center text-xs text-slate-600 tabular-nums">{row.lessons}</td>
                          <td className="py-2 text-center text-xs text-slate-600 tabular-nums">{pct(row.coveredPercent)}</td>
                          <td className="py-2 text-center text-xs text-slate-600 tabular-nums">{row.questions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {coverage.subjects.length > 12 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSubjects(prev => !prev)}
                    className="min-h-[44px] text-xs font-bold text-brand-blue-dark hover:text-ink"
                    aria-expanded={showAllSubjects}
                  >
                    {showAllSubjects
                      ? t('اعرض أكبر ١٢ فجوة بس', 'Show only the 12 biggest gaps')
                      : t(`اعرض كل المواد (${coverage.subjects.length})`, `Show all subjects (${coverage.subjects.length})`)}
                  </button>
                )}
                {coverage.malformedLessons > 0 && (
                  <p className="text-[11px] text-slate-500">
                    {t(
                      `وفي ${coverage.malformedLessons} صف درس بايظ في المانيفست بره الحساب.`,
                      `And ${coverage.malformedLessons} malformed lesson rows in the manifest sit outside the count.`
                    )}
                  </p>
                )}
              </>
            )}
          </Section>

          <Section
            title={t('تقدم مراجعة المدرسين', 'Teacher review progress')}
            note={t(
              'مجمع على كل البنوك من صفوف المراجعة، والمقام إجمالي أسئلة المانيفست. دي مراجعة أسئلة بس، من غير أي ربط بالطلبة.',
              'Aggregated across all banks from the review rows, with the manifest question total as the denominator. Question review only, with no link to students.'
            )}
          >
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-black text-ink tabular-nums">{teacher.progress.percent}%</span>
                <span className="text-xs text-slate-600 tabular-nums" dir="ltr">
                  {teacher.progress.confirmed.toLocaleString('en-US')} / {teacher.progress.total.toLocaleString('en-US')}
                </span>
              </div>
              <Bar percent={teacher.progress.percent} tone={teacher.progress.percent >= 50 ? 'bg-emerald-500' : 'bg-brand-blue'} />
              <p className="text-[11px] text-slate-600">
                {t(
                  `${teacher.progress.booksDone} كتاب خلص تأكيده من ${teacher.progress.books.length}، وفاضل ${teacher.progress.total - teacher.progress.confirmed} سؤال.`,
                  `${teacher.progress.booksDone} of ${teacher.progress.books.length} books fully confirmed, with ${teacher.progress.total - teacher.progress.confirmed} questions left.`
                )}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs border-t border-line pt-3">
              {[
                { label: t('وافق عليها مدرس', 'Teacher approved'), value: teacher.approved },
                { label: t('عدّلها مدرس', 'Teacher edited'), value: teacher.edited },
                { label: t('متعلم عليها مشكلة', 'Flagged as a problem'), value: teacher.flagged },
                { label: t('طلب حذف', 'Delete requested'), value: teacher.deleteRequested },
                { label: t('أسئلة ضافها مدرس', 'Questions a teacher added'), value: teacher.custom },
                { label: t('حالة مش معروفة', 'Unknown status'), value: teacher.otherStatus }
              ].map(row => (
                <div key={row.label}>
                  <dt className="text-slate-500">{row.label}</dt>
                  <dd className="font-black text-ink tabular-nums">{row.value}</dd>
                </div>
              ))}
            </dl>
          </Section>
        </div>
      )}
    </section>
  );
};

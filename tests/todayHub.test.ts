import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TODAY_HUB_TABS,
  defaultTodayHubTab,
  nextTodayHubTabIndex,
  resolveTodayHubTab,
  todayHubBadgeLabel,
  todayHubBadges,
  todayHubTabLabel,
  todayHubTabs,
  todayHubWeekday
} from '../src/lib/todayHub.ts';
import {
  STUDY_BUDDY_CHECKIN_EVENT,
  isBuddyCheckedOn,
  studyBuddyStorageKey
} from '../src/lib/studyBuddy.ts';

/**
 * مركز «أسبوعي» على شاشة النهاردة: كروت الأسبوع الخمسة في تابات
 * بدل خمسة كروت ورا بعض. القواعد الثابتة: المدرس أسئلة بس وغير
 * مرتبط بالطلبة، والدرجة لولي الأمر أو الطالب حسب الباقة، فتاب
 * الملخص ما بيظهرش أصلًا لطالب تقاريره عند ولي أمره، والإنذار
 * المبكر ومهمة اليوم بره المركز.
 */

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const plan = { hasPlan: true, digestAvailable: true };
const planGuardian = { hasPlan: true, digestAvailable: false };
const noPlan = { hasPlan: false, digestAvailable: false };

// أسبوع السبت للجمعة: 2026-12-19 سبت .. 2026-12-25 جمعة
const SAT = '2026-12-19';
const SUN = '2026-12-20';
const MON = '2026-12-21';
const TUE = '2026-12-22';
const WED = '2026-12-23';
const THU = '2026-12-24';
const FRI = '2026-12-25';

test('hub tabs: fixed order, digest only when it belongs to the student', () => {
  assert.deepEqual([...TODAY_HUB_TABS], ['challenge', 'review', 'digest', 'progress', 'buddy']);
  assert.deepEqual(todayHubTabs(plan), ['challenge', 'review', 'digest', 'progress', 'buddy']);
  // تقارير ولي الأمر في الباقة: تاب الملخص مش موجود أصلًا، مش مقفول
  assert.deepEqual(todayHubTabs(planGuardian), ['challenge', 'review', 'progress', 'buddy']);
});

test('hub tabs: no plan keeps only the cards that already showed empty states', () => {
  assert.deepEqual(todayHubTabs(noPlan), ['challenge', 'review', 'buddy']);
  // حتى لو اتمرر علم ملخص بالغلط، من غير خطة مفيش ملخص ولا تقدم
  assert.deepEqual(
    todayHubTabs({ hasPlan: false, digestAvailable: true }),
    ['challenge', 'review', 'buddy']
  );
});

test('hub default: review on Friday closing and Saturday opening, challenge midweek', () => {
  assert.equal(defaultTodayHubTab({ ...plan, today: FRI }), 'review');
  assert.equal(defaultTodayHubTab({ ...plan, today: SAT }), 'review');
  for (const today of [SUN, MON, TUE, WED, THU]) {
    assert.equal(defaultTodayHubTab({ ...plan, today }), 'challenge', today);
  }
  // حجب الملخص ما بيغيّرش افتراضي يوم الطقس
  assert.equal(defaultTodayHubTab({ ...planGuardian, today: FRI }), 'review');
});

test('hub default: no plan and malformed dates open on the challenge empty state', () => {
  assert.equal(defaultTodayHubTab({ ...noPlan, today: FRI }), 'challenge');
  assert.equal(defaultTodayHubTab({ ...plan, today: '2026-02-31' }), 'challenge');
  assert.equal(defaultTodayHubTab({ ...plan, today: 'Dec 25 2026' }), 'challenge');
  assert.equal(defaultTodayHubTab({ ...plan, today: null }), 'challenge');
  assert.equal(defaultTodayHubTab({ ...plan }), 'challenge');
});

test('hub resolve: student choice wins until its tab stops being available', () => {
  assert.equal(resolveTodayHubTab('buddy', { ...plan, today: FRI }), 'buddy');
  assert.equal(resolveTodayHubTab('digest', { ...plan, today: MON }), 'digest');
  // الباقة اتغيّرت والملخص بقى عند ولي الأمر: نرجع لافتراضي اليوم
  assert.equal(resolveTodayHubTab('digest', { ...planGuardian, today: MON }), 'challenge');
  assert.equal(resolveTodayHubTab('digest', { ...planGuardian, today: FRI }), 'review');
  assert.equal(resolveTodayHubTab(null, { ...plan, today: SAT }), 'review');
  assert.equal(resolveTodayHubTab(undefined, { ...noPlan, today: MON }), 'challenge');
  // تاب تقدم من اختيار قديم ما يظهرش في حالة مفيش خطة
  assert.equal(resolveTodayHubTab('progress', { ...noPlan, today: MON }), 'challenge');
});

test('hub badges: ritual day, closing challenge, and ready check-in only', () => {
  assert.deepEqual(todayHubBadges({ ...plan, today: FRI }), {
    review: 'ritual',
    challenge: 'closing'
  });
  assert.deepEqual(todayHubBadges({ ...plan, today: SAT }), { review: 'ritual' });
  assert.deepEqual(todayHubBadges({ ...plan, today: THU }), { challenge: 'closing' });
  assert.deepEqual(todayHubBadges({ ...plan, today: MON }), {});
  assert.deepEqual(
    todayHubBadges({ ...plan, today: MON, buddyCheckInReady: true }),
    { buddy: 'ready' }
  );
  // الشارة ما بتغيّرش التاب الافتراضي في نص الأسبوع
  assert.equal(
    defaultTodayHubTab({ ...plan, today: MON, buddyCheckInReady: true }),
    'challenge'
  );
});

test('hub badges: nothing urgent without a plan or on a malformed date', () => {
  assert.deepEqual(todayHubBadges({ ...noPlan, today: FRI, buddyCheckInReady: true }), {});
  assert.deepEqual(todayHubBadges({ ...plan, today: '2026-13-40' }), {});
  assert.deepEqual(
    todayHubBadges({ ...planGuardian, today: FRI }),
    { review: 'ritual', challenge: 'closing' },
    'guardian gating removes the digest tab, not the other badges'
  );
});

test('hub weekday: real ISO dates only, impossible dates are not invented', () => {
  assert.equal(todayHubWeekday(SAT), 6);
  assert.equal(todayHubWeekday(FRI), 5);
  assert.equal(todayHubWeekday('2024-02-29'), 4);
  assert.equal(todayHubWeekday('2026-02-31'), null);
  assert.equal(todayHubWeekday('2026-2-3'), null);
  assert.equal(todayHubWeekday(''), null);
  assert.equal(todayHubWeekday(null), null);
  assert.equal(todayHubWeekday(undefined), null);
});

test('hub keyboard: arrows wrap and follow page direction, Home and End jump', () => {
  // عربي: الشمال هو اللي جاي، واليمين هو اللي فات
  assert.equal(nextTodayHubTabIndex({ currentIndex: 0, key: 'ArrowLeft', count: 5, rtl: true }), 1);
  assert.equal(nextTodayHubTabIndex({ currentIndex: 0, key: 'ArrowRight', count: 5, rtl: true }), 4);
  assert.equal(nextTodayHubTabIndex({ currentIndex: 4, key: 'ArrowLeft', count: 5, rtl: true }), 0);
  // إنجليزي: العكس
  assert.equal(nextTodayHubTabIndex({ currentIndex: 0, key: 'ArrowRight', count: 5, rtl: false }), 1);
  assert.equal(nextTodayHubTabIndex({ currentIndex: 0, key: 'ArrowLeft', count: 5, rtl: false }), 4);
  assert.equal(nextTodayHubTabIndex({ currentIndex: 3, key: 'Home', count: 5, rtl: true }), 0);
  assert.equal(nextTodayHubTabIndex({ currentIndex: 1, key: 'End', count: 5, rtl: false }), 4);
  assert.equal(nextTodayHubTabIndex({ currentIndex: 1, key: 'Tab', count: 5, rtl: true }), null);
  assert.equal(nextTodayHubTabIndex({ currentIndex: 1, key: 'Enter', count: 5, rtl: true }), null);
  assert.equal(nextTodayHubTabIndex({ currentIndex: 0, key: 'ArrowLeft', count: 0, rtl: true }), null);
  assert.equal(nextTodayHubTabIndex({ currentIndex: 9, key: 'ArrowLeft', count: 5, rtl: true }), null);
});

test('hub labels: every tab and badge speaks Arabic and English', () => {
  assert.deepEqual(
    TODAY_HUB_TABS.map(tab => todayHubTabLabel(tab, true)),
    ['تحدي', 'مراجعة', 'ملخص', 'تقدم', 'رفيق']
  );
  assert.deepEqual(
    TODAY_HUB_TABS.map(tab => todayHubTabLabel(tab, false)),
    ['Challenge', 'Review', 'Summary', 'Progress', 'Buddy']
  );
  for (const kind of ['ritual', 'closing', 'ready'] as const) {
    assert.ok(todayHubBadgeLabel(kind, true).length > 0, kind);
    assert.ok(todayHubBadgeLabel(kind, false).length > 0, kind);
  }
});

test('today screen: weekly cards live in one hub, rendered once and only when selected', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  const count = (needle: string) => today.split(needle).length - 1;
  // مركز واحد في كل حالة (بخطة ومن غير خطة)، مش نسختين على الشاشة
  assert.equal(count('<WeeklyHub'), 2);
  // كل كارت مرة واحدة في حالة الخطة، والتحدي والمراجعة والرفيق
  // ليهم حالة مفيش خطة كمان زي قبل التجميع
  assert.equal(count('<WeeklyChallengeCard'), 2);
  assert.equal(count('<GuardianDigestCard'), 1);
  assert.equal(count('<ProgressCardPanel'), 1);
  assert.equal(count('{weeklyReviewCard}'), 2);
  assert.equal(count('{studyBuddyCard}'), 2);
  // اللي بيتركب هو تاب المختار بس، فالكروت الكسولة ما بتتنزّلش بدري
  for (const tab of TODAY_HUB_TABS) {
    assert.ok(today.includes(`activeHubTab === '${tab}'`), `${tab} renders only when selected`);
  }
  for (const lazy of ['./WeeklyReviewCard', './StudyBuddyCard', '../GuardianDigestCard', '../ProgressCardPanel']) {
    assert.ok(today.includes(`import('${lazy}')`), `${lazy} stays lazy`);
    assert.ok(
      !new RegExp(`^import .* from '${lazy.replace(/[./]/g, '\\$&')}';`, 'm').test(today),
      `${lazy} is never statically imported`
    );
  }
});

test('today screen: urgent and daily work stays outside the hub', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  const planBranch = today.slice(today.indexOf('<FocusCard'));
  const at = (needle: string) => {
    const i = planBranch.indexOf(needle);
    assert.ok(i >= 0, `missing ${needle}`);
    return i;
  };
  const hub = at('<WeeklyHub');
  // التركيز والإنذار والمهام وإكمال البداية واقتراحات الخطة ومهمة
  // اليوم كلها قبل المركز وبراه، فالعاجل ما بيستخباش ورا تاب
  assert.ok(at('<EarlyWarningCard') < hub, 'early warning outside hub');
  assert.ok(at('id="today-tasks-section"') < hub, 'today tasks outside hub');
  assert.ok(at('{onboardingChecklist}') < hub, 'onboarding outside hub');
  assert.ok(at('<RescuePlanCard') < hub, 'rescue outside hub');
  assert.ok(at('<DiagnosticPlanCard') < hub, 'diagnostic outside hub');
  assert.ok(at('<FinalRevisionCard') < hub, 'final revision outside hub');
  assert.ok(at('<DailyQuestCard') < hub, 'daily quest outside hub');
});

test('today screen: digest gating and review actions survive the hub', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  // تاب الملخص من قاعدة ولي الأمر نفسها، والكارت محمي بيها كمان
  assert.match(today, /const digestAvailable = Boolean\(plan\) && weaknessAudience\(student\) === 'student';/);
  assert.match(today, /activeHubTab === 'digest' && digestAvailable/);
  // درجات بطاقة التقدم والملخص والتحدي لسه محكومة بعلم ولي الأمر
  assert.ok(
    (today.match(/guardianReportingInPlan=\{weaknessAudience\(student\) === 'guardian'\}/g) || []).length >= 4,
    'guardian flag still reaches the weekly cards'
  );
  // إجراء المراجعة بيفتح التاب الأول وبعدين يمرّر للمرساة بعد تركيبها
  assert.ok(
    today.indexOf("setHubChoice('challenge')") < today.indexOf("scrollToAnchor('weekly-challenge-anchor')"),
    'challenge tab opens before its anchor scroll'
  );
  assert.ok(
    today.indexOf("setHubChoice('digest')") < today.indexOf("scrollToAnchor('guardian-digest-anchor')"),
    'digest tab opens before its anchor scroll'
  );
  assert.match(today, /requestAnimationFrame/);
  assert.ok(today.includes('id="weekly-challenge-anchor"'));
  assert.ok(today.includes('id="guardian-digest-anchor"'));
});

test('weekly hub: tablist semantics, roving tabindex, and labelled badges', () => {
  const hub = read('src/components/student/WeeklyHub.tsx');
  assert.match(hub, /role="tablist"/);
  assert.match(hub, /role="tab"/);
  assert.match(hub, /role="tabpanel"/);
  assert.match(hub, /aria-selected=\{active\}/);
  assert.match(hub, /aria-controls=\{`weekly-hub-panel-\$\{tab\}`\}/);
  assert.match(hub, /aria-labelledby=\{`weekly-hub-tab-\$\{activeTab\}`\}/);
  assert.match(hub, /tabIndex=\{active \? 0 : -1\}/);
  assert.match(hub, /nextTodayHubTabIndex\(/);
  assert.match(hub, /todayHubBadgeLabel\(badge, isArabic\)/);
  assert.match(hub, /أسبوعي/);
  // المركز ما بيستوردش أي كارت: المحتوى بيوصله من الشاشة المضيفة
  assert.doesNotMatch(hub, /WeeklyChallengeCard|WeeklyReviewCard|GuardianDigestCard|ProgressCardPanel|StudyBuddyCard/);
});

test('rules hold in the hub slice: teacher out, no scores read', () => {
  for (const path of [
    'src/lib/todayHub.ts',
    'src/components/student/WeeklyHub.tsx',
    'src/components/student/TodayScreen.tsx'
  ]) {
    assert.doesNotMatch(read(path), /teacherId|teacher_id|role.{0,12}teacher/i, path);
  }
  // مكتبة المركز ما بتقراش نتائج ولا درجات: إتاحة وشارات من اليوم بس
  assert.doesNotMatch(read('src/lib/todayHub.ts'), /quiz|correct|score/i);
});

test('buddy badge: clears after today check-in is marked, returns if unmarked', () => {
  const ready = { ...plan, today: MON, buddyCheckInReady: true };
  assert.deepEqual(todayHubBadges(ready), { buddy: 'ready' });
  // اتعلّم خلاص: الشارة بتتشال حتى لو جلسة النهاردة مخلّصة
  assert.deepEqual(todayHubBadges({ ...ready, buddyCheckInDone: true }), {});
  // اتشال التعليم: الشارة بترجع
  assert.deepEqual(todayHubBadges({ ...ready, buddyCheckInDone: false }), { buddy: 'ready' });
  // من غير جلسة مخلّصة مفيش شارة أصلًا، متعلّم أو لا
  assert.deepEqual(todayHubBadges({ ...plan, today: MON, buddyCheckInDone: true }), {});
  // باقي شارات اليوم ما بتتأثرش بتعليم الرفيق
  assert.deepEqual(
    todayHubBadges({ ...plan, today: FRI, buddyCheckInReady: true, buddyCheckInDone: true }),
    { review: 'ritual', challenge: 'closing' }
  );
  // حجب الملخص لولي الأمر ما بيغيّرش سلوك شارة الرفيق
  assert.deepEqual(
    todayHubBadges({ ...planGuardian, today: MON, buddyCheckInReady: true, buddyCheckInDone: true }),
    {}
  );
});

test('buddy badge wiring: card notifies host, host reads same key and event', () => {
  // حالة الرفيق الخام: النهاردة بس هو اللي يطفي الشارة، مش يوم فات
  assert.equal(isBuddyCheckedOn({ version: 1, buddyName: '', buddyCheckIns: [MON] }, MON), true);
  assert.equal(isBuddyCheckedOn({ version: 1, buddyName: '', buddyCheckIns: [SUN] }, MON), false);
  assert.equal(isBuddyCheckedOn('junk', MON), false);
  assert.equal(isBuddyCheckedOn(null, 'not-a-date'), false);

  const card = read('src/components/student/StudyBuddyCard.tsx');
  assert.match(card, /STUDY_BUDDY_CHECKIN_EVENT/);
  assert.match(card, /dispatchEvent\([\s\S]{0,200}checked: !wasChecked/);

  const today = read('src/components/student/TodayScreen.tsx');
  // نفس اسم الحدث ونفس صيغة مفتاح التخزين اللي المكتبة بتولّدها
  assert.ok(today.includes(`'${STUDY_BUDDY_CHECKIN_EVENT}'`), 'host listens to the card event');
  assert.equal(studyBuddyStorageKey('stu 1'), 'ssp_study_buddy_v1:stu%201');
  assert.match(today, /ssp_study_buddy_v1:\$\{encodeURIComponent\(id\)\}/);
  assert.match(today, /buddyCheckInDone,/);
  assert.match(today, /addEventListener\(BUDDY_CHECKIN_EVENT/);
  assert.match(today, /addEventListener\('storage'/);
  // الشاشة ما بتستوردش مكتبة الرفيق الكسولة عشان تقرا علم واحد
  assert.doesNotMatch(today, /from '\.\.\/\.\.\/lib\/studyBuddy'/);
});

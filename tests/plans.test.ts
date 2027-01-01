import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_CATALOG, PLAN_LADDER, PLAN_LIMITS, SELLABLE_PLANS, SUPPORT_EMAIL, TRIAL_DAYS, clampSubjects, codeExpiry, daysLeft, effectivePlan, isExpired, isTrial, planDisplayName, planFeatures, planRequestUrl, subjectLimit
} from '../src/lib/plans.ts';

const DAY = 24 * 3600 * 1000;
const now = new Date('2026-12-14T10:00:00Z').getTime();
const iso = (offsetDays: number) => new Date(now + offsetDays * DAY).toISOString();

test('plan limits: free 2, basic 4, pro unlimited, elite vip 8, elite unlimited', () => {
  // دحيح بقى من غير حد للمواد (قرار ١٧/١٢)، وVIP سايبة حد الـ8 لأنها باقة قديمة.
  assert.deepEqual(PLAN_CATALOG.map(p => [p.id, p.maxSubjects]), [['Free', 2], ['Basic', 4], ['Pro', Infinity], ['Elite VIP', 8], ['Elite', Infinity]]);
  assert.equal(subjectLimit({ subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(10) }, now), Infinity);
});

test('expired paid plan or trial falls back to Free; Free never expires', () => {
  const expired = { subscriptionPlan: 'Elite VIP', subscriptionExpiryDate: iso(-1) };
  assert.equal(isExpired(expired, now), true);
  assert.equal(effectivePlan(expired, now), 'Free');
  assert.equal(subjectLimit(expired, now), 2);
  assert.equal(isExpired({ subscriptionPlan: 'Free', subscriptionExpiryDate: iso(-100) }, now), false);
  // مستند مدفوع من غير تاريخ انتهاء = منتهي (مش مدى الحياة)
  assert.equal(isExpired({ subscriptionPlan: 'Pro' }, now), true);
  assert.equal(isExpired({ subscriptionPlan: 'Elite', subscriptionExpiryDate: '' }, now), true);
  assert.equal(subjectLimit({ subscriptionPlan: 'Free' }, now), 2);
  assert.equal(subjectLimit({}, now), 2);
  assert.equal(subjectLimit({ subscriptionPlan: 'nonsense' }, now), 2);
});

test('trial: a trial code expires after exactly TRIAL_DAYS days, not months', () => {
  const base = new Date(now);
  const trial = codeExpiry(base, 0, TRIAL_DAYS);
  assert.equal(trial.getTime() - now, TRIAL_DAYS * DAY);
  const monthly = codeExpiry(base, 1);
  assert.ok(monthly.getTime() - now >= 28 * DAY);
  const student = { subscriptionPlan: 'Pro', subscriptionExpiryDate: trial.toISOString(), activationHistory: [{ isTrial: true }] };
  assert.equal(isTrial(student), true);
  assert.equal(daysLeft(student, now), TRIAL_DAYS);
  assert.equal(effectivePlan(student, now), 'Pro');
  assert.equal(effectivePlan(student, now + (TRIAL_DAYS + 1) * DAY), 'Free');
  assert.equal(isTrial({ activationHistory: [{}] }), false);
});

test('clampSubjects keeps order and respects the limit', () => {
  assert.deepEqual(clampSubjects(['a', 'b', 'c'], 2), ['a', 'b']);
  assert.deepEqual(clampSubjects(['a'], 5), ['a']);
  assert.deepEqual(clampSubjects(['a', 'b'], 0), []);
});

test('WhatsApp requests carry the plan, trial days and who is asking', () => {
  const url = planRequestUrl('trial', 'Pro', { name: 'Ali', email: 'a@b.com' }, true);
  // قناة الطلب بقت الإيميل لو مفيش رقم دعم مضبوط — المهم نص الرسالة
  assert.ok(url.startsWith('mailto:'), url.slice(0, 40));
  assert.ok(url.includes(SUPPORT_EMAIL), 'support link goes to the support email');
  const text = decodeURIComponent(url.split(/[?&](?:text|body)=/)[1]);
  assert.match(text, new RegExp(`تجربة مجانية ${TRIAL_DAYS} يوم`));
  assert.match(text, /دحيح/); // الاسم المعروض لباقة Pro
  assert.match(text, /a@b\.com/);
  const sub = decodeURIComponent(planRequestUrl('subscribe', 'Basic', {}, false).split(/[?&](?:text|body)=/)[1]);
  assert.match(sub, /subscribe to the Shater plan/);
});

test('Elite is unlimited: no clamping, all subjects allowed', async () => {
  const { isUnlimited, limitLabel } = await import('../src/lib/plans.ts');
  const elite = { subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(30) };
  const lim = subjectLimit(elite, now);
  assert.equal(isUnlimited(lim), true);
  assert.equal(limitLabel(lim, true), 'كل المواد');
  const many = Array.from({ length: 15 }, (_, i) => `s${i}`);
  assert.deepEqual(clampSubjects(many, lim), many);
  // VIP لسه 8، وإيليت منتهية ترجع للمجانية
  assert.equal(subjectLimit({ subscriptionPlan: 'Elite VIP', subscriptionExpiryDate: iso(30) }, now), 8);
  assert.equal(subjectLimit({ subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(-1) }, now), 2);
  const wa = decodeURIComponent(planRequestUrl('subscribe', 'Elite', {}, true).split(/[?&](?:text|body)=/)[1]);
  assert.match(wa, /كل المواد/);
});

/* ---------------- تجربة ٣ أيام من غير كود (المرحلة ٢) ---------------- */

const trial = (startOffsetDays: number, extra: Record<string, unknown> = {}) => ({
  subscriptionPlan: 'Pro',
  activationHistory: [{ isTrial: true }],
  trialStartedAt: iso(startOffsetDays),
  ...extra
});

test('trial runs on the chosen plan for TRIAL_DAYS, then falls back to Free', () => {
  assert.equal(isTrial(trial(0)), true);
  assert.equal(isExpired(trial(0), now), false);
  assert.equal(effectivePlan(trial(0), now), 'Pro');
  assert.equal(subjectLimit(trial(0), now), Infinity);
  assert.equal(daysLeft(trial(0), now), TRIAL_DAYS);

  // فاضل نص يوم: باقي يوم
  assert.equal(daysLeft(trial(-(TRIAL_DAYS - 0.5)), now), 1);
  // بعد TRIAL_DAYS بالظبط: خلصت
  assert.equal(isExpired(trial(-TRIAL_DAYS), now), true);
  assert.equal(effectivePlan(trial(-TRIAL_DAYS), now), 'Free');
  assert.equal(daysLeft(trial(-TRIAL_DAYS), now), 0);
});

test('a client-written expiry date cannot stretch a trial', () => {
  // أسوأ حالة: العميل كتب تاريخ انتهاء بعيد جدًا، لكن بداية التجربة قديمة
  const cheating = trial(-30, { subscriptionExpiryDate: iso(3650) });
  assert.equal(isExpired(cheating, now), true);
  assert.equal(effectivePlan(cheating, now), 'Free');
  assert.equal(subjectLimit(cheating, now), 2);
  assert.equal(daysLeft(cheating, now), 0);
});

test('a trial created under the old 3-day rule keeps the date it was given', () => {
  // الحساب اللي اتسجل وقت ما التجربة كانت ٣ أيام كتب تاريخ انتهاء = بدايته + ٣ أيام.
  // تغيير TRIAL_DAYS مش المفروض يمدد للحساب ده ولا يوم.
  const old = trial(-2, { subscriptionExpiryDate: iso(1) });
  assert.equal(daysLeft(old, now), 1);
  assert.equal(isExpired(old, now), false);
  assert.equal(isExpired(old, now + 2 * DAY), true);
  // والحد الأعلى شغال: تاريخ انتهاء بعيد بيتقص عند بداية التجربة + TRIAL_DAYS
  assert.equal(daysLeft(trial(-1, { subscriptionExpiryDate: iso(3650) }), now), TRIAL_DAYS - 1);
});

test('a trial start in the future does not unlock anything early', () => {
  const future = trial(2);
  assert.equal(isExpired(future, now), false);
  assert.equal(daysLeft(future, now), TRIAL_DAYS + 2);
  // لسه محسوبة تجربة، بس السيرفر هو اللي بيكتب البداية فالحالة دي مش بتحصل من الكلاينت
  assert.equal(isTrial(future), true);
});

test('a real paid subscription still expires by its own date', () => {
  const paid = { subscriptionPlan: 'Elite VIP', subscriptionExpiryDate: iso(5), activationHistory: [{ isTrial: false }] };
  assert.equal(isTrial(paid), false);
  assert.equal(effectivePlan(paid, now), 'Elite VIP');
  assert.equal(daysLeft(paid, now), 5);
});

test('signup trial: a fresh trial on Basic is Basic now and Free after TRIAL_DAYS', () => {
  const fresh = {
    subscriptionPlan: 'Basic',
    trialStartedAt: new Date(now).toISOString(),
    subscriptionExpiryDate: iso(TRIAL_DAYS),
    activationHistory: [{ isTrial: true }]
  };
  assert.equal(isExpired(fresh, now), false);
  assert.equal(effectivePlan(fresh, now), 'Basic');
  assert.equal(subjectLimit(fresh, now), 4);
  assert.equal(daysLeft(fresh, now), TRIAL_DAYS);
  assert.equal(effectivePlan(fresh, now + (TRIAL_DAYS + 1) * DAY), 'Free');
  // الشكل اللي كان بيكسر التسجيل: مستند تجربة من غير trialStartedAt وتاريخ انتهائه = لحظة
  // التسجيل، فالباقة بتتحسب منتهية فورًا
  const broken = { subscriptionPlan: 'Basic', subscriptionExpiryDate: new Date(now).toISOString(), activationHistory: [{ isTrial: true }] };
  assert.equal(isExpired(broken, now), true);
  assert.equal(effectivePlan(broken, now), 'Free');
});

test('support contact is the full email address, not an abbreviation', () => {
  assert.equal(SUPPORT_EMAIL, 'smartstudyplanner641@gmail.com');
  const url = planRequestUrl('subscribe', 'Basic', {}, true);
  assert.ok(url.includes('smartstudyplanner641@gmail.com'), url.slice(0, 60));
  assert.ok(!/\d{9,}/.test(url), 'no phone number in the support link');
});

test('display names: four tiers, Elite VIP shows as دحيح, stored values untouched', () => {
  assert.equal(planDisplayName('Free', true), 'مجاني');
  assert.equal(planDisplayName('Basic', true), 'شاطر');
  assert.equal(planDisplayName('Pro', true), 'دحيح');
  assert.equal(planDisplayName('Elite VIP', true), 'دحيح');
  assert.equal(planDisplayName('Elite', true), 'بطل');
  // القيم المخزّنة زي ما هي — القواعد وأكواد التفعيل بتعتمد عليها
  assert.deepEqual(PLAN_CATALOG.map(p => p.id), ['Free', 'Basic', 'Pro', 'Elite VIP', 'Elite']);
  // الاسم المعروض واحد لكن الحد مختلف: دحيح (Pro) بلا حد من ١٨/١٢، دحيح (Elite VIP) ٨، بطل بلا حد
  assert.deepEqual(PLAN_CATALOG.map(p => [planDisplayName(p.id, true), p.maxSubjects]), [
    ['مجاني', 2], ['شاطر', 4], ['دحيح', Infinity], ['دحيح', 8], ['بطل', Infinity]
  ]);
  // إنجليزي: نفس أسماء الباقات الجديدة مكتوبة بحروف لاتينية
  assert.equal(planDisplayName('Basic', false), 'Shater');
  assert.equal(planDisplayName('Pro', false), 'Daheeh');
  assert.equal(planDisplayName('Elite VIP', false), 'Daheeh');
  assert.equal(planDisplayName('Elite', false), 'Batal');
});

test('Elite VIP مش بتتباع، لكن اللي معاه كود قديم لسه بياخد ٨ مواد', () => {
  assert.deepEqual(SELLABLE_PLANS.map(p => p.id), ['Free', 'Basic', 'Pro', 'Elite']);
  assert.deepEqual(SELLABLE_PLANS.map(p => [planDisplayName(p.id, true), p.maxSubjects]), [
    ['مجاني', 2], ['شاطر', 4], ['دحيح', Infinity], ['بطل', Infinity]
  ]);
  // القيمة المخزّنة فضلت موجودة في الكتالوج، فالحد بتاعها لسه ٨
  const holder = { subscriptionPlan: 'Elite VIP', subscriptionExpiryDate: '2027-06-01T00:00:00.000Z' };
  assert.equal(subjectLimit(holder, now), 8);
  assert.equal(planDisplayName('Elite VIP', true), 'دحيح');
});


test('the plan card shows four lines, same order on every card', () => {
  const keys = planFeatures('Free').map(line => line.key);
  assert.deepEqual(keys, ['subjects', 'questions', 'exams', 'parent']);
  for (const plan of PLAN_LADDER) {
    const lines = planFeatures(plan);
    assert.equal(lines.length, 4, plan);
    assert.deepEqual(lines.map(line => line.key), keys, `${plan}: ترتيب مختلف`);
    for (const line of lines) {
      assert.ok(line.labelAr && line.labelEn, `${plan}/${line.key}: لابل ناقص`);
      assert.ok(line.valueAr && line.valueEn, `${plan}/${line.key}: قيمة ناقصة`);
    }
  }
});

test('every line on the card is built from PLAN_LIMITS, not from copy', () => {
  const free = planFeatures('Free');
  assert.equal(free[0].valueAr, 'مادتين');
  assert.equal(free[0].valueEn, '2 subjects');
  assert.match(free[1].valueAr, /10/);
  assert.equal(free[2].included, false); // مجاني من غير امتحانات فعلًا
  assert.match(free[2].valueAr, /بدون امتحانات/);
  assert.equal(free[3].included, false);

  const basic = planFeatures('Basic');
  assert.match(basic[0].valueAr, /4/);
  assert.match(basic[1].valueAr, /60/);
  assert.equal(basic[2].included, true);
  assert.match(basic[2].valueAr, /امتحانان في الشهر/);
  assert.equal(basic[3].included, false);

  const pro = planFeatures('Pro');
  assert.match(pro[0].valueAr, /كل موادك/);
  assert.match(pro[1].valueAr, /كل أسئلة الدرس/);
  assert.match(pro[2].valueAr, /امتحان كل أسبوع/);

  const elite = planFeatures('Elite');
  assert.match(elite[2].valueAr, /3 امتحانات في الأسبوع/);
  assert.equal(elite[3].included, true);

  // العلم اللي في السطر هو نفس اللي البوابة بتقراه — مفيش سطر بيدّعي حاجة مش مفعّلة
  for (const plan of PLAN_LADDER) {
    assert.equal(planFeatures(plan)[3].included, PLAN_LIMITS[plan].parentReports, plan);
    const noExams = PLAN_LIMITS[plan].maxExamsPerMonth === 0 && PLAN_LIMITS[plan].maxExamsPerWeek === 0;
    assert.equal(planFeatures(plan)[2].included, !noExams, plan);
  }
});

test('the line a tier adds over the one below it is the one marked as more', () => {
  // مجاني أول السلّم: مفيش حاجة «زيادة»
  assert.deepEqual(planFeatures('Free').map(l => l.highlighted), [false, false, false, false]);
  // شاطر: مواد أكتر وأسئلة أكتر وامتحانات — ولي الأمر لسه لأ
  assert.deepEqual(planFeatures('Basic').map(l => l.highlighted), [true, true, true, false]);
  // دحيح: كل المواد وكل الأسئلة
  assert.deepEqual(planFeatures('Pro').map(l => l.highlighted), [true, true, true, false]);
  // بطل: المواد والأسئلة خلاص بلا حد عند دحيح، فالزيادة في الامتحانات وولي الأمر
  assert.deepEqual(planFeatures('Elite').map(l => l.highlighted), [false, false, true, true]);
});

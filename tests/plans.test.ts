import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_CATALOG, TRIAL_DAYS, clampSubjects, codeExpiry, daysLeft, effectivePlan, isExpired, isTrial, planRequestUrl, subjectLimit
} from '../src/lib/plans.ts';

const DAY = 24 * 3600 * 1000;
const now = new Date('2026-12-14T10:00:00Z').getTime();
const iso = (offsetDays: number) => new Date(now + offsetDays * DAY).toISOString();

test('plan limits: free 2, basic 4, pro 6, elite vip 8, elite unlimited', () => {
  assert.deepEqual(PLAN_CATALOG.map(p => [p.id, p.maxSubjects]), [['Free', 2], ['Basic', 4], ['Pro', 6], ['Elite VIP', 8], ['Elite', Infinity]]);
  assert.equal(subjectLimit({ subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(10) }, now), 6);
});

test('expired paid plan or trial falls back to Free; Free never expires', () => {
  const expired = { subscriptionPlan: 'Elite VIP', subscriptionExpiryDate: iso(-1) };
  assert.equal(isExpired(expired, now), true);
  assert.equal(effectivePlan(expired, now), 'Free');
  assert.equal(subjectLimit(expired, now), 2);
  assert.equal(isExpired({ subscriptionPlan: 'Free', subscriptionExpiryDate: iso(-100) }, now), false);
  assert.equal(subjectLimit({ subscriptionPlan: 'Free' }, now), 2);
  assert.equal(subjectLimit({}, now), 2);
  assert.equal(subjectLimit({ subscriptionPlan: 'nonsense' }, now), 2);
});

test('trial: a 3-day code expires after exactly 3 days, not months', () => {
  const base = new Date(now);
  const trial = codeExpiry(base, 0, TRIAL_DAYS);
  assert.equal(trial.getTime() - now, 3 * DAY);
  const monthly = codeExpiry(base, 1);
  assert.ok(monthly.getTime() - now >= 28 * DAY);
  const student = { subscriptionPlan: 'Pro', subscriptionExpiryDate: trial.toISOString(), activationHistory: [{ isTrial: true }] };
  assert.equal(isTrial(student), true);
  assert.equal(daysLeft(student, now), 3);
  assert.equal(effectivePlan(student, now), 'Pro');
  assert.equal(effectivePlan(student, now + 4 * DAY), 'Free');
  assert.equal(isTrial({ activationHistory: [{}] }), false);
});

test('clampSubjects keeps order and respects the limit', () => {
  assert.deepEqual(clampSubjects(['a', 'b', 'c'], 2), ['a', 'b']);
  assert.deepEqual(clampSubjects(['a'], 5), ['a']);
  assert.deepEqual(clampSubjects(['a', 'b'], 0), []);
});

test('WhatsApp requests carry the plan, trial days and who is asking', () => {
  const url = planRequestUrl('trial', 'Pro', { name: 'Ali', email: 'a@b.com' }, true);
  assert.ok(url.startsWith('https://wa.me/'));
  const text = decodeURIComponent(url.split('text=')[1]);
  assert.match(text, /تجربة مجانية 3 أيام/);
  assert.match(text, /Pro/);
  assert.match(text, /a@b\.com/);
  const sub = decodeURIComponent(planRequestUrl('subscribe', 'Basic', {}, false).split('text=')[1]);
  assert.match(sub, /subscribe to the Basic plan/);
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
  const wa = decodeURIComponent(planRequestUrl('subscribe', 'Elite', {}, true).split('text=')[1]);
  assert.match(wa, /كل المواد/);
});

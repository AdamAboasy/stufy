/**
 * تايزت العقد بين التطبيق و`firestore.rules`.
 *
 * المشكلة اللي وقعت فعلاً (PR #131): التطبيق بيبيع مدد [1,3,6,10,12] لكن
 * القواعد كانت تقبل [1,6,12] بس — أي طالب يختار ٣ أو ١٠ شهور كان ياخد 403
 * وطلب الاشتراك يترفض. الانزلاق بين «قائمة في الكود» و«قائمة في القواعد»
 * بيحصل بصمت وبيلغي إيرادات، فالاختبار ده بيقرأ `firestore.rules` كنص ويقارن
 * قوائمه بجداول التطبيق في كل دورة CI.
 *
 * القواعد نفسها بتتشيك في CI بالمحاكي (job «Firestore rules») — الاختبار ده
 * بيتشغل في `npm test` العادي وبيمنع الانزلاق قبل ما نوصل أصلاً لتشغيل المحاكي.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DURATIONS } from '../src/lib/pricing';
import { KNOWN_MONTHS, KNOWN_PLANS } from '../src/lib/registration';
import { PLAN_CATALOG, SELLABLE_PLANS, TRIAL_DAYS } from '../src/lib/plans';
import { EVENT_PARAMS } from '../src/lib/analyticsEvents';

const RULES = readFileSync('firestore.rules', 'utf8');
const ANALYTICS_SRC = readFileSync('src/lib/analyticsEvents.ts', 'utf8');

/** مقطع بين علامتين في القواعد (من أول علامة لحد التانية) */
const blockBetween = (from: string, to: string): string => {
  const a = RULES.indexOf(from);
  assert.notEqual(a, -1, `علامة ناقصة في firestore.rules: ${from}`);
  const b = RULES.indexOf(to, a + 1);
  assert.notEqual(b, -1, `علامة ناقصة في firestore.rules: ${to}`);
  return RULES.slice(a, b);
};

const sortedNumbers = (values: number[]): number[] => [...values].sort((x, y) => x - y);
const sortedStrings = (values: string[]): string[] => [...values].sort();

/** `[1, 3, 6]` أو `['a', 'b']` داخل نص القواعد → قائمة */
const parseList = (src: string, pattern: RegExp, kind: 'number' | 'string'): string[] | number[] => {
  const m = src.match(pattern);
  assert.ok(m, `القائمة مش موجودة: ${pattern}`);
  const body = m[1];
  const items = [...body.matchAll(kind === 'number' ? /-?\d+/g : /'([^']+)'/g)].map(x =>
    kind === 'number' ? Number(x[0]) : x[1]
  );
  assert.ok(items.length > 0, `قائمة فاضية من: ${pattern}`);
  return items;
};

test('paymentRequests: المدة في القواعد = DURATIONS في التسعير = KNOWN_MONTHS في التسجيل', () => {
  const block = blockBetween('match /paymentRequests/', 'match /bookFiles/');
  const rulesMonths = parseList(block, /months in \[([^\]]+)\]/, 'number') as number[];
  assert.deepEqual(
    sortedNumbers(rulesMonths),
    sortedNumbers([...DURATIONS]),
    'قائمة الـmonths في firestore.rules متزامنة مع DURATIONS في pricing.ts'
  );
  assert.deepEqual(
    sortedNumbers([...KNOWN_MONTHS]),
    sortedNumbers([...DURATIONS]),
    'KNOWN_MONTHS في registration.ts متزامن مع DURATIONS في pricing.ts'
  );
});

test('paymentRequests: الباقة في القواعد = الباقات المدفوعة المعروضة للطالب', () => {
  const block = blockBetween('match /paymentRequests/', 'match /bookFiles/');
  const rulesPlans = parseList(block, /plan in \[([^\]]+)\]/, 'string') as string[];
  const sellablePaid = SELLABLE_PLANS.map(p => p.id).filter(id => id !== 'Free');
  assert.deepEqual(
    sortedStrings(rulesPlans),
    sortedStrings(sellablePaid),
    'قائمة الـplan في firestore.rules = SELLABLE_PLANS بدون Free (pricing/plans)'
  );
});

test('شاشة الباقات ونموذج التسجيل يعرضان نفس الباقات', () => {
  assert.deepEqual(
    sortedStrings([...KNOWN_PLANS]),
    sortedStrings(SELLABLE_PLANS.map(p => p.id)),
    'KNOWN_PLANS في registration.ts = SELLABLE_PLANS في plans.ts'
  );
});

test('التجربة في القواعد تغطي كل كتالوج الباقات المخزّن', () => {
  const rulesPlans = parseList(RULES, /subscriptionPlan in \[([^\]]+)\]/, 'string') as string[];
  assert.deepEqual(
    sortedStrings(rulesPlans),
    sortedStrings(PLAN_CATALOG.map(p => p.id)),
    'قائمة subscriptionPlan في trialStudentCreate = PLAN_CATALOG كامل'
  );
});

test('مدّة التجربة في القواعد = TRIAL_DAYS في التطبيق', () => {
  // القواعد بقت بتقفل سجل التجربة على مدّة ثابتة (durationDays). لو غيرنا
  // TRIAL_DAYS في التطبيق من غير ما نعدّل القواعد، كل تسجيل جديد هيترفض
  // بـ permission-denied والطلبة مش هيقدروا يسجّلوا. العقد ده بيمنع الانزلاق.
  const m = RULES.match(/activationHistory\[0\]\.durationDays == (\d+)/);
  assert.ok(m, 'قيد مدّة التجربة (durationDays) مش موجود في firestore.rules');
  assert.equal(
    Number(m[1]),
    TRIAL_DAYS,
    `مدّة التجربة في القواعد (${m[1]}) لازم تساوي TRIAL_DAYS في src/lib/plans.ts (${TRIAL_DAYS})`
  );
});

test('سجل التجربة في القواعد: كود ثابت TRIAL وباقة = subscriptionPlan', () => {
  assert.ok(
    /activationHistory\[0\]\.code == 'TRIAL'/.test(RULES),
    'قيد كود التجربة الثابت (TRIAL) مش موجود في firestore.rules'
  );
  assert.ok(
    /activationHistory\[0\]\.plan == request\.resource\.data\.subscriptionPlan/.test(RULES),
    'قيد ربط باقة التجربة بـ subscriptionPlan مش موجود في firestore.rules'
  );
});

test('أحداث القياس: القائمة البيضاء في القواعد = EVENT_PARAMS', () => {
  const block = blockBetween('match /events/', 'match /auditLogs/');
  const rulesEvents = parseList(block, /event in \[([\s\S]*?)\]/, 'string') as string[];
  assert.deepEqual(
    sortedStrings(rulesEvents),
    sortedStrings(Object.keys(EVENT_PARAMS)),
    'قائمة الأحداث المسموحة في firestore.rules = مفاتيح EVENT_PARAMS في analyticsEvents.ts'
  );
});

test('مفاتيح params في القواعد = اتحاد معاملات كل حدث', () => {
  const rulesKeys = parseList(RULES, /params\.keys\(\)\.hasOnly\(\[([^\]]+)\]\)/, 'string') as string[];
  const appKeys = [...new Set(Object.values(EVENT_PARAMS).flat())];
  assert.deepEqual(
    sortedStrings(rulesKeys),
    sortedStrings(appKeys),
    'قائمة مفاتيح params في paramsOk = اتحاد قوائم EVENT_PARAMS (أي معامل جديد لازم يتسجّل في الاتنين)'
  );
});

test('سقف قيمة الحدث في القواعد ≥ قص cleanParams', () => {
  const slice = ANALYTICS_SRC.match(/slice\(0, (\d+)\)/);
  assert.ok(slice, 'قص cleanParams (slice) مش موجود في analyticsEvents.ts');
  const cap = RULES.match(/paramOk\(params\.get\('lang', null\), (\d+)\)/);
  assert.ok(cap, 'سقف paramOk لـlang مش موجود في firestore.rules');
  assert.ok(
    Number(cap[1]) >= Number(slice[1]),
    `سقف القواعد (${cap[1]}) لازم ≥ قص cleanParams (${slice[1]}) عشان حدث شرعي مايرفضش`
  );
});

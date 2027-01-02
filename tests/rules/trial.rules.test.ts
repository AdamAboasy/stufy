/*
  اختبار قواعد الأمان للتجربة (المرحلة ٢).
  بيتشغّل على محاكي Firestore، مش على المشروع الحقيقي:
    1) npm i --no-save @firebase/rules-unit-testing firebase firebase-tools@13
    2) npx firebase emulators:start --only firestore --project demo-ssp
    3) node tests/rules/trial.rules.test.ts
  (firebase-tools 14+ عايز Java 21، واللي متاح هنا Java 11، عشان كده 13).
  الحالات: تجربة بـserverTimestamp تتعمل، بداية مكتوبة من العميل تترفض، تجربة على
  المجانية تترفض، من غير سجل تجربة تترفض، حد تاني يكتب ملفي يترفض، وتغيير
  trialStartedAt بعد الإنشاء يترفض.
*/

import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-ssp',
  firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 }
});

const UID = 'student-1';
const student = (over = {}) => ({
  id: UID, studentId: 'SSP-2026-0001', ownerUid: UID, email: 'a@b.com',
  isAdmin: false, status: 'Active', subscriptionPlan: 'Pro',
  // القواعد بتشترط تاريخ انتهاء بصيغة ISO وبحد أقصى TRIAL_DAYS + يوم سماحية،
  // فالفيكستشر لازم يكتبه زي ما الفورم بيكتبه بالظبط.
  subscriptionExpiryDate: new Date(Date.now() + 14 * 86400000).toISOString(),
  activationHistory: [{ id: 'trial-1', code: 'TRIAL', plan: 'Pro', durationDays: 14, isTrial: true, status: 'Active' }],
  trialStartedAt: serverTimestamp(),
  ...over
});

const db = env.authenticatedContext(UID, { email: 'a@b.com' }).firestore();
const results = [];
const check = async (name, promise, expect) => {
  try { await promise; results.push([name, 'allowed', expect]); }
  catch (e) { results.push([name, 'denied', expect]); }
};

await env.clearFirestore();

// 1. a real trial create with a server timestamp
await check('trial with serverTimestamp', setDoc(doc(db, 'students', UID), student()), 'allowed');
await env.clearFirestore();

// 2. a forged start time in the future
await check('trial with a client-written future start',
  setDoc(doc(db, 'students', UID), student({ trialStartedAt: Timestamp.fromDate(new Date(Date.now() + 86400000)) })), 'denied');
await env.clearFirestore();

// 3. a trial on the Free plan
await check('trial on Free', setDoc(doc(db, 'students', UID), student({ subscriptionPlan: 'Free' })), 'denied');
await env.clearFirestore();

// 4. no trial entry in the history
await check('no trial entry', setDoc(doc(db, 'students', UID), student({ activationHistory: [] })), 'denied');
await env.clearFirestore();

// 5. someone else's document
await check('another user writes my document',
  setDoc(doc(env.authenticatedContext('intruder', { email: 'a@b.com' }).firestore(), 'students', UID), student()), 'denied');
await env.clearFirestore();

// 6. moving the start date after creation
await setDoc(doc(db, 'students', UID), student());
await check('moving trialStartedAt later',
  updateDoc(doc(db, 'students', UID), { trialStartedAt: Timestamp.fromDate(new Date(Date.now() + 30 * 86400000)) }), 'denied');
await env.clearFirestore();

// 7. reminder settings on my own document
await setDoc(doc(db, 'students', UID), student());
await check('a valid reminder on my own document',
  updateDoc(doc(db, 'students', UID), { reminder: { enabled: true, time: '19:00', restDays: [5], timeZone: 'Africa/Cairo' } }), 'allowed');
await check('a reminder with a nonsense time',
  updateDoc(doc(db, 'students', UID), { reminder: { enabled: true, time: '99:99', restDays: [] } }), 'denied');
await check('a reminder with extra keys',
  updateDoc(doc(db, 'students', UID), { reminder: { enabled: true, time: '19:00', restDays: [], admin: true } }), 'denied');
await env.clearFirestore();

// 8. push device registrations
await setDoc(doc(db, 'students', UID), student());
await check('my own device subscription',
  setDoc(doc(db, 'students', UID, 'devices', 'tok1'), { token: 'abc', platform: 'web' }), 'allowed');
await check('someone else writing a device on my document',
  setDoc(doc(env.authenticatedContext('intruder', { email: 'a@b.com' }).firestore(), 'students', UID, 'devices', 'tok2'), { token: 'x' }), 'denied');
await env.clearFirestore();

let bad = 0;
for (const [name, got, want] of results) {
  const ok = got === want;
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${got} (expected ${want})`);
}
await env.cleanup();
console.log(bad === 0 ? 'ALL RULES CASES PASS' : `${bad} RULES CASES FAILED`);
process.exit(bad === 0 ? 0 : 1);

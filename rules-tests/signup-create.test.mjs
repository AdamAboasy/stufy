// اختبار إنشاء ملف الطالب **بنفس الشكل اللي فورم التسجيل بيبعته** بالظبط.
// الشكل ده منسوخ من `handleRegisterPending` في src/App.tsx و`registerStudent`
// في next-app/app/_lib/register.ts (الاتنين بيستخدموا createTrialStudent).
import { test, before, after, beforeEach } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { createRulesEnv } from './harness/env.mjs';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';

let env;
before(async () => {
  // projectId فريد للملف: الملفات بتشتغل بالتوازي على نفس الـemulator
  env = await createRulesEnv(import.meta.url);
});
after(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'staff/root'), { uid: 'root', email: 'root@x.com', role: 'SUPER_ADMIN' });
  });
});

const as = (uid) => env.authenticatedContext(uid, { email: `${uid}@x.com` }).firestore();

/** نفس الحقول اللي الفورم بيكتبها، حرف بحرف */
const signupPayload = (uid, plan) => {
  const nowIso = new Date().toISOString();
  const trialEndIso = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();
  return {
    id: uid,
    studentId: 'SSP-2026-0001',
    ownerUid: uid,
    fullName: 'Name',
    fullNameAr: 'اسم',
    fullNameEn: 'Name',
    email: `${uid}@x.com`,
    phoneNumber: '+201000000000',
    guardianPhoneNumber: '',
    nationalId: '',
    gender: 'male',
    isAdmin: false,
    avatarUrl: 'https://x/y.png',
    academicYear: '3rd Secondary (Thanawya)',
    academicYearAr: 'الصف الثالث الثانوي',
    curriculumStageId: 'sec-3',
    academicPath: { languageTrack: 'first', system: 'general', secondLanguage: 'english', religiousEducation: 'islamic' },
    preferredDailyHours: 3,
    studyProfile: null,
    status: 'Active',
    subscriptionPlan: plan,
    requestedPlan: plan,
    requestedMonths: 3,
    registrationDate: nowIso,
    subscriptionExpiryDate: trialEndIso,
    lastActivity: nowIso,
    overallProgress: 0,
    notes: 'Registered with a 14-day trial on the chosen plan',
    registeredDevices: [{ id: 'dev-1', name: 'Chrome', platform: 'web', lastSeen: nowIso }],
    uploadedPdfs: [],
    subjects: [],
    studyPreferences: null,
    generatedPlan: null,
    dailyTasks: [],
    studyPlans: [],
    revisionPlanner: { targetExamDate: '', daysRemaining: 0, rounds: [], weakPoints: [], nextMockExam: '' },
    performanceReport: {
      overallScore: 0, studyStreakDays: 0, totalHoursStudied: 0, quizAccuracyPercent: 0,
      averageDailyMinutes: 0, subjectMastery: [], weeklyActivity: []
    },
    activationHistory: [{
      id: `trial-${Date.now()}`, code: 'TRIAL', plan, durationMonths: 0, durationDays: 14,
      isTrial: true, activatedAt: nowIso, expiresAt: trialEndIso, status: 'Active',
      paymentReference: 'TRIAL', paymentMethod: 'Free Trial'
    }],
    // createTrialStudent بيضيف دول
    trialStartedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
};

for (const plan of ['Basic', 'Pro', 'Elite']) {
  test(`signup form can create its own student doc — trial on ${plan}`, async () => {
    const uid = `new-${plan.toLowerCase()}`;
    await assertSucceeds(setDoc(doc(as(uid), `students/${uid}`), signupPayload(uid, plan)));
  });
}

test('signup form can create its own student doc — free tier (مجاني)', async () => {
  const uid = 'new-free';
  await assertSucceeds(setDoc(doc(as(uid), `students/${uid}`), signupPayload(uid, 'Free')));
});

test('سجل التجربة لازم يكون على القيم اللي بتحدّد الاستحقاق', async () => {
  const uid = 'forged-trial';
  const base = signupPayload(uid, 'Pro');

  // كود مزوّر جوّه سجل التجربة (كان بيتقبل قبل كده)
  await assertFails(
    setDoc(doc(as(uid), `students/${uid}`), {
      ...base,
      activationHistory: [{ ...base.activationHistory[0], code: 'CODE_PRO_1M' }]
    })
  );

  // مدّة تجربة أطول من المسموح
  await assertFails(
    setDoc(doc(as(uid), `students/${uid}`), {
      ...base,
      activationHistory: [{ ...base.activationHistory[0], durationDays: 9999 }]
    })
  );

  // باقة في السجل مختلفة عن الباقة الفعلية
  await assertFails(
    setDoc(doc(as(uid), `students/${uid}`), {
      ...base,
      activationHistory: [{ ...base.activationHistory[0], plan: 'Elite' }]
    })
  );

  // شهر مدفوع جوه سجل التجربة (الصفر هو الصح)
  await assertFails(
    setDoc(doc(as(uid), `students/${uid}`), {
      ...base,
      activationHistory: [{ ...base.activationHistory[0], durationMonths: 12 }]
    })
  );
});

test('a signup payload cannot grant itself admin or another owner', async () => {
  const uid = 'bad-1';
  await assertFails(setDoc(doc(as(uid), `students/${uid}`), { ...signupPayload(uid, 'Pro'), isAdmin: true }));
  await assertFails(setDoc(doc(as('someone-else'), 'students/other'), signupPayload('other', 'Pro')));
});

// المسار التاني للتسجيل: كود تفعيل. المعاملة بتكتب الطالب وتعلّم الكود Redeemed
// في نفس اللحظة، والقواعد بتتحقق من الاتنين بـgetAfter.
test('signup with an activation code creates the student and redeems the code', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'activationCodes/CODE1'), {
      code: 'CODE1', status: 'Active', plan: 'Basic', durationMonths: 3, maxDevices: 2
    });
  });
  const uid = 'new-code';
  const payload = {
    ...signupPayload(uid, 'Basic'),
    activationHistory: [{
      id: 'act-1', code: 'CODE1', plan: 'Basic', durationMonths: 3,
      activatedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 90 * 86400000).toISOString(),
      status: 'Active', paymentReference: 'VOUCHER-CODE1', paymentMethod: 'Activation Code'
    }]
  };
  delete payload.trialStartedAt;
  // كود ٣ شهور ⇒ تاريخ الانتهاء لازم يطابق مدة الكود
  payload.subscriptionExpiryDate = new Date(Date.now() + 90 * 86400000).toISOString();
  const db = as(uid);
  const { writeBatch } = await import('firebase/firestore');
  const batch = writeBatch(db);
  batch.set(doc(db, `students/${uid}`), payload);
  batch.update(doc(db, 'activationCodes/CODE1'), {
    status: 'Redeemed', redeemedByUid: uid, assignedStudentId: 'SSP-2026-0001',
    assignedStudentName: 'Name', redeemedAt: new Date().toISOString()
  });
  await assertSucceeds(batch.commit());
});

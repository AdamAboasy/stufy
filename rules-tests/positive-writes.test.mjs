// بيحمي المسارات الشرعية: كل كتابة سليمة لازم تنجح وتبقى نضيفة من رسالة
// «1000 expressions». الملف التاني (security-regressions) بيحمي المسارات
// المرفوضة، والاتنين بيتشغلوا مع بعض.
import { test, before, after, beforeEach } from 'node:test';
import { assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { createRulesEnv } from './harness/env.mjs';

let env;
before(async () => { env = await createRulesEnv(import.meta.url); });
after(async () => env?.cleanup());

const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();
const as = (uid) => env.authenticatedContext(uid, { email: `${uid}@x.com` }).firestore();

const studentDoc = (uid, extra = {}) => ({
  ownerUid: uid, email: `${uid}@x.com`, studentId: uid, fullName: 'S', isAdmin: false,
  status: 'Active', subscriptionPlan: 'Pro', registrationDate: '2026-01-01',
  subscriptionExpiryDate: iso(Date.now() + 30 * DAY), activationHistory: [{ code: 'OLD' }], ...extra
});

// أي رسالة «1000 expressions» أثناء كتابة سليمة = فشل، حتى لو الكتابة عدّت.
const EXPRESSION_LIMIT = /maximum of 1000 expressions/i;
let captured = [];
let originalError;
let originalWarn;

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'students/stu1'), studentDoc('stu1'));
    await setDoc(doc(db, 'activationCodes/M1'), {
      code: 'M1', status: 'Active', plan: 'Pro', durationMonths: 1, maxDevices: 2
    });
  });
  captured = [];
  originalError = console.error;
  originalWarn = console.warn;
  console.error = (...args) => { captured.push(args.map(String).join(' ')); };
  console.warn = (...args) => { captured.push(args.map(String).join(' ')); };
});

after(() => {
  if (originalError) console.error = originalError;
  if (originalWarn) console.warn = originalWarn;
});

const restoreLogs = () => {
  if (originalError) console.error = originalError;
  if (originalWarn) console.warn = originalWarn;
};

const assertNoExpressionLimit = () => {
  const hits = captured.filter((line) => EXPRESSION_LIMIT.test(line));
  if (hits.length) {
    throw new Error(`كتابة سليمة طلّعت رسالة حد التعبيرات:\n${hits.join('\n')}`);
  }
};

// بلوكات شكل الحقول السبعة: كل واحدة كتابة سليمة لوحدها
const fieldWrites = {
  quizResults: [{ id: 'q1', score: 4, total: 5, at: iso(Date.now()) }],
  mistakeNotebook: [{ questionId: 'x1', at: iso(Date.now()) }],
  lessonNotes: [{ lessonId: 'l1', text: 'ملاحظة', at: iso(Date.now()) }],
  placementDiagnostic: { lastAttemptAt: iso(Date.now()) },
  generatedPlan: { sessions: [{ id: 's1', lessonId: 'l1', date: '2026-12-22' }] },
  usage: {
    qDay: '2026-12-21', qCount: 3, examMonth: '2026-12', examMonthCount: 1,
    examWeek: '2026-W51', examWeekCount: 1, updatedAt: iso(Date.now())
  },
  presence: { screen: 'today', lessonId: 'l1', at: iso(Date.now()) }
};

for (const [field, value] of Object.entries(fieldWrites)) {
  test(`كتابة سليمة على ${field}`, async () => {
    const db = as('stu1');
    await assertSucceeds(updateDoc(doc(db, 'students/stu1'), { [field]: value }));
    assertNoExpressionLimit();
  });
}

test('كتابة سليمة على كل البلوكات في نفس العملية', async () => {
  const db = as('stu1');
  const patch = {};
  for (const [field, value] of Object.entries(fieldWrites)) patch[field] = value;
  await assertSucceeds(updateDoc(doc(db, 'students/stu1'), patch));
  assertNoExpressionLimit();
});

test('تجديد شرعي بكود: الاشتراك الساري بيتراكم عليه الشهر', async () => {
  const db = as('stu1');
  const batch = writeBatch(db);
  batch.update(doc(db, 'students/stu1'), {
    subscriptionPlan: 'Pro',
    subscriptionExpiryDate: iso(Date.now() + 60 * DAY),
    activationHistory: [{ code: 'M1' }, { code: 'OLD' }]
  });
  batch.update(doc(db, 'activationCodes/M1'), {
    status: 'Redeemed', redeemedByUid: 'stu1', assignedStudentId: 'SSP-1',
    assignedStudentName: 'S', redeemedAt: iso(Date.now())
  });
  await assertSucceeds(batch.commit());
  assertNoExpressionLimit();
});

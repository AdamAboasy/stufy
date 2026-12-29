// اختبارات انحدار للثغرات اللي المصفوفة لقيتها (٢٠ ديسمبر ٢٠٢٦).
// كل اختبار هنا بيفشل لو الثغرة رجعت، وبيتأكد إن المسار الشرعي لسه شغال.
import { test, before, after, beforeEach } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, writeBatch, getDoc, deleteDoc } from 'firebase/firestore';
import { createRulesEnv } from './harness/env.mjs';

let env;
before(async () => { env = await createRulesEnv(import.meta.url); });
after(async () => env?.cleanup());

const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();
const as = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@x.com`, ...claims }).firestore();

const studentDoc = (uid, extra = {}) => ({
  ownerUid: uid, email: `${uid}@x.com`, studentId: uid, fullName: 'S', isAdmin: false,
  status: 'Active', subscriptionPlan: 'Pro', registrationDate: '2026-01-01',
  subscriptionExpiryDate: iso(Date.now() + 30 * DAY),
  activationHistory: [{ code: 'OLD' }], ...extra
});

const seed = async (docs) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [path, data] of docs) await setDoc(doc(db, path), data);
  });
};

beforeEach(async () => {
  await env.clearFirestore();
  await seed([
    ['staff/root', { uid: 'root', email: 'root@x.com', role: 'SUPER_ADMIN' }],
    ['activationCodes/M1', { code: 'M1', status: 'Active', plan: 'Pro', durationMonths: 1, maxDevices: 2 }],
    ['activationCodes/Y1', { code: 'Y1', status: 'Active', plan: 'Pro', durationMonths: 12, maxDevices: 2 }],
    ['students/stu1', studentDoc('stu1')],
    ['students/susp', studentDoc('susp', { status: 'Suspended' })],
    ['students/elite1', studentDoc('elite1', { subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(Date.now() + 30 * DAY) })],
    ['students/old1', studentDoc('old1', { subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(Date.now() - 30 * DAY) })]
  ]);
});

// ---- ١) الاشتراك لازم يطابق مدة الكود ----
test('كود شهر واحد مايفتحش اشتراك لحد ٢٠٩٩', async () => {
  const db = as('stu1');
  const b = writeBatch(db);
  b.update(doc(db, 'students/stu1'), {
    subscriptionPlan: 'Pro', subscriptionExpiryDate: '2099-01-01T00:00:00.000Z',
    activationHistory: [{ code: 'M1' }, { code: 'OLD' }]
  });
  b.update(doc(db, 'activationCodes/M1'), { status: 'Redeemed', redeemedByUid: 'stu1' });
  await assertFails(b.commit());
});

test('كود شهر واحد بيدي شهر، وكود سنة بيدي سنة', async () => {
  const month = as('stu1');
  const b1 = writeBatch(month);
  // stu1 عنده اشتراك ساري بينتهي بعد ٣٠ يوم، والعميل (activationService) بيحسب
  // من تاريخ الانتهاء الحالي لما يكون لسه ساري، فشهر = +٦٠ يوم من دلوقتي.
  b1.update(doc(month, 'students/stu1'), {
    subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(Date.now() + 60 * DAY),
    activationHistory: [{ code: 'M1' }, { code: 'OLD' }]
  });
  b1.update(doc(month, 'activationCodes/M1'), { status: 'Redeemed', redeemedByUid: 'stu1' });
  await assertSucceeds(b1.commit());

  const year = as('stu2');
  const b2 = writeBatch(year);
  b2.set(doc(year, 'students/stu2'), studentDoc('stu2', {
    subscriptionExpiryDate: iso(Date.now() + 365 * DAY),
    activationHistory: [{ code: 'Y1' }]
  }));
  b2.update(doc(year, 'activationCodes/Y1'), { status: 'Redeemed', redeemedByUid: 'stu2' });
  await assertSucceeds(b2.commit());
});

// ---- ١أ) تجديد مبكر: المدة بتتراكم فوق اللي فاضل (pass 4) ----
test('تجديد قبل الانتهاء بشهر: كود شهر بيضيف شهر فوق اللي فاضل، ومش أكتر', async () => {
  // stu1 اشتراكه بينتهي بعد ٣٠ يوم. العميل بيحسب الانتهاء الجديد =
  // الانتهاء الحالي + مدة الكود، والقواعد لازم تقبل التراكم ده بالظبط.
  const db = as('stu1');
  const b = writeBatch(db);
  b.update(doc(db, 'students/stu1'), {
    subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(Date.now() + 60 * DAY),
    activationHistory: [{ code: 'M1' }, { code: 'OLD' }]
  });
  b.update(doc(db, 'activationCodes/M1'), { status: 'Redeemed', redeemedByUid: 'stu1' });
  await assertSucceeds(b.commit());
});

test('تجديد مبكر مايفتحش باب الزيادة: شهر فوق التراكم بيترفض', async () => {
  const db = as('stu1');
  const b = writeBatch(db);
  b.update(doc(db, 'students/stu1'), {
    subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(Date.now() + 120 * DAY),
    activationHistory: [{ code: 'M1' }, { code: 'OLD' }]
  });
  b.update(doc(db, 'activationCodes/M1'), { status: 'Redeemed', redeemedByUid: 'stu1' });
  await assertFails(b.commit());
});

// ---- ١ب) مستند قديم من غير تاريخ انتهاء: منتهي، بس يقدر يجدد عادي ----
test('مستند مدفوع من غير subscriptionExpiryDate بيتعامل كمنتهي ويقدر يجدد', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'students/legacy'), {
      ownerUid: 'legacy', email: 'legacy@x.com', studentId: 'legacy', fullName: 'L', isAdmin: false,
      status: 'Active', subscriptionPlan: 'Elite', registrationDate: '2026-01-01',
      activationHistory: [{ code: 'OLD' }]
    });
    await setDoc(doc(db, 'parents/parL'), {
      uid: 'parL', email: 'parL@x.com', status: 'active', studentIds: ['legacy'],
      createdByUid: 'legacy', inviteCode: 'PAR-L', nameAr: 'ولي', nameEn: 'P', phone: '01012345678'
    });
  });
  // ولي الأمر مايشوفش طالب اشتراكه مالوش تاريخ (يعني منتهي)
  await assertFails((await import('firebase/firestore')).getDoc(
    doc(env.authenticatedContext('parL', { email: 'parL@x.com', email_verified: true }).firestore(), 'students/legacy')
  ));
  // بس الطالب نفسه يقدر يجدد بكود عادي من غير ما يتقفل
  const db = as('legacy');
  const b = writeBatch(db);
  b.update(doc(db, 'students/legacy'), {
    subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(Date.now() + 30 * DAY),
    activationHistory: [{ code: 'M1' }, { code: 'OLD' }]
  });
  b.update(doc(db, 'activationCodes/M1'), { status: 'Redeemed', redeemedByUid: 'legacy' });
  await assertSucceeds(b.commit());
});

// ---- ٢) التجديد مايفكّش الإيقاف ----
test('طالب موقوف مايفكّش الإيقاف بكود تجديد', async () => {
  const db = as('susp');
  const b = writeBatch(db);
  b.update(doc(db, 'students/susp'), {
    subscriptionPlan: 'Pro', status: 'Active', subscriptionExpiryDate: iso(Date.now() + 30 * DAY),
    activationHistory: [{ code: 'M1' }, { code: 'OLD' }]
  });
  b.update(doc(db, 'activationCodes/M1'), { status: 'Redeemed', redeemedByUid: 'susp' });
  await assertFails(b.commit());
});

// ---- ٣) اشتراك منتهي مبيعملش دعوة ولي أمر ----
test('اشتراك Elite منتهي مبيعملش دعوة ولي أمر، والساري بيعمل', async () => {
  const invite = (uid) => ({
    code: `PAR-${uid}-0000-0000-0000`, studentId: uid, createdByUid: uid, status: 'pending',
    email: 'p@x.com', nameAr: 'ولي', nameEn: 'Parent', phone: '01012345678',
    expiresAt: iso(Date.now() + 20 * DAY)
  });
  await assertFails(setDoc(doc(as('old1'), 'parentInvites/PAR-old1-0000-0000-0000'), invite('old1')));
  await assertSucceeds(setDoc(doc(as('elite1'), 'parentInvites/PAR-elite1-0000-0000-0000'), invite('elite1')));
});

// ---- ٤) سجل التدقيق مربوط بصاحبه ----
test('الطالب مايكتبش سجل تدقيق باسم أدمن تاني', async () => {
  const log = (extra = {}) => ({
    id: 'l1', adminId: 'root', adminName: 'Root', targetStudentId: 'stu1', studentName: 'S',
    actionSource: 'STUDENT', changedField: 'plan', oldValue: 'a', newValue: 'b', reason: 'r',
    timestamp: '2026-12-20', ...extra
  });
  await assertFails(setDoc(doc(as('stu1'), 'auditLogs/l1'), log()));
  // الشكل اللي التطبيق بيكتبه فعلًا: SYSTEM-AUTH وهدفه ملفه هو
  await assertSucceeds(setDoc(doc(as('stu1'), 'auditLogs/l2'), log({ id: 'l2', adminId: 'SYSTEM-AUTH', targetStudentId: 'stu1' })));
  // وسجل على طالب تاني مرفوض
  await assertFails(setDoc(doc(as('stu1'), 'auditLogs/l3'), log({ id: 'l3', adminId: 'SYSTEM-AUTH', targetStudentId: 'elite1' })));
});

// ---- ٥) الكود مايتحرقش ولا يتكتب عليه حقول ----
test('الكود مايتحرقش لوحده ومايقبلش حقول زيادة', async () => {
  const bare = as('stu1');
  await assertFails(updateDoc(doc(bare, 'activationCodes/M1'), { status: 'Redeemed', redeemedByUid: 'stu1' }));

  const extra = as('stu1');
  const b = writeBatch(extra);
  b.update(doc(extra, 'students/stu1'), {
    subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(Date.now() + 30 * DAY),
    activationHistory: [{ code: 'M1' }, { code: 'OLD' }]
  });
  b.update(doc(extra, 'activationCodes/M1'), { status: 'Redeemed', redeemedByUid: 'stu1', plan: 'Elite' });
  await assertFails(b.commit());

  // والشكل الحقيقي للتطبيق (assignedStudentId/Name + redeemedAt) بيعدي
  const ok = as('stu1');
  const b2 = writeBatch(ok);
  // نفس حساب العميل: الاشتراك الساري بيتراكم عليه الشهر (+٦٠ يوم)
  b2.update(doc(ok, 'students/stu1'), {
    subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(Date.now() + 60 * DAY),
    activationHistory: [{ code: 'M1' }, { code: 'OLD' }]
  });
  b2.update(doc(ok, 'activationCodes/M1'), {
    status: 'Redeemed', redeemedByUid: 'stu1', assignedStudentId: 'SSP-1',
    assignedStudentName: 'S', redeemedAt: iso(Date.now())
  });
  await assertSucceeds(b2.commit());
});


// ---- ٥) حقول الليلة الأخيرة: دفتر الأخطاء وحالة تحديد المستوى (pass 6) ----
test('دفتر الأخطاء بسقف ٢٠٠ وحالة تحديد المستوى بمفاتيح وتواريخ محدودة بس', async () => {
  const db = as('stu1');
  const entry = { questionId: 'q1', lessonId: 'L1', prompt: 'p', answer: 'a' };
  await assertSucceeds(updateDoc(doc(db, 'students/stu1'), {
    mistakeNotebook: [entry],
    placementDiagnostic: { lastAttemptAt: iso(Date.now()) }
  }));
  await assertFails(updateDoc(doc(db, 'students/stu1'), {
    mistakeNotebook: Array.from({ length: 201 }, () => entry)
  }));
  await assertFails(updateDoc(doc(db, 'students/stu1'), {
    placementDiagnostic: { lastAttemptAt: iso(Date.now()), score: 90 }
  }));
  await assertFails(updateDoc(doc(db, 'students/stu1'), {
    placementDiagnostic: { skippedAt: 'x'.repeat(5000) }
  }));
  // طالب تاني ما يلمسش دفتر أخطاء غيره
  const other = as('stu2');
  await assertFails(updateDoc(doc(other, 'students/stu1'), { mistakeNotebook: [] }));
});

// ---- الإجابات المحمية: سيرفر بس (مش العميل) ----
// إجابات بنوك الأسئلة كانت بتتنزل ساكنة مع ملف البنك، فأي حد على النت كان
// بياخد مفتاح الإجابات كامل. دلوقتي هي في `protectedQuestions`، ومفيش ولا
// عميل يقدر يقراها أو يعدّلها — السيرفر بس (بحساب الخدمة اللي بيتجاوز القواعد).
test('العميل ميقدرش يقرا ولا يكتب إجابات الأسئلة المحمية', async () => {
  await seed([
    ['protectedQuestions/g|sec-1|arabic|ar__0', {
      bankId: 'g|sec-1|arabic|ar', chunk: 0, questions: 1, payload: '{"q1":{"answer":"x"}}'
    }]
  ]);
  for (const uid of ['stu1', 'root']) {
    const db = as(uid);
    await assertFails(getDoc(doc(db, 'protectedQuestions/g|sec-1|arabic|ar__0')));
    await assertFails(setDoc(doc(db, 'protectedQuestions/hack'), { payload: '{}' }));
    await assertFails(updateDoc(doc(db, 'protectedQuestions/g|sec-1|arabic|ar__0'), { payload: '{}' }));
    await assertFails(deleteDoc(doc(db, 'protectedQuestions/g|sec-1|arabic|ar__0')));
  }
});

// ---- ٦) حدود حقول الطالب الجديدة: خطة وتذكير وعدّادات ونبضة (pass 10) ----
test('جلسات الخطة والتذكير والعدّادات والنبضة بشكل وحجم محدودين', async () => {
  const db = as('stu1');
  await assertSucceeds(updateDoc(doc(db, 'students/stu1'), {
    generatedPlan: { id: 'p1', sessions: [{ id: 's1', date: '2026-12-21' }] },
    reminder: { enabled: true, time: '19:00', restDays: [5], timeZone: 'Africa/Cairo' },
    usage: { qDay: '2026-12-21', qCount: 3, examMonth: '2026-12', examMonthCount: 1, updatedAt: iso(Date.now()) },
    presence: { screen: 'home', at: iso(Date.now()) }
  }));
  await assertFails(updateDoc(doc(db, 'students/stu1'), {
    generatedPlan: { id: 'p1', sessions: Array.from({ length: 5001 }, (_, i) => ({ id: `s${i}` })) }
  }));
  await assertFails(updateDoc(doc(db, 'students/stu1'), {
    reminder: { enabled: true, time: '19:00', restDays: 'Friday' }
  }));
  await assertFails(updateDoc(doc(db, 'students/stu1'), {
    usage: { qDay: '2026-12-21', qCount: 3, note: 'x'.repeat(5000) }
  }));
  await assertFails(updateDoc(doc(db, 'students/stu1'), {
    presence: { screen: 'home', at: iso(Date.now()), score: 90 }
  }));
});

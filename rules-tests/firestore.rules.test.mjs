// اختبارات قواعد Firestore على الـ Emulator.
// التشغيل المحلي:  cd rules-tests && npm i && cd .. &&
//   npx firebase-tools emulators:exec --only firestore --project demo-study "node --test rules-tests/*.test.mjs"
import { test, before, after, beforeEach } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { createRulesEnv } from './harness/env.mjs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, writeBatch, serverTimestamp } from 'firebase/firestore';

let env;

before(async () => {
  // projectId فريد للملف: الملفات بتشتغل بالتوازي على نفس الـemulator
  env = await createRulesEnv(import.meta.url);
});
after(async () => env?.cleanup());

const student = (uid, extra = {}) => ({
  ownerUid: uid, email: `${uid}@x.com`, studentId: uid, fullName: 'Name', isAdmin: false,
  status: 'Active', subscriptionPlan: 'monthly', activationHistory: [{ code: 'OLD' }],
  // تاريخ الانتهاء بقى إلزامي بعد ربط الاشتراك بمدة الكود
  subscriptionExpiryDate: new Date(Date.now() + 30 * 86400000).toISOString(),
  registrationDate: '2026-01-01', ...extra
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'staff/root'), { uid: 'root', email: 'root@x.com', role: 'SUPER_ADMIN' });
    await setDoc(doc(db, 'staff/adm'), { uid: 'adm', email: 'adm@x.com', role: 'STUDENT_ADMIN' });
    await setDoc(doc(db, 'students/stu1'), student('stu1'));
    await setDoc(doc(db, 'students/stu3'), student('stu3'));
    await setDoc(doc(db, 'teachers/t1'), {
      uid: 't1', email: 't1@x.com', name: 'Teacher One', subjects: ['ict'], status: 'active',
      createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z'
    });
    await setDoc(doc(db, 'teachers/t2'), {
      uid: 't2', email: 't2@x.com', name: 'Teacher Two', subjects: ['math'], status: 'stopped',
      createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z'
    });
    await setDoc(doc(db, 'activationCodes/CODE1'), {
      code: 'CODE1', status: 'Active', plan: 'monthly', durationMonths: 1, maxDevices: 2
    });
  });
});

const as = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@x.com`, ...claims }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

test('anonymous cannot read students', async () => {
  await assertFails(getDoc(doc(anon(), 'students/stu1')));
});

test('student reads own doc but not another student', async () => {
  await assertSucceeds(getDoc(doc(as('stu1'), 'students/stu1')));
  await assertFails(getDoc(doc(as('stu1'), 'students/stu3')));
});

test('student cannot change subscription, status or admin flag', async () => {
  const db = as('stu1');
  await assertFails(updateDoc(doc(db, 'students/stu1'), { subscriptionPlan: 'yearly' }));
  await assertFails(updateDoc(doc(db, 'students/stu1'), { status: 'Active', isAdmin: true }));
  await assertFails(updateDoc(doc(db, 'students/stu1'), { subscriptionExpiryDate: '2099-01-01' }));
});

test('student cannot edit the registered devices list (device limit tamper)', async () => {
  await assertFails(updateDoc(doc(as('stu1'), 'students/stu1'), { registeredDevices: [] }));
  await assertSucceeds(updateDoc(doc(as('adm'), 'students/stu1'), { registeredDevices: [] }));
});

test('student can update ordinary fields of own doc', async () => {
  await assertSucceeds(updateDoc(doc(as('stu1'), 'students/stu1'), { fullName: 'New Name' }));
});

test('student can write own presence heartbeat, and nothing else rides along with it', async () => {
  const db = as('stu1');
  await assertSucceeds(
    updateDoc(doc(db, 'students/stu1'), { presence: { screen: 'curriculum', at: '2026-12-16T20:00:00.000Z' } })
  );
  await assertSucceeds(
    updateDoc(doc(db, 'students/stu1'), { presence: { screen: 'exam', at: '2026-12-16T20:05:00.000Z' } })
  );
  // النبضة مش باب خلفي: معاها حقل مقفول = مرفوض
  await assertFails(
    updateDoc(doc(db, 'students/stu1'), {
      presence: { screen: 'home', at: '2026-12-16T20:10:00.000Z' },
      subscriptionPlan: 'yearly'
    })
  );
  // ومش بيتكتب على ملف طالب تاني
  await assertFails(
    updateDoc(doc(db, 'students/stu3'), { presence: { screen: 'home', at: '2026-12-16T20:15:00.000Z' } })
  );
});

test('student can write own usage counters, and nothing else rides along with it', async () => {
  const db = as('stu1');
  // عدّادات الباقة (أسئلة اليوم + امتحانات الشهر والأسبوع) بيكتبها التطبيق
  // بحقل `usage` لوحده، والقواعد الحالية بتسمح بكده من غير أي تعديل.
  await assertSucceeds(
    updateDoc(doc(db, 'students/stu1'), {
      usage: {
        qDay: '2026-12-18', qCount: 12,
        examMonth: '2026-12', examMonthCount: 1,
        examWeek: '2026-12-12', examWeekCount: 1
      }
    })
  );
  // العدّاد مش باب خلفي: معاه حقل مقفول = مرفوض
  await assertFails(
    updateDoc(doc(db, 'students/stu1'), {
      usage: { qDay: '2026-12-18', qCount: 0 },
      subscriptionPlan: 'Elite'
    })
  );
  // ومش بيتكتب على ملف طالب تاني
  await assertFails(
    updateDoc(doc(db, 'students/stu3'), { usage: { qDay: '2026-12-18', qCount: 1 } })
  );
});

test('student cannot update another student', async () => {
  await assertFails(updateDoc(doc(as('stu1'), 'students/stu3'), { fullName: 'Hacked' }));
});

test('student cannot create a staff doc with an admin role', async () => {
  await assertFails(setDoc(doc(as('stu1'), 'staff/stu1'), { uid: 'stu1', email: 'stu1@x.com', role: 'SUPER_ADMIN', studentId: 'stu1', updatedAt: 1 }));
});

test('student can link only a STUDENT role for self (after student doc exists)', async () => {
  await assertSucceeds(setDoc(doc(as('stu1'), 'staff/stu1'), { uid: 'stu1', email: 'stu1@x.com', role: 'STUDENT', studentId: 'stu1', updatedAt: 1 }));
});

test('admin reads students; only super admin deletes', async () => {
  await assertSucceeds(getDoc(doc(as('adm'), 'students/stu1')));
  await assertFails(deleteDoc(doc(as('adm'), 'students/stu1')));
  await assertSucceeds(deleteDoc(doc(as('root'), 'students/stu1')));
});

test('appMeta is public to read, super admin only to write', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'appMeta/config')));
  await assertFails(setDoc(doc(as('adm'), 'appMeta/config'), { a: 1 }));
  await assertSucceeds(setDoc(doc(as('root'), 'appMeta/config'), { a: 1 }));
});

test('activation codes: public get, admin-only list, super-admin create', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'activationCodes/CODE1')));
  await assertFails(getDocs(collection(as('stu1'), 'activationCodes')));
  await assertSucceeds(getDocs(collection(as('adm'), 'activationCodes')));
  const fresh = { code: 'NEW', status: 'Active', plan: 'monthly', durationMonths: 1, maxDevices: 2 };
  await assertFails(setDoc(doc(as('adm'), 'activationCodes/NEW'), fresh));
  await assertSucceeds(setDoc(doc(as('root'), 'activationCodes/NEW'), fresh));
});

test('self-registration without redeeming a code is rejected', async () => {
  await assertFails(setDoc(doc(as('stu2'), 'students/stu2'), student('stu2', { activationHistory: [{ code: 'CODE1' }] })));
});

test('self-registration with a real Active code (same batch) succeeds, once', async () => {
  const db = as('stu2');
  const batch = writeBatch(db);
  batch.update(doc(db, 'activationCodes/CODE1'), { status: 'Redeemed', redeemedByUid: 'stu2' });
  batch.set(doc(db, 'students/stu2'), student('stu2', { activationHistory: [{ code: 'CODE1' }] }));
  await assertSucceeds(batch.commit());

  // نفس الكود تاني لطالب تاني لازم يفشل
  const db4 = as('stu4');
  const b2 = writeBatch(db4);
  b2.update(doc(db4, 'activationCodes/CODE1'), { status: 'Redeemed', redeemedByUid: 'stu4' });
  b2.set(doc(db4, 'students/stu4'), student('stu4', { activationHistory: [{ code: 'CODE1' }] }));
  await assertFails(b2.commit());
});

test('registering as admin or with a mismatched plan is rejected', async () => {
  const db = as('stu2');
  const b = writeBatch(db);
  b.update(doc(db, 'activationCodes/CODE1'), { status: 'Redeemed', redeemedByUid: 'stu2' });
  b.set(doc(db, 'students/stu2'), student('stu2', { isAdmin: true, activationHistory: [{ code: 'CODE1' }] }));
  await assertFails(b.commit());

  const db5 = as('stu5');
  const b2 = writeBatch(db5);
  b2.update(doc(db5, 'activationCodes/CODE1'), { status: 'Redeemed', redeemedByUid: 'stu5' });
  b2.set(doc(db5, 'students/stu5'), student('stu5', { subscriptionPlan: 'yearly', activationHistory: [{ code: 'CODE1' }] }));
  await assertFails(b2.commit());
});

test('audit logs: students may only write STUDENT-sourced entries; nobody edits', async () => {
  const log = {
    id: 'l1', adminId: 'SYSTEM-AUTH', adminName: 'Registration System', targetStudentId: 'stu1', studentName: 'N',
    actionSource: 'STUDENT', changedField: 'x', oldValue: 'a', newValue: 'b', reason: 'r', timestamp: '2026-01-01'
  };
  await assertSucceeds(setDoc(doc(as('stu1'), 'auditLogs/l1'), log));
  await assertFails(setDoc(doc(as('stu1'), 'auditLogs/l3'), { ...log, extra: 'x' }));
  await assertFails(setDoc(doc(as('stu1'), 'auditLogs/l4'), { ...log, reason: 'x'.repeat(500) }));
  await assertFails(setDoc(doc(as('stu1'), 'auditLogs/l5'), { ...log, oldValue: 'x'.repeat(500) }));
  await assertFails(setDoc(doc(as('stu1'), 'auditLogs/l6'), { ...log, studentName: 'x'.repeat(300) }));
  await assertFails(setDoc(doc(as('stu1'), 'auditLogs/l2'), { actionSource: 'ADMIN' }));
  await assertFails(getDoc(doc(as('stu1'), 'auditLogs/l1')));
  await assertFails(updateDoc(doc(as('root'), 'auditLogs/l1'), { x: 1 }));
});

test('bookFiles are closed to everyone', async () => {
  await assertFails(getDoc(doc(as('root'), 'bookFiles/x')));
});

// ---- إجابات بنوك الأسئلة: السيرفر بس ----
// الإجابات كانت بتتنزل ساكنة مع ملف البنك (يعني متاحة للعموم). دلوقتي هي في
// `protectedQuestions`، ومفيش ولا عميل يقدر يقراها أو يكتبها — حتى السوبر أدمن
// من المتصفح. السيرفر بس (بحساب الخدمة اللي بيتجاوز القواعد) هو اللي بيقراها.
test('protected question answers are closed to every client', async () => {
  for (const uid of ['stu1', 'root']) {
    await assertFails(getDoc(doc(as(uid), 'protectedQuestions/g|sec-1|arabic|ar__0')));
    await assertFails(setDoc(doc(as(uid), 'protectedQuestions/hack'), { payload: '{}' }));
    await assertFails(updateDoc(doc(as(uid), 'protectedQuestions/g|sec-1|arabic|ar__0'), { payload: '{}' }));
    await assertFails(deleteDoc(doc(as(uid), 'protectedQuestions/g|sec-1|arabic|ar__0')));
  }
});

// ---- تسجيل «مستني كود التفعيل» ----
const pending = (uid, extra = {}) => ({
  ownerUid: uid, email: `${uid}@x.com`, studentId: 'STU-1', fullName: 'N', isAdmin: false,
  status: 'Active', subscriptionPlan: 'Free', activationPending: true, activationHistory: [],
  registrationDate: '2026-01-01', ...extra
});

test('student can create own pending (Free, no code) profile', async () => {
  await assertSucceeds(setDoc(doc(as('newbie'), 'students/newbie'), pending('newbie')));
});

test('pending create cannot grant a paid plan, admin flag, history or another uid', async () => {
  const db = as('newbie');
  await assertFails(setDoc(doc(db, 'students/newbie'), pending('newbie', { subscriptionPlan: 'Elite' })));
  await assertFails(setDoc(doc(db, 'students/newbie'), pending('newbie', { isAdmin: true })));
  await assertFails(setDoc(doc(db, 'students/newbie'), pending('newbie', { activationHistory: [{ code: 'X' }] })));
  await assertFails(setDoc(doc(db, 'students/newbie'), pending('newbie', { activationPending: false })));
  await assertFails(setDoc(doc(as('other'), 'students/newbie'), pending('newbie')));
});

test('pending student cannot clear the flag or upgrade without a code', async () => {
  await env.withSecurityRulesDisabled(async ctx => setDoc(doc(ctx.firestore(), 'students/pend'), pending('pend')));
  const db = as('pend');
  await assertFails(updateDoc(doc(db, 'students/pend'), { activationPending: false }));
  await assertFails(updateDoc(doc(db, 'students/pend'), { subscriptionPlan: 'Elite' }));
  await assertSucceeds(updateDoc(doc(db, 'students/pend'), { fullName: 'Edited' }));
});

test('pending student activates by redeeming a real code (flag cleared in the same batch)', async () => {
  await env.withSecurityRulesDisabled(async ctx => setDoc(doc(ctx.firestore(), 'students/pend'), pending('pend')));
  const db = as('pend');
  const b = writeBatch(db);
  b.update(doc(db, 'students/pend'), {
    subscriptionPlan: 'monthly', activationPending: false, activationHistory: [{ code: 'CODE1' }],
    subscriptionExpiryDate: new Date(Date.now() + 30 * 86400000).toISOString()
  });
  b.update(doc(db, 'activationCodes/CODE1'), { status: 'Redeemed', redeemedByUid: 'pend' });
  await assertSucceeds(b.commit());
});

// ---- انتهاء صلاحية دعوة الأدمن ----
// التوكن عند التطبيق ٣٢ حرف بالظبط (inviteForMe بيتحقق من الطول)، فالاختبارات بتستخدم نفس الشكل.
const iso = ms => new Date(ms).toISOString();
const tok = seed => seed.padEnd(32, 'x');
const invite = (email, expiresAt) => ({
  email, role: 'SUPER_ADMIN', status: 'pending', createdAt: iso(Date.now() - 60_000), expiresAt
});
const redeem = uid => ({ status: 'redeemed', redeemedBy: uid, redeemedAt: iso(Date.now()) });

test('دعوة منتهية: المدعو ما يقدرش يعلّمها redeemed', async () => {
  const t = tok('expired1');
  await env.withSecurityRulesDisabled(async ctx =>
    setDoc(doc(ctx.firestore(), `adminInvites/${t}`), invite('inv@x.com', iso(Date.now() - 86_400_000)))
  );
  await assertFails(updateDoc(doc(as('inv'), `adminInvites/${t}`), redeem('inv')));
});

test('دعوة سارية: المدعو بيعلّمها redeemed عادي', async () => {
  const t = tok('live1');
  await env.withSecurityRulesDisabled(async ctx =>
    setDoc(doc(ctx.firestore(), `adminInvites/${t}`), invite('inv@x.com', iso(Date.now() + 86_400_000)))
  );
  await assertSucceeds(updateDoc(doc(as('inv'), `adminInvites/${t}`), redeem('inv')));
});

test('دعوة منتهية ما بتعملش سوبر أدمن: نفس الـbatch بتاع التطبيق مرفوض، والسارية مقبولة', async () => {
  const expired = tok('expired2');
  const live = tok('live2');
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, `adminInvites/${expired}`), invite('inv@x.com', iso(Date.now() - 86_400_000)));
    await setDoc(doc(db, `adminInvites/${live}`), invite('inv@x.com', iso(Date.now() + 86_400_000)));
  });

  // نفس شكل `redeemAdminInvite` في src/lib/invites.ts: ملف الموظف + تعليم الدعوة في batch واحد
  const staff = token => ({ uid: 'inv', email: 'inv@x.com', role: 'SUPER_ADMIN', inviteToken: token });

  const dbExpired = as('inv');
  const bExpired = writeBatch(dbExpired);
  bExpired.set(doc(dbExpired, 'staff/inv'), staff(expired));
  bExpired.update(doc(dbExpired, `adminInvites/${expired}`), redeem('inv'));
  await assertFails(bExpired.commit());

  const dbLive = as('inv');
  const bLive = writeBatch(dbLive);
  bLive.set(doc(dbLive, 'staff/inv'), staff(live));
  bLive.update(doc(dbLive, `adminInvites/${live}`), redeem('inv'));
  await assertSucceeds(bLive.commit());
});

/* ============================================================
   Parents (دعوة ولي الأمر وحسابه)
   ------------------------------------------------------------
   المطلوب إثباته: الكود هو التصريح، ولي الأمر بيشوف ملف ابنه هو بس،
   والوصول بيتأكد مع كل قراءة (تأكيد الإيميل + الربط + الباقة).
   ============================================================ */

const elite = (uid, extra = {}) => student(uid, { subscriptionPlan: 'Elite', ...extra });
const FUTURE = new Date(Date.now() + 5 * 86_400_000).toISOString();
const PAST = new Date(Date.now() - 86_400_000).toISOString();

const inviteDoc = (code, extra = {}) => ({
  code,
  studentId: 'elite1',
  email: 'parent1@x.com',
  nameAr: 'محمد أحمد',
  nameEn: 'Mohamed Ahmed',
  phone: '01012345678',
  status: 'pending',
  createdByUid: 'elite1',
  expiresAt: FUTURE,
  ...extra
});

const parentRecord = (uid, extra = {}) => ({
  uid,
  email: `${uid}@x.com`,
  nameAr: 'محمد أحمد',
  nameEn: 'Mohamed Ahmed',
  phone: '01012345678',
  studentIds: ['elite1'],
  createdByUid: 'elite1',
  inviteCode: 'CODE1',
  status: 'active',
  ...extra
});

const seedParents = async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'students/elite1'), elite('elite1'));
    await setDoc(doc(db, 'students/elite2'), elite('elite2'));
    await setDoc(doc(db, 'students/pro1'), student('pro1', { subscriptionPlan: 'Pro' }));
    await setDoc(doc(db, 'parentInvites/CODE1'), inviteDoc('CODE1'));
  });
};

/** حساب ولي أمر موجود بالفعل (بعد ما استخدم الكود) — للقراءة والإلغاء */
const seedLinkedParent = async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'parents/parent1'), parentRecord('parent1'));
  });
};

test('ولي الأمر بيقرا ملف ابنه (بطل) لما إيميله متأكد', async () => {
  await seedParents();
  await seedLinkedParent();
  await assertSucceeds(getDoc(doc(as('parent1', { email_verified: true }), 'students/elite1')));
});

test('من غير تأكيد الإيميل مفيش وصول خالص', async () => {
  await seedParents();
  await seedLinkedParent();
  await assertFails(getDoc(doc(as('parent1', { email_verified: false }), 'students/elite1')));
  await assertFails(getDoc(doc(as('parent1'), 'students/elite1')));
});

test('الوصول بيتأكد مع كل قراءة: ربط ملغي أو باقة مش بطل = مفيش وصول', async () => {
  await seedParents();
  await seedLinkedParent();

  // طالب على باقة Pro: حتى لو فيه ربط قديم، مفيش وصول
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'parents/parent1'), parentRecord('parent1', { studentIds: ['elite1', 'pro1'] }));
  });
  await assertFails(getDoc(doc(as('parent1', { email_verified: true }), 'students/pro1')));

  // الربط اتلغى
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'parents/parent1'), parentRecord('parent1', { status: 'revoked' }));
  });
  await assertFails(getDoc(doc(as('parent1', { email_verified: true }), 'students/elite1')));
});

test('ولي الأمر مابيشوفش طالب تاني ولا القايمة كلها، ومابيكتبش على ملف ابنه', async () => {
  await seedParents();
  await seedLinkedParent();
  const db = () => as('parent1', { email_verified: true });

  await assertFails(getDoc(doc(db(), 'students/elite2')));
  await assertFails(getDocs(collection(db(), 'students')));
  await assertFails(updateDoc(doc(db(), 'students/elite1'), { fullNameAr: 'اسم تاني' }));
  await assertFails(updateDoc(doc(db(), 'students/elite1'), { generatedPlan: null }));
});

test('مستند ولي الأمر: صاحبه بس + الأدمن، ومفيش قايمة', async () => {
  await seedParents();
  await seedLinkedParent();
  await assertSucceeds(getDoc(doc(as('parent1', { email_verified: true }), 'parents/parent1')));
  await assertFails(getDoc(doc(as('elite2'), 'parents/parent1')));
  await assertFails(getDocs(collection(as('parent1', { email_verified: true }), 'parents')));
  await assertFails(getDoc(doc(anon(), 'parents/parent1')));
});

test('طالب بطل بيعمل دعوة لنفسه، ومابيعملهاش لطالب تاني ولا وهو مش بطل', async () => {
  await seedParents();

  await assertSucceeds(setDoc(doc(as('elite1'), 'parentInvites/MINE1'), inviteDoc('MINE1')));
  await assertFails(setDoc(doc(as('elite1'), 'parentInvites/MINE2'), inviteDoc('MINE2', { studentId: 'elite2' })));
  await assertFails(setDoc(doc(as('pro1'), 'parentInvites/MINE3'), inviteDoc('MINE3', { studentId: 'pro1', createdByUid: 'pro1' })));
  await assertFails(setDoc(doc(as('elite1'), 'parentInvites/MINE4'), inviteDoc('MINE4', { status: 'redeemed' })));
});

test('ولي الأمر بيفتح حسابه بكوده: نفس الإيميل + تعليم الدعوة في نفس العملية', async () => {
  await seedParents();
  // الكود متسجل على parent1@x.com، والحساب parent1 إيميله parent1@x.com
  const db = as('parent1', { email_verified: false });
  const b = writeBatch(db);
  b.set(doc(db, 'parents/parent1'), parentRecord('parent1'));
  b.update(doc(db, 'parentInvites/CODE1'), { status: 'redeemed', redeemedByUid: 'parent1' });
  await assertSucceeds(b.commit());
});

test('الكود مايفتحش حساب بإيميل تاني، ولا بيربط طالب غير اللي في الدعوة', async () => {
  await seedParents();

  // حساب مختلف عن إيميل الدعوة
  const other = as('elite2', { email_verified: false });
  const bOther = writeBatch(other);
  bOther.set(doc(other, 'parents/elite2'), parentRecord('elite2', { email: 'elite2@x.com' }));
  bOther.update(doc(other, 'parentInvites/CODE1'), { status: 'redeemed', redeemedByUid: 'elite2' });
  await assertFails(bOther.commit());

  // نفس الإيميل بس مربوط بطالب تاني
  const wrongStudent = as('parent1', { email_verified: false });
  const bWrong = writeBatch(wrongStudent);
  bWrong.set(doc(wrongStudent, 'parents/parent1'), parentRecord('parent1', { studentIds: ['elite2'] }));
  bWrong.update(doc(wrongStudent, 'parentInvites/CODE1'), { status: 'redeemed', redeemedByUid: 'parent1' });
  await assertFails(bWrong.commit());
});

test('دعوة منتهية مايفتحش بيها حساب', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'students/elite1'), elite('elite1'));
    await setDoc(doc(ctx.firestore(), 'parentInvites/OLD1'), inviteDoc('OLD1', { expiresAt: PAST }));
  });

  const db = as('parent1', { email_verified: false });
  const b = writeBatch(db);
  b.set(doc(db, 'parents/parent1'), parentRecord('parent1', { inviteCode: 'OLD1' }));
  b.update(doc(db, 'parentInvites/OLD1'), { status: 'redeemed', redeemedByUid: 'parent1' });
  await assertFails(b.commit());
});

test('الطالب بيلغي الدعوة، وغير الطالب مايقدرش', async () => {
  await seedParents();
  await assertFails(updateDoc(doc(as('elite2'), 'parentInvites/CODE1'), { status: 'revoked' }));
  await assertSucceeds(updateDoc(doc(as('elite1'), 'parentInvites/CODE1'), { status: 'revoked' }));
});

test('الطالب بيلغي وصول ولي الأمر فيقفل فورًا', async () => {
  await seedParents();
  await seedLinkedParent();
  await assertFails(updateDoc(doc(as('elite2'), 'parents/parent1'), { status: 'revoked' }));
  await assertSucceeds(updateDoc(doc(as('elite1'), 'parents/parent1'), { status: 'revoked' }));
  await assertFails(getDoc(doc(as('parent1', { email_verified: true }), 'students/elite1')));
});

test('مفيش حد غير السوبر أدمن بيمسح مستند ولي أمر أو دعوة', async () => {
  await seedParents();
  await seedLinkedParent();
  await assertFails(deleteDoc(doc(as('parent1', { email_verified: true }), 'parents/parent1')));
  await assertSucceeds(deleteDoc(doc(as('root'), 'parents/parent1')));
  await assertFails(deleteDoc(doc(as('elite1'), 'parentInvites/CODE1')));
});

// ---- تجربة أسبوعين (١٤ يوم): تاريخ الانتهاء لازم يتقيّد ----
// نفس shape التجربة اللي التطبيق بيكتبه بالظبط (src/App.tsx):
// كود ثابت TRIAL، صفر شهور، وTRIAL_DAYS أيام.
const trial = (uid, expiresInMs, extra = {}) => ({
  ownerUid: uid, email: `${uid}@x.com`, studentId: 'STU-T', fullName: 'T', isAdmin: false,
  status: 'Active', subscriptionPlan: 'Elite',
  subscriptionExpiryDate: new Date(Date.now() + expiresInMs).toISOString(),
  activationHistory: [{
    code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 14,
    isTrial: true, status: 'Active'
  }],
  trialStartedAt: serverTimestamp(), registrationDate: '2026-01-01', ...extra
});

test('trial signup with a 14-day expiry is allowed', async () => {
  await assertSucceeds(setDoc(doc(as('t1'), 'students/t1'), trial('t1', 14 * 86400000)));
});

test('trial signup cannot set a far-future expiry (free forever)', async () => {
  await assertFails(setDoc(doc(as('t2'), 'students/t2'), trial('t2', 3650 * 86400000)));
  await assertFails(setDoc(doc(as('t2'), 'students/t2'), trial('t2', 30 * 86400000)));
  await assertFails(setDoc(doc(as('t2'), 'students/t2'), trial('t2', 86400000, { subscriptionExpiryDate: '2099-01-01' })));
});

test('سجل التجربة ما ينفعش يتزوّر (الاستحقاق لازم يبقى من السيرفر)', async () => {
  // كود مزوّر
  await assertFails(setDoc(doc(as('t3'), 'students/t3'), trial('t3', 14 * 86400000, {
    activationHistory: [{ code: 'CODE_PRO_1M', plan: 'Elite', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }]
  })));
  // مدّة أطول من المدّة الحقيقية
  await assertFails(setDoc(doc(as('t3'), 'students/t3'), trial('t3', 14 * 86400000, {
    activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 999, isTrial: true, status: 'Active' }]
  })));
  // باقة مختلفة عن الباقة الفعلية
  await assertFails(setDoc(doc(as('t3'), 'students/t3'), trial('t3', 14 * 86400000, {
    activationHistory: [{ code: 'TRIAL', plan: 'Pro', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }]
  })));
  // شهر مدفوع جوّه سجل التجربة
  await assertFails(setDoc(doc(as('t3'), 'students/t3'), trial('t3', 14 * 86400000, {
    activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 12, durationDays: 14, isTrial: true, status: 'Active' }]
  })));
});

/* ------------------------------------------------------------------ */
/*  Teachers: invites, profiles, question reviews, change log          */
/* ------------------------------------------------------------------ */

const reviewDoc = (over = {}) => ({
  questionId: 'q1',
  bookKey: 'g|sec-3|ict|ar',
  subject: 'ict',
  lessonId: 'g|sec-3|ict|ar|2',
  status: 'approved',
  version: 1,
  teacherUid: 't1',
  teacherName: 'Teacher One',
  reviewedAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
  ...over
});

const reviewPath = 'questionReviews/ict/books/g|sec-3|ict|ar/items/q1';

test('teacher writes a review in their own subject', async () => {
  await assertSucceeds(setDoc(doc(as('t1'), reviewPath), reviewDoc()));
});

test('teacher cannot write a review in a subject they do not teach', async () => {
  await assertFails(setDoc(doc(as('t1'), 'questionReviews/math/books/g|sec-3|ict|ar/items/q1'), reviewDoc({ subject: 'math' })));
});

test('teacher cannot delete a review', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), reviewPath), reviewDoc());
  });
  await assertFails(deleteDoc(doc(as('t1'), reviewPath)));
  await assertSucceeds(deleteDoc(doc(as('root'), reviewPath)));
});

test('review update needs the next version, not a rewrite', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), reviewPath), reviewDoc());
  });
  await assertFails(updateDoc(doc(as('t1'), reviewPath), { version: 1, status: 'edited' }));
  await assertSucceeds(updateDoc(doc(as('t1'), reviewPath), { version: 2, status: 'edited' }));
});

test('students read reviews but cannot write them', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), reviewPath), reviewDoc());
  });
  await assertSucceeds(getDoc(doc(as('stu1'), reviewPath)));
  await assertFails(setDoc(doc(as('stu1'), reviewPath), reviewDoc({ teacherUid: 'stu1' })));
});

const TOKEN32 = 'a'.repeat(32);

// المدرس بيسجّل نفسه «مستني موافقة» (PR #344) — التفعيل قرار الإدارة.
const teacherDoc = (over = {}) => ({
  uid: 't3',
  email: 't3@x.com',
  name: 'Teacher Three',
  subjects: ['ict'],
  stages: ['sec-3'],
  status: 'pending',
  inviteToken: TOKEN32,
  createdAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
  ...over
});

test('a teacher profile needs a live invite, and bumps its use count in the same write', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), `teacherInvites/${TOKEN32}`), {
      email: 't3@x.com',
      status: 'pending',
      createdBy: 'root',
      createdByName: 'Root',
      createdAt: '2026-12-20T00:00:00.000Z',
      expiresAt: '2099-01-01T00:00:00.000Z'
    });
  });

  // من غير زيادة عدّاد الاستخدام في نفس العملية
  await assertFails(setDoc(doc(as('t3'), 'teachers/t3'), teacherDoc()));

  const db = as('t3');
  const batch = writeBatch(db);
  batch.set(doc(db, 'teachers/t3'), teacherDoc());
  batch.update(doc(db, `teacherInvites/${TOKEN32}`), {
    uses: 1,
    lastRedeemedAt: '2026-12-20T00:00:00.000Z'
  });
  await assertSucceeds(batch.commit());
});

test('an invite bound to an email is still only usable by that email', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), `teacherInvites/${TOKEN32}`), {
      email: 't3@x.com',
      status: 'pending',
      createdBy: 'root',
      createdByName: 'Root',
      createdAt: '2026-12-20T00:00:00.000Z',
      expiresAt: '2099-01-01T00:00:00.000Z'
    });
  });

  // حساب تاني: الدعوة مقفولة على الإيميل ده
  const other = as('t9');
  const batch = writeBatch(other);
  batch.set(doc(other, 'teachers/t9'), teacherDoc({ uid: 't9', email: 't9@x.com' }));
  batch.update(doc(other, `teacherInvites/${TOKEN32}`), { uses: 1 });
  await assertFails(batch.commit());
});

test('a teacher profile cannot be created as active (the admin approves it)', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), `teacherInvites/${TOKEN32}`), {
      status: 'pending',
      createdBy: 'root',
      createdByName: 'Root',
      createdAt: '2026-12-20T00:00:00.000Z',
      expiresAt: '2099-01-01T00:00:00.000Z'
    });
  });

  const db = as('t3');
  const batch = writeBatch(db);
  batch.set(doc(db, 'teachers/t3'), teacherDoc({ status: 'active' }));
  batch.update(doc(db, `teacherInvites/${TOKEN32}`), { uses: 1 });
  await assertFails(batch.commit());
});


test('a teacher profile needs the stages it teaches', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), `teacherInvites/${TOKEN32}`), {
      email: 't3@x.com',
      status: 'pending',
      createdBy: 'root',
      createdByName: 'Root',
      createdAt: '2026-12-20T00:00:00.000Z',
      expiresAt: '2099-01-01T00:00:00.000Z'
    });
  });

  // من غير مراحل
  const withoutStages = teacherDoc();
  delete withoutStages.stages;
  await assertFails(setDoc(doc(as('t3'), 'teachers/t3'), withoutStages));

  // مراحل فاضية
  await assertFails(setDoc(doc(as('t3'), 'teachers/t3'), teacherDoc({ stages: [] })));

  // مراحل زيادة عن الحد
  await assertFails(setDoc(doc(as('t3'), 'teachers/t3'), teacherDoc({
    stages: ['prep-1', 'prep-2', 'prep-3', 'sec-1', 'sec-2', 'sec-3', 'sec-3']
  })));
});

test('a stopped teacher cannot write reviews', async () => {
  await assertFails(setDoc(doc(as('t2'), 'questionReviews/math/books/g|sec-3|math|ar/items/q9'), reviewDoc({
    questionId: 'q9', bookKey: 'g|sec-3|math|ar', subject: 'math', teacherUid: 't2'
  })));
});

test('admin writes and reverts in any subject', async () => {
  await assertSucceeds(setDoc(doc(as('root'), reviewPath), reviewDoc({ teacherUid: 'root' })));
});

test('change log rows are admin-only to read, teacher writes own subject only', async () => {
  const change = {
    questionId: 'q1',
    bookKey: 'g|sec-3|ict|ar',
    subject: 'ict',
    lessonId: 'g|sec-3|ict|ar|2',
    action: 'edited',
    before: null,
    after: { answer: '16' },
    teacherUid: 't1',
    teacherName: 'Teacher One',
    actorRole: 'TEACHER',
    at: '2026-12-20T00:00:00.000Z'
  };
  await assertSucceeds(setDoc(doc(as('t1'), 'questionChanges/c1'), change));
  await assertFails(setDoc(doc(as('t1'), 'questionChanges/c2'), { ...change, subject: 'math' }));
  await assertFails(setDoc(doc(as('adm'), 'questionChanges/c3'), { ...change, teacherUid: 'adm', teacherName: 'Admin', actorRole: 'STUDENT_ADMIN' }));
  await assertFails(getDoc(doc(as('stu1'), 'questionChanges/c1')));
  await assertSucceeds(getDoc(doc(as('root'), 'questionChanges/c1')));
});

/* ------------------------------------------------------------------ */
/*  Super admin edits questions through the same path as a teacher      */
/* ------------------------------------------------------------------ */

test('super admin writes a review in any subject, with the same shape', async () => {
  const path = 'questionReviews/math/books/g|sec-3|math|ar/items/q7';
  await assertSucceeds(setDoc(doc(as('root'), path), reviewDoc({
    questionId: 'q7',
    bookKey: 'g|sec-3|math|ar',
    subject: 'math',
    lessonId: 'g|sec-3|math|ar|1',
    teacherUid: 'root',
    teacherName: 'Root Admin'
  })));
  // والنسخة اللي بعدها لازم تكون +1، زي المدرس بالظبط
  await assertFails(updateDoc(doc(as('root'), path), { version: 1, status: 'edited' }));
  await assertSucceeds(updateDoc(doc(as('root'), path), { version: 2, status: 'edited' }));
});

test('super admin cannot skip the review shape (no teacherUid spoofing)', async () => {
  const path = 'questionReviews/ict/books/g|sec-3|ict|ar/items/q8';
  await assertFails(setDoc(doc(as('root'), path), reviewDoc({
    questionId: 'q8',
    teacherUid: 't1'
  })));
});

test('the plain admin (STUDENT_ADMIN) cannot edit questions yet', async () => {
  const path = 'questionReviews/ict/books/g|sec-3|ict|ar/items/q9';
  await assertFails(setDoc(doc(as('adm'), path), reviewDoc({
    questionId: 'q9',
    teacherUid: 'adm',
    teacherName: 'Admin'
  })));
  await assertFails(setDoc(doc(as('adm'), 'questionChanges/c9'), {
    questionId: 'q9',
    bookKey: 'g|sec-3|ict|ar',
    subject: 'ict',
    lessonId: 'g|sec-3|ict|ar|2',
    action: 'approved',
    before: null,
    after: null,
    teacherUid: 'adm',
    teacherName: 'Admin',
    actorRole: 'STUDENT_ADMIN',
    at: '2026-12-20T00:00:00.000Z'
  }));
});

test('super admin logs an edit in the same change feed as teachers', async () => {
  await assertSucceeds(setDoc(doc(as('root'), 'questionChanges/c10'), {
    questionId: 'q7',
    bookKey: 'g|sec-3|math|ar',
    subject: 'math',
    lessonId: 'g|sec-3|math|ar|1',
    action: 'edited',
    before: { answer: '10' },
    after: { answer: '16' },
    teacherUid: 'root',
    teacherName: 'Root Admin',
    actorRole: 'SUPER_ADMIN',
    at: '2026-12-20T00:00:00.000Z'
  }));
});

test('a change row without a role is rejected', async () => {
  await assertFails(setDoc(doc(as('t1'), 'questionChanges/c11'), {
    questionId: 'q1',
    bookKey: 'g|sec-3|ict|ar',
    subject: 'ict',
    lessonId: 'g|sec-3|ict|ar|2',
    action: 'approved',
    before: null,
    after: null,
    teacherUid: 't1',
    teacherName: 'Teacher One',
    at: '2026-12-20T00:00:00.000Z'
  }));
});

// ---------- طلبات الاشتراك «حوّل وارفع الإثبات» (الفجوة 3) ----------
const payReq = (extra = {}) => ({
  id: 'req1',
  studentId: 'stu1',
  studentName: 'Student One',
  email: 'stu1@x.com',
  plan: 'Pro',
  months: 6,
  priceEgp: 150,
  wallet: '01000000000',
  screenshot: 'data:image/jpeg;base64,AAAA',
  status: 'pending',
  createdAt: '2026-12-20T12:00:00.000Z',
  ...extra
});

test('الطالب بينشئ طلب دفع لنفسه بس — بالإيميل بتاعه وبسعر باقة معروض', async () => {
  await assertSucceeds(setDoc(doc(as('stu1'), 'paymentRequests/req1'), payReq()));
});

test('كل المدد اللي التطبيق بيعرضها مقبولة: ١ و٣ و٦ و١٠ و١٢ شهر', async () => {
  // التطبيق (src/lib/plans.ts) بيعرض 1/3/6/10/12، فالقواعد لازم تقبلها كلها —
  // قبل كده كانت [1,6,12] بس، وأي طالب يختار ٣ أو ١٠ كان بياخد 403 ومش يقدر يدفع.
  for (const months of [1, 3, 6, 10, 12]) {
    await assertSucceeds(setDoc(doc(as('stu1'), `paymentRequests/req-m${months}`),
      payReq({ id: `req-m${months}`, months })));
  }
});

test('طلب بالإيميل الغلط أو لطالب تاني أو بحالة جاهزة مرفوض', async () => {
  await assertFails(setDoc(doc(as('stu1'), 'paymentRequests/r2'), payReq({ id: 'r2', email: 'other@x.com' })));
  await assertFails(setDoc(doc(as('stu1'), 'paymentRequests/r3'), payReq({ id: 'r3', studentId: 'stu3' })));
  await assertFails(setDoc(doc(as('stu1'), 'paymentRequests/r4'), payReq({ id: 'r4', status: 'approved' })));
});

test('طلب بباقة غير قابلة للبيع أو مدة أو صورة مش مظبوطة مرفوض', async () => {
  await assertFails(setDoc(doc(as('stu1'), 'paymentRequests/r5'), payReq({ id: 'r5', plan: 'Free', priceEgp: 0 })));
  await assertFails(setDoc(doc(as('stu1'), 'paymentRequests/r6'), payReq({ id: 'r6', months: 7 })));
  await assertFails(setDoc(doc(as('stu1'), 'paymentRequests/r7'), payReq({ id: 'r7', screenshot: 'https://evil.test/x.png' })));
  await assertFails(setDoc(doc(as('stu1'), 'paymentRequests/r8'), payReq({ id: 'r8', isAdmin: true })));
});

test('الطالب يقرأ طلبه ويقرا غيره بيفشل، و«الكل» للأدمن بس', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'paymentRequests/req1'), payReq());
    await setDoc(doc(ctx.firestore(), 'paymentRequests/reqOther'), payReq({ id: 'reqOther', studentId: 'stu3', email: 'stu3@x.com' }));
  });
  await assertSucceeds(getDoc(doc(as('stu1'), 'paymentRequests/req1')));
  await assertFails(getDoc(doc(as('stu1'), 'paymentRequests/reqOther')));
  await assertFails(getDocs(collection(as('stu1'), 'paymentRequests')));
  await assertSucceeds(getDocs(collection(as('adm'), 'paymentRequests')));
  await assertSucceeds(getDoc(doc(as('adm'), 'paymentRequests/reqOther')));
});

test('الإدارة بتعمل قرار واحد على الطلب: موافقة بكود أو رفض بسبب', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'paymentRequests/req1'), payReq());
  });
  // موافقة: الكود إلزامي + الحقول المسموحة بس
  await assertSucceeds(updateDoc(doc(as('adm'), 'paymentRequests/req1'), {
    status: 'approved',
    decidedAt: '2026-12-20T12:30:00.000Z',
    decidedBy: 'Admin Name',
    code: 'SSP-PRO-2026-AAAA-BBBB-CCCC'
  }));
  // القرار النهائي مايتعدّلش تاني
  await assertFails(updateDoc(doc(as('adm'), 'paymentRequests/req1'), { status: 'rejected' }));
  // رفض على طلب تاني: بدون كود وبسبب
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'paymentRequests/req2'), payReq({ id: 'req2' }));
  });
  await assertSucceeds(updateDoc(doc(as('root'), 'paymentRequests/req2'), {
    status: 'rejected',
    decidedAt: '2026-12-20T12:31:00.000Z',
    decidedBy: 'Root Admin',
    decisionNote: 'صورة الإثبات مش واضحة'
  }));
});

test('موافقة بدون كود أو بحول زيادة على الطلب مرفوضة، والطالب مايحدّدش', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'paymentRequests/req1'), payReq());
    await setDoc(doc(ctx.firestore(), 'paymentRequests/req2'), payReq({ id: 'req2' }));
  });
  await assertFails(updateDoc(doc(as('adm'), 'paymentRequests/req1'), {
    status: 'approved',
    decidedAt: '2026-12-20T12:30:00.000Z',
    decidedBy: 'Admin Name'
  }));
  await assertFails(updateDoc(doc(as('adm'), 'paymentRequests/req2'), {
    status: 'approved',
    decidedAt: '2026-12-20T12:30:00.000Z',
    decidedBy: 'Admin Name',
    code: 'SSP-PRO-2026-AAAA-BBBB-CCCC',
    studentName: 'Hacked'
  }));
  await assertFails(updateDoc(doc(as('stu1'), 'paymentRequests/req1'), { status: 'rejected' }));
});

test('الحذف للأدمن العلوي بس (مسار «حذف كل البيانات»)', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'paymentRequests/req1'), payReq());
  });
  await assertFails(deleteDoc(doc(as('adm'), 'paymentRequests/req1')));
  await assertFails(deleteDoc(doc(as('stu1'), 'paymentRequests/req1')));
  await assertSucceeds(deleteDoc(doc(as('root'), 'paymentRequests/req1')));
});

test('قياس الأحداث: الشكل الشائع بيتسجّل للزوار والقيم المكبّرة أو الغريبة مرفوضة', async () => {
  // المعرّف لازم يكون حتمي: (المعرّف المجهول + الحدث + اليوم) — نفس الطريقة
  // اللي `eventDocId` في src/lib/eventIds.ts بيحسبها.
  const base = { event: 'entry_view', anonId: 'anon1', day: '2026-12-22', at: serverTimestamp() };
  await assertSucceeds(setDoc(doc(anon(), 'events/anon1_entry_view_2026-12-22'), { ...base, params: { lang: 'ar' } }));
  await assertSucceeds(
    setDoc(doc(anon(), 'events/anon2_entry_view_2026-12-22'), { ...base, anonId: 'anon2', params: {} })
  );
  await assertSucceeds(
    setDoc(doc(as('stu1'), 'events/anon1_session_done_2026-12-22'), {
      ...base, event: 'session_done', params: { chapter: 'أجزاء الكلام', minutes: 45, completed: true }
    })
  );
  // نص أطول من السقف64 حرف
  await assertFails(
    setDoc(doc(anon(), 'events/anon1_entry_view_2026-12-23'), { ...base, day: '2026-12-23', params: { lang: 'x'.repeat(500) } })
  );
  // مفتاح خارج القائمة البيضاء
  await assertFails(
    setDoc(doc(anon(), 'events/anon1_entry_view_2026-12-24'), { ...base, day: '2026-12-24', params: { evil: 'x' } })
  );
  // قيمة مركّبة (قائمة) مرفوضة
  await assertFails(
    setDoc(doc(anon(), 'events/anon1_entry_view_2026-12-25'), { ...base, day: '2026-12-25', params: { lang: ['a'] } })
  );
  // حدث خارج القائمة البيضاء
  await assertFails(
    setDoc(doc(anon(), 'events/anon1_not_a_real_event_2026-12-22'), { ...base, event: 'not_a_real_event' })
  );
  // معرّف مش ماشي مع المحتوى مرفوض (كان بيسمح بتضخيم أرقام القياس)
  await assertFails(setDoc(doc(anon(), 'events/free-id'), { ...base, params: {} }));
});

test('اشتراك الجهاز: الشكل المعروف بس — توكن ومنصة ووقت ومن غير حقول زيادة', async () => {
  const token = 'f'.repeat(160);
  await assertSucceeds(
    setDoc(doc(as('stu1'), 'students/stu1/devices/d1'), { token, platform: 'web', createdAt: serverTimestamp() })
  );
  await assertFails(
    setDoc(doc(as('stu1'), 'students/stu1/devices/d2'), { token, platform: 'web', createdAt: serverTimestamp(), extra: 1 })
  );
  await assertFails(
    setDoc(doc(as('stu1'), 'students/stu1/devices/d3'), { token, platform: 'windows', createdAt: serverTimestamp() })
  );
  await assertFails(
    setDoc(doc(as('stu1'), 'students/stu1/devices/d4'), { token: 'x'.repeat(600), platform: 'web', createdAt: serverTimestamp() })
  );
  // حد تاني مايكتبش على جهاز الطالب ده
  await assertFails(
    setDoc(doc(as('stu3'), 'students/stu1/devices/d5'), { token, platform: 'web', createdAt: serverTimestamp() })
  );
  await assertSucceeds(deleteDoc(doc(as('stu1'), 'students/stu1/devices/d1')));
});

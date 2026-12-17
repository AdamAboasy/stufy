// اختبارات قواعد Firestore على الـ Emulator.
// التشغيل المحلي:  cd rules-tests && npm i && cd .. &&
//   npx firebase-tools emulators:exec --only firestore --project demo-study "node --test rules-tests/*.test.mjs"
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, writeBatch } from 'firebase/firestore';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-study',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') }
  });
});
after(async () => env.cleanup());

const student = (uid, extra = {}) => ({
  ownerUid: uid, email: `${uid}@x.com`, studentId: uid, fullName: 'Name', isAdmin: false,
  status: 'Active', subscriptionPlan: 'monthly', activationHistory: [{ code: 'OLD' }],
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
  await assertFails(setDoc(doc(as('stu1'), 'auditLogs/l2'), { actionSource: 'ADMIN' }));
  await assertFails(getDoc(doc(as('stu1'), 'auditLogs/l1')));
  await assertFails(updateDoc(doc(as('root'), 'auditLogs/l1'), { x: 1 }));
});

test('bookFiles are closed to everyone', async () => {
  await assertFails(getDoc(doc(as('root'), 'bookFiles/x')));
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
    subscriptionPlan: 'monthly', activationPending: false, activationHistory: [{ code: 'CODE1' }]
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

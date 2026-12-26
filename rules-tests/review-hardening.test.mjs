// اختبارات قواعد انحدار لتحديثات المراجعة الشاملة.
//
// المطلوب إثباته:
//  ١) دعوة ولي الأمر: الإلغاء والاستخدام بيغيّروا الحقول المسموحة بس.
//  ٢) حساب ولي الأمر: ربط طالب تاني بيزوّد طالب واحد بس (من غير تغيير
//     الإيميل أو المالك)، والإلغاء بيغيّر الحالة بس.
//  ٣) أحداث القياس: معرّف المستند لازم يكون حتمي (معرّف + حدث + يوم)،
//     فالتكرار بيتقفل من القاعدة نفسها.
import { test, before, after, beforeEach } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { createRulesEnv } from './harness/env.mjs';

let env;
before(async () => { env = await createRulesEnv(import.meta.url); });
after(async () => env?.cleanup());

const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();
const FUTURE = iso(Date.now() + 5 * DAY);
const as = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@x.com`, ...claims }).firestore();

const studentDoc = (uid, extra = {}) => ({
  ownerUid: uid, email: `${uid}@x.com`, studentId: uid, fullName: 'Name', isAdmin: false,
  status: 'Active', subscriptionPlan: 'Elite', registrationDate: '2026-01-01',
  subscriptionExpiryDate: iso(Date.now() + 30 * DAY), activationHistory: [{ code: 'OLD' }], ...extra
});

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

const seed = async (docs) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [path, data] of docs) await setDoc(doc(db, path), data);
  });
};

beforeEach(async () => {
  await env.clearFirestore();
  await seed([
    ['students/elite1', studentDoc('elite1')],
    ['students/elite2', studentDoc('elite2')],
    ['parentInvites/CODE1', inviteDoc('CODE1')],
    ['parentInvites/CODE2', inviteDoc('CODE2', { studentId: 'elite2' })]
  ]);
});

/* ------------------------------------------------------------------ */
/*  ١) دعوة ولي الأمر: الحقول المكتوبة مقفولة                        */
/* ------------------------------------------------------------------ */

test('إلغاء الدعوة بغيّر الحالة بس — مافيش حقول زيادة', async () => {
  const db = as('elite1');
  await assertSucceeds(updateDoc(doc(db, 'parentInvites/CODE1'), { status: 'revoked' }));
  // محاولة توسيع الصلاحية: تمديد تاريخ الانتهاء مع الإلغاء
  await assertFails(
    updateDoc(doc(db, 'parentInvites/CODE2'), { status: 'revoked', expiresAt: iso(Date.now() + 365 * DAY) })
  );
  // تغيير صاحب الدعوة مع الإلغاء
  await assertFails(
    updateDoc(doc(db, 'parentInvites/CODE2'), { status: 'revoked', createdByUid: 'elite2' })
  );
});

test('استخدام الدعوة بغيّر الحالة والمستخدم والوقت بس', async () => {
  const db = as('parent1', { email: 'parent1@x.com' });
  await assertFails(
    updateDoc(doc(db, 'parentInvites/CODE1'), {
      status: 'redeemed', redeemedByUid: 'parent1', redeemedAt: iso(Date.now()), expiresAt: iso(Date.now() + 365 * DAY)
    })
  );
  await assertFails(
    updateDoc(doc(db, 'parentInvites/CODE1'), {
      status: 'redeemed', redeemedByUid: 'parent1', studentId: 'elite2'
    })
  );
});

/* ------------------------------------------------------------------ */
/*  ٢) حساب ولي الأمر                                                 */
/* ------------------------------------------------------------------ */

test('ربط طالب تاني بالحساب: بيزوّد طالب واحد بس من غير تغيير المالك', async () => {
  await seed([['parents/parent1', parentRecord('parent1')]]);
  const db = as('parent1', { email: 'parent1@x.com' });

  // الربط الصحيح: طالب واحد زيادة، والدعوة بتتعلّم redeemed في نفس العملية
  const good = writeBatch(db);
  good.update(doc(db, 'parents/parent1'), {
    studentIds: ['elite1', 'elite2'],
    inviteCode: 'CODE2',
    createdByUid: 'elite1'
  });
  good.update(doc(db, 'parentInvites/CODE2'), { status: 'redeemed', redeemedByUid: 'parent1' });
  await assertSucceeds(good.commit());

  // تغيير الإيميل مع الربط ممنوع
  const withEmail = writeBatch(db);
  withEmail.update(doc(db, 'parents/parent1'), {
    studentIds: ['elite1', 'elite2', 'elite3'],
    inviteCode: 'CODE2',
    email: 'attacker@x.com'
  });
  withEmail.update(doc(db, 'parentInvites/CODE2'), { status: 'redeemed', redeemedByUid: 'parent1' });
  await assertFails(withEmail.commit());

  // تغيير المالك مع الربط ممنوع
  const withOwner = writeBatch(db);
  withOwner.update(doc(db, 'parents/parent1'), {
    studentIds: ['elite1', 'elite2', 'elite3'],
    inviteCode: 'CODE2',
    createdByUid: 'elite2'
  });
  withOwner.update(doc(db, 'parentInvites/CODE2'), { status: 'redeemed', redeemedByUid: 'parent1' });
  await assertFails(withOwner.commit());
});

test('إلغاء وصول ولي الأمر بغيّر الحالة بس', async () => {
  await seed([['parents/parent1', parentRecord('parent1')]]);
  const db = as('elite1');
  // المحاولات المرفوضة الأول (المستند لسه active)
  await assertFails(updateDoc(doc(db, 'parents/parent1'), { status: 'revoked', email: 'attacker@x.com' }));
  await assertFails(updateDoc(doc(db, 'parents/parent1'), { status: 'revoked', studentIds: [] }));
  // الإلغاء السليم: الحالة بس
  await assertSucceeds(updateDoc(doc(db, 'parents/parent1'), { status: 'revoked' }));
});

/* ------------------------------------------------------------------ */
/*  ٣) أحداث القياس: المعرّف حتمي                                    */
/* ------------------------------------------------------------------ */

const eventPayload = (extra = {}) => ({
  event: 'entry_view',
  anonId: 'abc123',
  day: '2026-11-24',
  params: {},
  at: serverTimestamp(),
  ...extra
});

test('حدث القياس لازم ياخد المعرّف الحتمي (معرّف + حدث + يوم)', async () => {
  const db = env.unauthenticatedContext().firestore();
  // المعرّف الصح: abc123_entry_view_2026-11-24
  await assertSucceeds(setDoc(doc(db, 'events/abc123_entry_view_2026-11-24'), eventPayload()));
  // معرّف مختلف عن المحتوى = رفض
  await assertFails(setDoc(doc(db, 'events/some-other-id'), eventPayload()));
  // المعرّف الصح بس بمحتوى مختلف = رفض
  await assertFails(setDoc(doc(db, 'events/abc123_entry_view_2026-11-25'), eventPayload()));
});

test('التكرار بيتقفل: نفس الحدث تاني ما بيكتبش', async () => {
  const db = env.unauthenticatedContext().firestore();
  const ref = doc(db, 'events/abc123_entry_view_2026-11-24');
  await assertSucceeds(setDoc(ref, eventPayload()));
  await assertFails(setDoc(ref, eventPayload()));
});

/* ------------------------------------------------------------------ */
/*  ٤) دعوة المدرس: العدّاد بيتقفل على التسجيل الحقيقي                 */
/* ------------------------------------------------------------------ */

const TEACHER_TOKEN = 'a'.repeat(32);

const teacherInvite = (extra = {}) => ({
  status: 'pending',
  uses: 0,
  createdBy: 'root',
  createdByName: 'Root',
  createdAt: iso(Date.now() - DAY),
  expiresAt: FUTURE,
  ...extra
});

const teacherProfile = (uid, extra = {}) => ({
  uid,
  email: `${uid}@x.com`,
  name: 'Teacher',
  subjects: ['math'],
  stages: ['sec-3'],
  status: 'pending',
  inviteToken: TEACHER_TOKEN,
  createdAt: iso(Date.now()),
  updatedAt: iso(Date.now()),
  ...extra
});

test('زيادة عدّاد الدعوة من غير ملف مدرس: مرفوضة (مينفعش تحرق عدّاد لينك مفتوح)', async () => {
  await seed([[`teacherInvites/${TEACHER_TOKEN}`, teacherInvite()]]);
  const db = as('t5');
  // تحديث مفرد: عدّاد بس من غير ما يتكتب ملف المدرس
  await assertFails(updateDoc(doc(db, `teacherInvites/${TEACHER_TOKEN}`), { uses: 1, lastRedeemedAt: iso(Date.now()) }));
  // حتى بحقول زيادة
  await assertFails(updateDoc(doc(db, `teacherInvites/${TEACHER_TOKEN}`), { uses: 1, status: 'revoked' }));
});

test('التسجيل الحقيقي: ملف المدرس + زيادة العدّاد في نفس العملية', async () => {
  await seed([[`teacherInvites/${TEACHER_TOKEN}`, teacherInvite()]]);
  const db = as('t5');
  const batch = writeBatch(db);
  batch.set(doc(db, 'teachers/t5'), teacherProfile('t5'));
  batch.update(doc(db, `teacherInvites/${TEACHER_TOKEN}`), { uses: 1, lastRedeemedAt: iso(Date.now()) });
  await assertSucceeds(batch.commit());
});

test('التسجيل بحالة «active» مرفوض — التفعيل قرار الإدارة', async () => {
  await seed([[`teacherInvites/${TEACHER_TOKEN}`, teacherInvite()]]);
  const db = as('t5');
  const batch = writeBatch(db);
  batch.set(doc(db, 'teachers/t5'), teacherProfile('t5', { status: 'active' }));
  batch.update(doc(db, `teacherInvites/${TEACHER_TOKEN}`), { uses: 1, lastRedeemedAt: iso(Date.now()) });
  await assertFails(batch.commit());
});

test('التسجيل بدعوة تانية (توكن مش موجود) مرفوض', async () => {
  await seed([[`teacherInvites/${TEACHER_TOKEN}`, teacherInvite()]]);
  const db = as('t5');
  const batch = writeBatch(db);
  batch.set(doc(db, 'teachers/t5'), teacherProfile('t5', { inviteToken: 'b'.repeat(32) }));
  batch.update(doc(db, `teacherInvites/${TEACHER_TOKEN}`), { uses: 1, lastRedeemedAt: iso(Date.now()) });
  await assertFails(batch.commit());
});

// اختبارات قواعد شرح الدروس (الفجوة 2).
//
// المطلوب إثباته:
//  ١) الطالب يقرا المتوافق عليه بس، وغيره (مسودة/طلب تعديل) ممنوع، ومستند
//     مش موجود بيرجع «مفيش» من غير خطأ صلاحية.
//  ٢) المدرس يكتب مسودة في مادته بس، ومش بيقدر ينشئ مستند approved.
//  ٣) تعديل المحتوى بيرجّع draft ومن غير أثر مراجعة، وبيبقى صاحبه آخر محرّر.
//  ٤) الموافقة قرار مراجعة بيغيّر حقول المراجعة بس: مش من آخر محرّر، إلا
//     السوبر أدمن. وطلب التعديل مسموح للمراجع.
import { test, before, after, beforeEach } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { createRulesEnv } from './harness/env.mjs';

let env;
before(async () => { env = await createRulesEnv(import.meta.url); });
after(async () => env?.cleanup());

const as = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@x.com`, ...claims }).firestore();
const NOW = '2026-12-27T10:00:00.000Z';
const PATH = 'lessonExplanations/physics/items/g|sec-3|physics|ar~lesson-1';
const OTHER_SUBJECT_PATH = 'lessonExplanations/math/items/g|sec-3|math|ar~lesson-1';

const explanation = (extra = {}) => ({
  bookKey: 'g|sec-3|physics|ar',
  subject: 'physics',
  lessonId: 'lesson-1',
  lang: 'ar',
  sections: [{ heading: 'فكرة الدرس', body: 'نص الشرح' }],
  status: 'draft',
  version: 1,
  authorUid: 't1',
  authorName: 'Teacher One',
  updatedAt: NOW,
  ...extra
});

const teacher = (uid, subjects, status = 'active') => ({
  uid, email: `${uid}@x.com`, name: uid, subjects, stages: ['sec-3'], status,
  createdAt: NOW, updatedAt: NOW
});

const seed = async (path, data) => {
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), data); });
};

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'staff/root'), { uid: 'root', email: 'root@x.com', role: 'SUPER_ADMIN' });
    await setDoc(doc(db, 'teachers/t1'), teacher('t1', ['physics']));
    await setDoc(doc(db, 'teachers/t2'), teacher('t2', ['physics']));
    await setDoc(doc(db, 'teachers/t3'), teacher('t3', ['math']));
    await setDoc(doc(db, 'teachers/t4'), teacher('t4', ['physics'], 'stopped'));
  });
});

test('student reads an approved explanation', async () => {
  await seed(PATH, explanation({ status: 'approved', reviewedByUid: 't2', reviewedAt: NOW }));
  await assertSucceeds(getDoc(doc(as('stu1'), PATH)));
});

test('student cannot read a draft or a changes-requested explanation', async () => {
  await seed(PATH, explanation());
  await assertFails(getDoc(doc(as('stu1'), PATH)));
  await seed(PATH, explanation({ status: 'changes_requested', reviewedByUid: 't2', reviewedAt: NOW, version: 2 }));
  await assertFails(getDoc(doc(as('stu1'), PATH)));
});

test('a missing explanation reads as not-existing, not as a permission error', async () => {
  const snap = await assertSucceeds(getDoc(doc(as('stu1'), PATH)));
  if (snap.exists()) throw new Error('expected no document');
});

test('signed-out visitors cannot read even an approved explanation', async () => {
  await seed(PATH, explanation({ status: 'approved', reviewedByUid: 't2', reviewedAt: NOW }));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), PATH)));
});

test('teacher of the subject creates a draft; other subject and stopped teachers cannot', async () => {
  await assertSucceeds(setDoc(doc(as('t1'), PATH), explanation()));
  await assertFails(setDoc(doc(as('t3'), PATH), explanation({ authorUid: 't3' })));
  await assertFails(setDoc(doc(as('t4'), PATH), explanation({ authorUid: 't4' })));
  await assertFails(setDoc(doc(as('stu1'), PATH), explanation({ authorUid: 'stu1' })));
});

test('a teacher cannot write under another subject path', async () => {
  await assertFails(setDoc(doc(as('t1'), OTHER_SUBJECT_PATH), explanation({ subject: 'math', bookKey: 'g|sec-3|math|ar' })));
});

test('create must be a version-1 draft by the caller with no review fields', async () => {
  await assertFails(setDoc(doc(as('t1'), PATH), explanation({ status: 'approved' })));
  await assertFails(setDoc(doc(as('t1'), PATH), explanation({ version: 2 })));
  await assertFails(setDoc(doc(as('t1'), PATH), explanation({ authorUid: 't2' })));
  await assertFails(setDoc(doc(as('t1'), PATH), explanation({ reviewedByUid: 't2' })));
  await assertFails(setDoc(doc(as('root'), PATH), explanation({ status: 'approved', authorUid: 'root' })));
});

test('create rejects empty or oversized sections lists and unknown fields', async () => {
  await assertFails(setDoc(doc(as('t1'), PATH), explanation({ sections: [] })));
  const nine = Array.from({ length: 9 }, (_, i) => ({ heading: `h${i}`, body: 'b' }));
  await assertFails(setDoc(doc(as('t1'), PATH), explanation({ sections: nine })));
  await assertFails(setDoc(doc(as('t1'), PATH), explanation({ pinned: true })));
  await assertFails(setDoc(doc(as('t1'), PATH), explanation({ lang: 'fr' })));
});

test('another teacher approves a draft with a review decision', async () => {
  await seed(PATH, explanation());
  await assertSucceeds(updateDoc(doc(as('t2'), PATH), {
    status: 'approved', version: 2, reviewedByUid: 't2', reviewedAt: NOW, updatedAt: NOW
  }));
});

test('the last editor cannot approve their own draft, but super admin can', async () => {
  await seed(PATH, explanation());
  await assertFails(updateDoc(doc(as('t1'), PATH), {
    status: 'approved', version: 2, reviewedByUid: 't1', reviewedAt: NOW, updatedAt: NOW
  }));
  await assertSucceeds(updateDoc(doc(as('root'), PATH), {
    status: 'approved', version: 2, reviewedByUid: 'root', reviewedAt: NOW, updatedAt: NOW
  }));
});

test('a review decision cannot change the content or claim another reviewer', async () => {
  await seed(PATH, explanation());
  await assertFails(updateDoc(doc(as('t2'), PATH), {
    status: 'approved', version: 2, reviewedByUid: 't2', reviewedAt: NOW, updatedAt: NOW,
    sections: [{ heading: 'مغيّر', body: 'نص تاني' }]
  }));
  await assertFails(updateDoc(doc(as('t2'), PATH), {
    status: 'approved', version: 2, reviewedByUid: 'root', reviewedAt: NOW, updatedAt: NOW
  }));
  await assertFails(updateDoc(doc(as('t2'), PATH), {
    status: 'approved', version: 2, reviewedByUid: 't2', reviewedAt: NOW, updatedAt: NOW, authorUid: 't2'
  }));
});

test('a teacher of another subject cannot review', async () => {
  await seed(PATH, explanation());
  await assertFails(updateDoc(doc(as('t3'), PATH), {
    status: 'approved', version: 2, reviewedByUid: 't3', reviewedAt: NOW, updatedAt: NOW
  }));
});

test('reviewer can request changes, and the author can then edit it back to a draft', async () => {
  await seed(PATH, explanation());
  await assertSucceeds(updateDoc(doc(as('t2'), PATH), {
    status: 'changes_requested', version: 2, reviewedByUid: 't2', reviewedAt: NOW, reviewNote: 'وضّح القانون', updatedAt: NOW
  }));
  await assertSucceeds(setDoc(doc(as('t1'), PATH), explanation({ version: 3, sections: [{ heading: 'فكرة الدرس', body: 'نص معدّل' }] })));
});

test('only a draft can be reviewed: no re-approving or flipping a decided explanation', async () => {
  await seed(PATH, explanation({ status: 'approved', reviewedByUid: 't2', reviewedAt: NOW, version: 2 }));
  await assertFails(updateDoc(doc(as('root'), PATH), {
    status: 'changes_requested', version: 3, reviewedByUid: 'root', reviewedAt: NOW, updatedAt: NOW
  }));
});

test('editing approved content goes back to draft and must clear the review trail', async () => {
  await seed(PATH, explanation({ status: 'approved', reviewedByUid: 't2', reviewedAt: NOW, version: 2 }));
  const edited = explanation({ version: 3, authorUid: 't1', sections: [{ heading: 'فكرة الدرس', body: 'نص جديد' }] });
  // محاولة تبقّي الموافقة بعد تعديل المحتوى
  await assertFails(setDoc(doc(as('t1'), PATH), { ...edited, status: 'approved', reviewedByUid: 't2', reviewedAt: NOW }));
  await assertFails(setDoc(doc(as('t1'), PATH), { ...edited, reviewedByUid: 't2', reviewedAt: NOW }));
  await assertSucceeds(setDoc(doc(as('t1'), PATH), edited));
});

test('writes must bump the version by exactly one and the editor becomes the author', async () => {
  await seed(PATH, explanation());
  await assertFails(setDoc(doc(as('t2'), PATH), explanation({ version: 3, authorUid: 't2' })));
  await assertFails(setDoc(doc(as('t2'), PATH), explanation({ version: 2, authorUid: 't1' })));
  await assertSucceeds(setDoc(doc(as('t2'), PATH), explanation({ version: 2, authorUid: 't2' })));
});

test('only the super admin can delete', async () => {
  await seed(PATH, explanation());
  await assertFails(deleteDoc(doc(as('t1'), PATH)));
  await assertSucceeds(deleteDoc(doc(as('root'), PATH)));
});

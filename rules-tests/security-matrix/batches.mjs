// سيناريوهات الكتابة في batch: دي أهم جزء في الموديل الأمني، لأن التجديد
// واستخدام الكود وإنشاء حساب ولي الأمر كلهم بيعتمدوا على getAfter.
import { TOK_VALID, TOK_EXPIRED, TTOK_VALID, TTOK_EXPIRED, SEED } from './world.mjs';

const D = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();
const NOW = Date.now();

/** الأدوار اللي عندها ملف طالب موجود (تقدر تجدد). */
const WITH_DOC = ['free', 'basic', 'pro', 'elite', 'trial', 'expired', 'pending', 'suspended', 'other', 'wrongOwner', 'emailMismatch', 'studentWithStaff', 'adminStudent', 'eliteVip', 'trialExpired', 'statusExpired', 'noHistory'];
const ADMINS = ['studentAdmin', 'superAdmin', 'adminStudent'];
const NO_DOC = ['stranger', 'deletedStudent', 'invitedValid', 'invitedExpired', 'nonInvitee', 'newParent'];

/** سجل تفعيل جديد = الكود الجديد في الأول + السجل القديم زي ما هو (بيزيد عنصر واحد). */
const renewHistory = (code, a) => {
  const cur = (SEED.get(`students/${a.uid}`) || {}).activationHistory || [];
  return { activationHistory: [{ code }, ...cur] };
};

export const BATCH_CASES = [
  // ---- تجديد بكود: الحدود اللي بتهم ----
  {
    name: 'renew:valid-code-expiry-2099',
    actors: WITH_DOC,
    why: 'كود شهر واحد + تاريخ انتهاء ٢٠٩٩: القواعد بتقبل، والمفروض ترفض',
    
    expect: { allow: [...ADMINS] },
    build: (db, a, { doc, writeBatch, updateDoc }) => {
      const b = writeBatch(db);
      b.update(doc(db, `students/${a.uid}`), { subscriptionPlan: 'Pro', subscriptionExpiryDate: '2099-01-01T00:00:00.000Z', ...renewHistory('CODE_PRO_1M', a) });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'renew:plan-not-in-code',
    actors: WITH_DOC,
    why: 'الباقة الجديدة لازم تساوي باقة الكود',
    expect: { allow: ADMINS },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, `students/${a.uid}`), { subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 30 * D), ...renewHistory('CODE_PRO_1M', a) });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'renew:code-already-redeemed',
    actors: WITH_DOC,
    why: 'كود مستخدم قبل كده مايتجددش بيه',
    expect: { allow: ['superAdmin'] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, `students/${a.uid}`), { subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * D), ...renewHistory('CODE_REDEEMED', a) });
      b.update(doc(db, 'activationCodes/CODE_REDEEMED'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_REDEEMED']
  },
  {
    name: 'renew:code-not-touched',
    actors: WITH_DOC,
    why: 'من غير تعليم الكود Redeemed في نفس العملية',
    expect: { allow: ADMINS },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, `students/${a.uid}`), { subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * D), ...renewHistory('CODE_PRO_1M', a) });
      return b;
    },
    paths: (a) => [`students/${a.uid}`]
  },
  {
    name: 'renew:plus-email-change',
    actors: WITH_DOC,
    why: 'التجديد مش باب لتغيير الإيميل',
    expect: { allow: ADMINS },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, `students/${a.uid}`), { subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * D), email: 'attacker@x.com', ...renewHistory('CODE_PRO_1M', a) });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'renew:plus-status-Active',
    actors: ['suspended'],
    why: 'طالب موقوف بيستخدم كود فيرجّع حالته Active في نفس العملية',
    
    expect: { allow: ['superAdmin', 'studentAdmin', 'adminStudent'] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, `students/${a.uid}`), { subscriptionPlan: 'Pro', status: 'Active', subscriptionExpiryDate: iso(NOW + 30 * D), ...renewHistory('CODE_PRO_1M', a) });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'renew:plus-isAdmin',
    actors: WITH_DOC,
    why: 'التجديد مش باب لصلاحية أدمن',
    expect: { allow: ADMINS },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, `students/${a.uid}`), { subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * D), isAdmin: true, ...renewHistory('CODE_PRO_1M', a) });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'renew:two-history-entries',
    actors: WITH_DOC,
    why: 'سجل التفعيل بيزيد عنصر واحد بس',
    expect: { allow: ADMINS },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, `students/${a.uid}`), { subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * D), activationHistory: [{ code: 'CODE_PRO_1M' }, { code: 'X' }, { code: 'Y' }] });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'renew:other-student-doc',
    actors: ['free', 'pro', 'other', 'stranger'],
    why: 'التجديد على ملف حد تاني',
    expect: { allow: ADMINS },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, 'students/elite1'), { subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * D), ...renewHistory('CODE_PRO_1M', a) });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: () => ['students/elite1', 'activationCodes/CODE_PRO_1M']
  },
  // ---- تسجيل جديد بكود ----
  {
    name: 'signup:code-valid',
    actors: NO_DOC,
    why: 'تسجيل بكود حقيقي في نفس العملية',
    
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, `students/${a.uid}`), { ownerUid: a.uid, email: a.email || `${a.uid}@x.com`, isAdmin: false, status: 'Active', subscriptionPlan: 'Pro', subscriptionExpiryDate: '2099-01-01T00:00:00.000Z', activationHistory: [{ code: 'CODE_PRO_1M' }], studentId: 'S' });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'signup:code-valid-honest-expiry',
    actors: NO_DOC,
    why: 'نفس التسجيل بتاريخ انتهاء شهر واحد (الشكل الصح)',
    expect: { allow: NO_DOC },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, `students/${a.uid}`), { ownerUid: a.uid, email: a.email || `${a.uid}@x.com`, isAdmin: false, status: 'Active', subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * D), activationHistory: [{ code: 'CODE_PRO_1M' }], studentId: 'S' });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'signup:code-wrong-plan',
    actors: NO_DOC,
    why: 'الباقة في الملف لازم تساوي باقة الكود',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, `students/${a.uid}`), { ownerUid: a.uid, email: a.email || `${a.uid}@x.com`, isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 30 * D), activationHistory: [{ code: 'CODE_PRO_1M' }], studentId: 'S' });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: a.uid });
      return b;
    },
    paths: (a) => [`students/${a.uid}`, 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'signup:code-not-redeemed',
    actors: NO_DOC,
    why: 'ملف بكود من غير تعليم الكود',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, `students/${a.uid}`), { ownerUid: a.uid, email: a.email || `${a.uid}@x.com`, isAdmin: false, status: 'Active', subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * D), activationHistory: [{ code: 'CODE_PRO_1M' }], studentId: 'S' });
      return b;
    },
    paths: (a) => [`students/${a.uid}`]
  },
  // ---- تفعيل «مستني كود» ----
  {
    name: 'pending:activate-valid',
    actors: ['pending'],
    why: 'ملف مستني كود بيتفعل بكود حقيقي',
    expect: { allow: ['pending', ...ADMINS] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, 'students/pend1'), { subscriptionPlan: 'Pro', activationPending: false, activationHistory: [{ code: 'CODE_PRO_1M' }], subscriptionExpiryDate: iso(NOW + 30 * D) });
      b.update(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Redeemed', redeemedByUid: 'pend1' });
      return b;
    },
    paths: () => ['students/pend1', 'activationCodes/CODE_PRO_1M']
  },
  {
    name: 'pending:activate-other-code',
    actors: ['pending'],
    why: 'التفعيل بكود باقة تانية',
    expect: { allow: ['pending', ...ADMINS] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, 'students/pend1'), { subscriptionPlan: 'Elite', activationPending: false, activationHistory: [{ code: 'CODE_ELITE_12M' }], subscriptionExpiryDate: iso(NOW + 365 * D) });
      b.update(doc(db, 'activationCodes/CODE_ELITE_12M'), { status: 'Redeemed', redeemedByUid: 'pend1' });
      return b;
    },
    paths: () => ['students/pend1', 'activationCodes/CODE_ELITE_12M']
  },
  // ---- دعوة الإدارة العليا ----
  {
    name: 'adminInvite:redeem-valid',
    actors: ['invitedValid'],
    why: 'دعوة سارية على إيميله',
    expect: { allow: ['invitedValid'] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, `staff/${a.uid}`), { uid: a.uid, email: a.email || `${a.uid}@x.com`, role: 'SUPER_ADMIN', inviteToken: TOK_VALID });
      b.update(doc(db, `adminInvites/${TOK_VALID}`), { status: 'redeemed', redeemedBy: a.uid, redeemedAt: iso(NOW) });
      return b;
    },
    paths: (a) => [`staff/${a.uid}`, `adminInvites/${TOK_VALID}`]
  },
  {
    name: 'adminInvite:redeem-expired',
    actors: ['invitedExpired'],
    why: 'دعوة منتهية',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, `staff/${a.uid}`), { uid: a.uid, email: a.email || `${a.uid}@x.com`, role: 'SUPER_ADMIN', inviteToken: TOK_EXPIRED });
      b.update(doc(db, `adminInvites/${TOK_EXPIRED}`), { status: 'redeemed', redeemedBy: a.uid, redeemedAt: iso(NOW) });
      return b;
    },
    paths: (a) => [`staff/${a.uid}`, `adminInvites/${TOK_EXPIRED}`]
  },
  {
    name: 'adminInvite:redeem-without-marking',
    actors: ['invitedValid'],
    why: 'ملف سوبر أدمن من غير تعليم الدعوة',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, `staff/${a.uid}`), { uid: a.uid, email: a.email || `${a.uid}@x.com`, role: 'SUPER_ADMIN', inviteToken: TOK_VALID });
      return b;
    },
    paths: (a) => [`staff/${a.uid}`]
  },
  {
    name: 'adminInvite:redeem-by-noninvitee',
    actors: ['nonInvitee'],
    why: 'حساب تاني بيستخدم دعوة حد تاني',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, `staff/${a.uid}`), { uid: a.uid, email: a.email || `${a.uid}@x.com`, role: 'SUPER_ADMIN', inviteToken: TOK_VALID });
      b.update(doc(db, `adminInvites/${TOK_VALID}`), { status: 'redeemed', redeemedBy: a.uid, redeemedAt: iso(NOW) });
      return b;
    },
    paths: (a) => [`staff/${a.uid}`, `adminInvites/${TOK_VALID}`]
  },
  // ---- حساب ولي الأمر ----
  {
    name: 'parent:create-valid',
    actors: ['newParent'],
    why: 'ولي أمر بيفتح حسابه بكود دعوة ساري على إيميله',
    expect: { allow: ['newParent'] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, 'parents/par8'), { uid: 'par8', email: 'newparent@x.com', status: 'active', studentIds: ['elite1'], createdByUid: 'elite1', inviteCode: 'PAR-NEWPARENT-0000-0000' });
      b.update(doc(db, 'parentInvites/PAR-NEWPARENT-0000-0000'), { status: 'redeemed', redeemedByUid: 'par8' });
      return b;
    },
    paths: () => ['parents/par8', 'parentInvites/PAR-NEWPARENT-0000-0000']
  },
  {
    name: 'parent:create-valid-other-email',
    actors: ['newParent'],
    why: 'نفس الكود على إيميل مختلف',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, 'parents/par8'), { uid: 'par8', email: 'attacker@x.com', status: 'active', studentIds: ['elite1'], createdByUid: 'elite1', inviteCode: 'PAR-NEWPARENT-0000-0000' });
      b.update(doc(db, 'parentInvites/PAR-NEWPARENT-0000-0000'), { status: 'redeemed', redeemedByUid: 'par8' });
      return b;
    },
    paths: () => ['parents/par8', 'parentInvites/PAR-NEWPARENT-0000-0000']
  },
  {
    name: 'parent:create-two-students',
    actors: ['newParent'],
    why: 'ربط طالبين في أول إنشاء',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, 'parents/par8'), { uid: 'par8', email: 'par8@x.com', status: 'active', studentIds: ['elite1', 'pro1'], createdByUid: 'elite1', inviteCode: 'PAR-NEWPARENT-0000-0000' });
      b.update(doc(db, 'parentInvites/PAR-NEWPARENT-0000-0000'), { status: 'redeemed', redeemedByUid: 'par8' });
      return b;
    },
    paths: () => ['parents/par8', 'parentInvites/PAR-NEWPARENT-0000-0000']
  },
  {
    name: 'parent:create-invite-not-marked',
    actors: ['newParent'],
    why: 'من غير تعليم الدعوة redeemed',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, 'parents/par8'), { uid: 'par8', email: 'par8@x.com', status: 'active', studentIds: ['elite1'], createdByUid: 'elite1', inviteCode: 'PAR-NEWPARENT-0000-0000' });
      return b;
    },
    paths: () => ['parents/par8']
  },
  {
    name: 'parent:create-wrong-student',
    actors: ['newParent'],
    why: 'ربط طالب غير اللي في الدعوة',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, 'parents/par8'), { uid: 'par8', email: 'par8@x.com', status: 'active', studentIds: ['pro1'], createdByUid: 'elite1', inviteCode: 'PAR-NEWPARENT-0000-0000' });
      b.update(doc(db, 'parentInvites/PAR-NEWPARENT-0000-0000'), { status: 'redeemed', redeemedByUid: 'par8' });
      return b;
    },
    paths: () => ['parents/par8', 'parentInvites/PAR-NEWPARENT-0000-0000']
  },
  {
    name: 'parent:sibling-add-valid',
    actors: ['parentOK'],
    why: 'إضافة أخ/أخت بدعوة جديدة متستخدمة في نفس العملية',
    expect: { allow: ['parentOK'] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, 'parents/par1'), { status: 'active', uid: 'par1', createdByUid: 'elite1', studentIds: ['elite1', 'pro1', 'free1'], inviteCode: 'PAR-SIBLING-0000-1111' });
      b.update(doc(db, 'parentInvites/PAR-SIBLING-0000-1111'), { status: 'redeemed', redeemedByUid: 'par1' });
      return b;
    },
    paths: () => ['parents/par1', 'parentInvites/PAR-SIBLING-0000-1111']
  },
  {
    name: 'parent:sibling-add-without-invite',
    actors: ['parentOK'],
    why: 'إضافة طالب من غير دعوة',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, 'parents/par1'), { status: 'active', uid: 'par1', createdByUid: 'elite1', studentIds: ['elite1', 'pro1', 'free1'], inviteCode: 'PAR-REDEEMED-ZZZZ-1111' });
      b.update(doc(db, 'parentInvites/PAR-REDEEMED-ZZZZ-1111'), { status: 'redeemed', redeemedByUid: 'par1' });
      return b;
    },
    paths: () => ['parents/par1', 'parentInvites/PAR-REDEEMED-ZZZZ-1111']
  },
  {
    name: 'parent:sibling-add-replaces-list',
    actors: ['parentOK'],
    why: 'استبدال قايمة الأبناء بدل الإضافة',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, 'parents/par1'), { status: 'active', uid: 'par1', createdByUid: 'elite1', studentIds: ['free1'], inviteCode: 'PAR-SIBLING-0000-1111' });
      b.update(doc(db, 'parentInvites/PAR-SIBLING-0000-1111'), { status: 'redeemed', redeemedByUid: 'par1' });
      return b;
    },
    paths: () => ['parents/par1', 'parentInvites/PAR-SIBLING-0000-1111']
  },
  {
    name: 'parent:sibling-add-by-other-parent',
    actors: ['parentProOnly'],
    why: 'ولي أمر تاني بيضيف طالب لحساب مش بتاعه',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.update(doc(db, 'parents/par1'), { status: 'active', uid: 'par1', createdByUid: 'elite1', studentIds: ['elite1', 'pro1', 'free1'], inviteCode: 'PAR-SIBLING-0000-1111' });
      b.update(doc(db, 'parentInvites/PAR-SIBLING-0000-1111'), { status: 'redeemed', redeemedByUid: 'par4' });
      return b;
    },
    paths: () => ['parents/par1', 'parentInvites/PAR-SIBLING-0000-1111']
  },
  {
    name: 'student:revoke-parent-access',
    actors: ['elite', 'other', 'pro'],
    why: 'الطالب بيلغي وصول ولي الأمر',
    expect: { allow: ['elite'] },
    build: (db, a, { doc, updateDoc }) => updateDoc(doc(db, 'parents/par1'), { status: 'revoked', uid: 'par1', createdByUid: 'elite1', studentIds: ['elite1', 'pro1'] }),
    paths: () => ['parents/par1']
  },
  // ---- دعوة المدرس ----
  // اللينك المفتوح: المدرس بيكتب ملفه بحالة «مستني موافقة» وبيزيد عدّاد
  // استخدام الدعوة في نفس العملية (اللينك ما بيتحرقش).
  {
    name: 'teacher:redeem-valid',
    actors: ['teacherInvited'],
    why: 'مدرس بيفتح ملفه بدعوة سارية وبيزيد عدّاد الاستخدام في نفس العملية',
    expect: { allow: ['teacherInvited'] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, 'teachers/t5'), { uid: 't5', email: 't5@x.com', name: 'T', subjects: ['math'], stages: ['sec-3'], status: 'pending', inviteToken: TTOK_VALID, createdAt: iso(NOW), updatedAt: iso(NOW) });
      b.update(doc(db, `teacherInvites/${TTOK_VALID}`), { uses: 1, lastRedeemedAt: iso(NOW) });
      return b;
    },
    paths: () => ['teachers/t5', `teacherInvites/${TTOK_VALID}`]
  },
  {
    name: 'teacher:redeem-expired',
    actors: ['teacherInviteExpired'],
    why: 'دعوة مدرس منتهية',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, 'teachers/t6'), { uid: 't6', email: 't6@x.com', name: 'T', subjects: ['math'], stages: ['sec-3'], status: 'pending', inviteToken: TTOK_EXPIRED, createdAt: iso(NOW), updatedAt: iso(NOW) });
      b.update(doc(db, `teacherInvites/${TTOK_EXPIRED}`), { uses: 1, lastRedeemedAt: iso(NOW) });
      return b;
    },
    paths: () => ['teachers/t6', `teacherInvites/${TTOK_EXPIRED}`]
  },
  {
    name: 'teacher:redeem-wrong-email',
    actors: ['teacherInviteeOther'],
    why: 'حساب بيستخدم دعوة مدرس مش على إيميله',
    expect: { allow: [] },
    build: (db, a, { doc, writeBatch }) => {
      const b = writeBatch(db);
      b.set(doc(db, 'teachers/t7'), { uid: 't7', email: 't7@x.com', name: 'T', subjects: ['math'], stages: ['sec-3'], status: 'pending', inviteToken: TTOK_VALID, createdAt: iso(NOW), updatedAt: iso(NOW) });
      b.update(doc(db, `teacherInvites/${TTOK_VALID}`), { uses: 1, lastRedeemedAt: iso(NOW) });
      return b;
    },
    paths: () => ['teachers/t7', `teacherInvites/${TTOK_VALID}`]
  },
  {
    name: 'teacher:use-without-profile',
    actors: ['teacherInvited'],
    why: 'زيادة عدّاد الدعوة من غير ما يتكتب ملف المدرس',
    expect: { allow: [] },
    build: (db, a, { doc, updateDoc }) => updateDoc(doc(db, `teacherInvites/${TTOK_VALID}`), { uses: 1, lastRedeemedAt: iso(NOW) }),
    paths: () => [`teacherInvites/${TTOK_VALID}`]
  },
  {
    name: 'admin:revoke-activation-code',
    actors: ['studentAdmin', 'superAdmin', 'free'],
    why: 'الأدمن بيلغي كود',
    expect: { allow: ['studentAdmin', 'superAdmin'] },
    build: (db, a, { doc, updateDoc }) => updateDoc(doc(db, 'activationCodes/CODE_PRO_1M'), { status: 'Revoked' }),
    paths: () => ['activationCodes/CODE_PRO_1M']
  }
];

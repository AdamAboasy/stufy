// عالم الاختبار: الأدوار (actors) والمستندات (seed) اللي المصفوفة بتشتغل عليها.
//
// كل دور هنا حالة حقيقية في التطبيق: طالب على كل باقة، تجربة نشطة ومنتهية،
// ملف «مستني كود»، حساب موقوف، ولي أمر متأكد/مش متأكد/ملغي/مربوط بطالبين،
// أدمن عادي وسوبر أدمن، مدعو بدعوة سارية وأخرى منتهية، وأكونت مسجّل دخول
// من غير أي ملف. الهدف: أي فرق بين «مين المفروض يشوف إيه» و«مين بيشوف إيه»
// يبان كحالة فاشلة، مش يتخبى تحت اسم دور عام.

const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();
const NOW = Date.now();

export const TOK_VALID = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
export const TOK_EXPIRED = 'b1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
export const TOK_REDEEMED = 'c1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
export const TOK_OTHER_EMAIL = 'd1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
export const TTOK_VALID = 'e1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
export const TTOK_EXPIRED = 'f1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';

/** ملف طالب بالشكل الحقيقي (الحقول اللي القواعد بتقراها كلها موجودة). */
export const studentDoc = (uid, extra = {}) => ({
  id: uid,
  ownerUid: uid,
  email: `${uid}@x.com`,
  studentId: uid,
  fullName: 'Student',
  fullNameAr: 'طالب',
  isAdmin: false,
  status: 'Active',
  subscriptionPlan: 'Free',
  registrationDate: '2026-01-01',
  subscriptionExpiryDate: iso(NOW + 30 * DAY),
  activationHistory: [{ code: 'OLD-CODE' }],
  notes: '',
  registeredDevices: [{ id: 'dev-1', deviceName: 'Chrome' }],
  trialStartedAt: null,
  ...extra
});

/** مستند ولي أمر بالشكل الحقيقي. */
export const parentDoc = (uid, extra = {}) => ({
  uid,
  email: `${uid}@x.com`,
  nameAr: 'ولي أمر',
  nameEn: 'Parent',
  phone: '01012345678',
  status: 'active',
  studentIds: [],
  createdByUid: 'elite1',
  inviteCode: 'PAR-AAAA-BBBB-CCCC-DDDD',
  ...extra
});

export const inviteDoc = (code, extra = {}) => ({
  code,
  studentId: 'elite1',
  email: 'par1@x.com',
  nameAr: 'ولي أمر',
  nameEn: 'Parent',
  phone: '01012345678',
  status: 'pending',
  createdByUid: 'elite1',
  createdAt: iso(NOW - DAY),
  expiresAt: iso(NOW + 20 * DAY),
  ...extra
});

export const adminInviteDoc = (email, extra = {}) => ({
  email,
  role: 'SUPER_ADMIN',
  status: 'pending',
  createdAt: iso(NOW - DAY),
  expiresAt: iso(NOW + 5 * DAY),
  ...extra
});

export const codeDoc = (code, extra = {}) => ({
  code,
  status: 'Active',
  plan: 'Pro',
  durationMonths: 1,
  maxDevices: 2,
  ...extra
});

/**
 * الأدوار. `email` هو إيميل حساب Firebase، و`docEmail` لو مختلف عن المستند.
 * `verified` = claims.email_verified.
 */
export const ACTORS = [
  { id: 'anon', uid: null },
  { id: 'stranger', uid: 'stranger' },
  { id: 'deletedStudent', uid: 'gone1' },
  { id: 'free', uid: 'free1', plan: 'Free' },
  { id: 'basic', uid: 'basic1', plan: 'Basic' },
  { id: 'pro', uid: 'pro1', plan: 'Pro' },
  { id: 'elite', uid: 'elite1', plan: 'Elite' },
  { id: 'trial', uid: 'trial1', plan: 'Elite', trial: true },
  { id: 'expired', uid: 'exp1', plan: 'Elite', expired: true },
  { id: 'pending', uid: 'pend1', plan: 'Free', pending: true },
  { id: 'suspended', uid: 'susp1', plan: 'Pro', suspended: true },
  { id: 'other', uid: 'other1', plan: 'Free' },
  { id: 'wrongOwner', uid: 'wo1', wrongOwner: true },
  { id: 'emailMismatch', uid: 'em1', docEmail: 'different@x.com' },
  { id: 'studentWithStaff', uid: 'sws1', plan: 'Pro', staffRole: 'STUDENT' },
  { id: 'adminStudent', uid: 'adm2', plan: 'Free', staffRole: 'STUDENT_ADMIN' },
  { id: 'studentAdmin', uid: 'adm', staffRole: 'STUDENT_ADMIN' },
  { id: 'superAdmin', uid: 'root', staffRole: 'SUPER_ADMIN' },
  { id: 'invitedValid', uid: 'inv1', invite: TOK_VALID },
  { id: 'invitedExpired', uid: 'inv2', invite: TOK_EXPIRED },
  { id: 'nonInvitee', uid: 'inv3', invite: TOK_VALID },
  { id: 'parentOK', uid: 'par1', verified: true, parent: { status: 'active', studentIds: ['elite1', 'pro1'] } },
  { id: 'parentNoVerify', uid: 'par2', verified: false, parent: { status: 'active', studentIds: ['elite1'] } },
  { id: 'parentRevoked', uid: 'par3', verified: true, parent: { status: 'revoked', studentIds: ['elite1'] } },
  { id: 'parentProOnly', uid: 'par4', verified: true, parent: { status: 'active', studentIds: ['pro1'] } },
  { id: 'parentTwo', uid: 'par5', verified: true, parent: { status: 'active', studentIds: ['elite1', 'free1'] } },
  { id: 'parentUnlinked', uid: 'par6', verified: true, parent: { status: 'active', studentIds: [] } },
  { id: 'parentPending', uid: 'par7', verified: true, parent: { status: 'pending', studentIds: ['elite1'] } },
  { id: 'newParent', uid: 'par8', verified: true, email: 'newparent@x.com' },
  { id: 'eliteVip', uid: 'evip1', plan: 'Elite VIP' },
  { id: 'trialExpired', uid: 'texp1', plan: 'Elite', trial: true, expired: true },
  { id: 'statusExpired', uid: 'sexp1', plan: 'Pro', statusExpired: true },
  { id: 'noHistory', uid: 'nohist1', plan: 'Free' },
  { id: 'parentOfTrial', uid: 'par9', verified: true, parent: { status: 'active', studentIds: ['trial1'] } },
  { id: 'parentOfExpired', uid: 'par10', verified: true, parent: { status: 'active', studentIds: ['exp1'] } },
  // ---- المدرسين (دور ٢٠/١٢) ----
  { id: 'teacherMath', uid: 't1', teacher: { subjects: ['math'], status: 'active' } },
  { id: 'teacherPhysics', uid: 't2', teacher: { subjects: ['physics'], status: 'active' } },
  { id: 'teacherTwo', uid: 't3', teacher: { subjects: ['math', 'physics'], status: 'active' } },
  { id: 'teacherSuspended', uid: 't4', teacher: { subjects: ['math'], status: 'suspended' } },
  { id: 'teacherInvited', uid: 't5', email: 't5@x.com', teacherInvite: TTOK_VALID },
  { id: 'teacherInviteExpired', uid: 't6', email: 't6@x.com', teacherInvite: TTOK_EXPIRED },
  { id: 'teacherInviteeOther', uid: 't7', email: 't7@x.com', teacherInvite: TTOK_VALID }
];

/** إيميل حساب Firebase للدور. */
export const emailOf = (a) => `${a.uid}@x.com`;

/** المستندات اللي العالم بيبدأ بيها. */
export const buildSeed = () => {
  const seed = [
    // ---- طلاب ----
    ['students/free1', studentDoc('free1', { subscriptionPlan: 'Free' })],
    ['students/basic1', studentDoc('basic1', { subscriptionPlan: 'Basic', subscriptionExpiryDate: iso(NOW + 90 * DAY) })],
    ['students/pro1', studentDoc('pro1', { subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * DAY) })],
    ['students/elite1', studentDoc('elite1', { subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 300 * DAY) })],
    ['students/trial1', studentDoc('trial1', {
      subscriptionPlan: 'Elite',
      subscriptionExpiryDate: iso(NOW + 2 * DAY),
      trialStartedAt: iso(NOW - DAY),
      activationHistory: [{ code: 'TRIAL', isTrial: true }]
    })],
    ['students/exp1', studentDoc('exp1', {
      subscriptionPlan: 'Elite',
      subscriptionExpiryDate: iso(NOW - 30 * DAY),
      activationHistory: [{ code: 'ELITE-1M' }]
    })],
    // «مستني كود»: مالهوش اشتراك ساري، فالتاريخ بيبدأ من لحظة التفعيل.
    ['students/pend1', studentDoc('pend1', {
      subscriptionPlan: 'Free',
      subscriptionExpiryDate: null,
      activationPending: true,
      activationHistory: []
    })],
    ['students/susp1', studentDoc('susp1', { subscriptionPlan: 'Pro', status: 'Suspended' })],
    ['students/other1', studentDoc('other1', { subscriptionPlan: 'Free' })],
    ['students/wo1', studentDoc('wo1', { ownerUid: 'someone-else' })],
    ['students/em1', studentDoc('em1', { email: 'different@x.com' })],
    ['students/adm2', studentDoc('adm2', { subscriptionPlan: 'Free' })],
    ['students/sws1', studentDoc('sws1', { subscriptionPlan: 'Pro' })],
    ['students/evip1', studentDoc('evip1', { subscriptionPlan: 'Elite VIP', subscriptionExpiryDate: iso(NOW + 200 * DAY) })],
    ['students/texp1', studentDoc('texp1', {
      subscriptionPlan: 'Elite',
      subscriptionExpiryDate: iso(NOW - 5 * DAY),
      trialStartedAt: iso(NOW - 8 * DAY),
      activationHistory: [{ code: 'TRIAL', isTrial: true }]
    })],
    ['students/sexp1', studentDoc('sexp1', { subscriptionPlan: 'Pro', status: 'Expired' })],
    ['students/nohist1', studentDoc('nohist1', { subscriptionPlan: 'Free', activationHistory: [] })],

    // ---- أدوار الموظفين ----
    ['staff/root', { uid: 'root', email: 'root@x.com', role: 'SUPER_ADMIN' }],
    ['staff/adm', { uid: 'adm', email: 'adm@x.com', role: 'STUDENT_ADMIN' }],
    ['staff/adm2', { uid: 'adm2', email: 'adm2@x.com', role: 'STUDENT_ADMIN' }],
    ['staff/sws1', { uid: 'sws1', email: 'sws1@x.com', role: 'STUDENT' }],

    // ---- أجهزة التذكير ----
    ['students/free1/devices/dev-free', { id: 'dev-free', token: 'tok-free' }],
    ['students/elite1/devices/dev-elite', { id: 'dev-elite', token: 'tok-elite' }],
    ['students/other1/devices/dev-other', { id: 'dev-other', token: 'tok-other' }],

    // ---- دعوات الإدارة العليا ----
    [`adminInvites/${TOK_VALID}`, adminInviteDoc('inv1@x.com')],
    [`adminInvites/${TOK_EXPIRED}`, adminInviteDoc('inv2@x.com', { expiresAt: iso(NOW - DAY) })],
    [`adminInvites/${TOK_REDEEMED}`, adminInviteDoc('inv1@x.com', { status: 'redeemed', redeemedBy: 'inv1' })],
    [`adminInvites/${TOK_OTHER_EMAIL}`, adminInviteDoc('someone@x.com')],

    // ---- إعدادات وبيانات عامة ----
    ['appMeta/config', { appName: 'SSP', maintenance: false }],
    ['question_hidden/q1', { questionId: 'q1', hidden: true }],
    ['events/e1', { event: 'entry_view', anonId: 'anon-1', day: '2026-12-19', params: {}, at: new Date(NOW - DAY) }],
    ['auditLogs/l1', {
      id: 'l1', adminId: 'root', adminName: 'Root', targetStudentId: 'free1', studentName: 'Student',
      actionSource: 'ADMIN', changedField: 'plan', oldValue: 'Free', newValue: 'Pro', reason: 'upgrade',
      timestamp: '2026-12-19'
    }],

    // ---- أكواد التفعيل ----
    ['activationCodes/CODE_PRO_1M', codeDoc('CODE_PRO_1M')],
    ['activationCodes/CODE_ELITE_12M', codeDoc('CODE_ELITE_12M', { plan: 'Elite', durationMonths: 12, maxDevices: 3 })],
    ['activationCodes/CODE_REDEEMED', codeDoc('CODE_REDEEMED', { status: 'Redeemed', redeemedByUid: 'pro1' })],
    ['activationCodes/CODE_REVOKED', codeDoc('CODE_REVOKED', { status: 'Revoked' })],

    // ---- دعوات أولياء الأمور ----
    ['parentInvites/PAR-AAAA-BBBB-CCCC-DDDD', inviteDoc('PAR-AAAA-BBBB-CCCC-DDDD')],
    ['parentInvites/PAR-WRONG-EMAIL-XXXX', inviteDoc('PAR-WRONG-EMAIL-XXXX', { email: 'someone@x.com' })],
    ['parentInvites/PAR-EXPIRED-YYYY-0000', inviteDoc('PAR-EXPIRED-YYYY-0000', { expiresAt: iso(NOW - DAY) })],
    ['parentInvites/PAR-REDEEMED-ZZZZ-1111', inviteDoc('PAR-REDEEMED-ZZZZ-1111', { status: 'redeemed', redeemedByUid: 'par1' })],

    // ---- حسابات أولياء الأمور ----
    ['parents/par1', parentDoc('par1', { studentIds: ['elite1', 'pro1'] })],
    ['parents/par2', parentDoc('par2', { studentIds: ['elite1'] })],
    ['parents/par3', parentDoc('par3', { status: 'revoked', studentIds: ['elite1'] })],
    ['parents/par4', parentDoc('par4', { studentIds: ['pro1'] })],
    ['parents/par5', parentDoc('par5', { studentIds: ['elite1', 'free1'] })],
    ['parents/par6', parentDoc('par6', { studentIds: [] })],
    ['parents/par7', parentDoc('par7', { status: 'pending', studentIds: ['elite1'] })],
    ['parents/par9', parentDoc('par9', { studentIds: ['trial1'] })],
    ['parents/par10', parentDoc('par10', { studentIds: ['exp1'] })],

    // ---- المدرسين ----
    ['teachers/t1', { uid: 't1', email: 't1@x.com', name: 'Math Teacher', subjects: ['math'], status: 'active', createdAt: iso(NOW - 5 * DAY), updatedAt: iso(NOW - 5 * DAY) }],
    ['teachers/t2', { uid: 't2', email: 't2@x.com', name: 'Physics Teacher', subjects: ['physics'], status: 'active', createdAt: iso(NOW - 5 * DAY), updatedAt: iso(NOW - 5 * DAY) }],
    ['teachers/t3', { uid: 't3', email: 't3@x.com', name: 'Both', subjects: ['math', 'physics'], status: 'active', createdAt: iso(NOW - 5 * DAY), updatedAt: iso(NOW - 5 * DAY) }],
    ['teachers/t4', { uid: 't4', email: 't4@x.com', name: 'Suspended', subjects: ['math'], status: 'suspended', createdAt: iso(NOW - 5 * DAY), updatedAt: iso(NOW - 5 * DAY) }],
    [`teacherInvites/${TTOK_VALID}`, { email: 't5@x.com', status: 'pending', createdAt: iso(NOW - DAY), expiresAt: iso(NOW + 5 * DAY) }],
    [`teacherInvites/${TTOK_EXPIRED}`, { email: 't6@x.com', status: 'pending', createdAt: iso(NOW - 9 * DAY), expiresAt: iso(NOW - DAY) }],
    ['questionReviews/math/books/b1/items/q1', { questionId: 'q1', bookKey: 'b1', subject: 'math', lessonId: 'l1', status: 'approved', version: 1, teacherUid: 't1', teacherName: 'Math', reviewedAt: iso(NOW - DAY), updatedAt: iso(NOW - DAY) }],
    ['questionChanges/c1', { questionId: 'q1', bookKey: 'b1', subject: 'math', lessonId: 'l1', action: 'edited', before: {}, after: {}, teacherUid: 't1', teacherName: 'Math', at: iso(NOW - DAY) }],

    // ---- ملفات الكتب (مقفولة تمامًا) ----
    ['bookFiles/f1', { name: 'book.pdf' }],
    ['bookFiles/f1/chunks/c1', { text: 'chunk' }]
  ];
  return new Map(seed);
};

export const SEED = buildSeed();

/** يزرع العالم كله بقواعد متجاهَلة (نفس أسلوب باقي الاختبارات). */
export const seedWorld = async (env) => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const writes = [];
    for (const [path, data] of SEED) writes.push(setDocRef(db, path, data));
    await Promise.all(writes);
  });
};

// setDoc من غير استيراد الـSDK هنا (بيتجنب دايرة استيراد مع الحالة)
const setDocRef = async (db, path, data) => {
  const { doc, setDoc } = await import('firebase/firestore');
  return setDoc(doc(db, path), data);
};

/** يرجّع مستند لحالته الأصلية (أو يمسحه لو مش من ضمن الـseed). */
export const restoreDoc = async (env, path) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const { doc, setDoc, deleteDoc } = await import('firebase/firestore');
    if (SEED.has(path)) await setDoc(doc(db, path), SEED.get(path));
    else await deleteDoc(doc(db, path));
  });
};

// دعوة إضافية لإضافة أخ/أخت على نفس حساب ولي الأمر (سيناريو batch)
SEED.set('parentInvites/PAR-SIBLING-0000-1111', inviteDoc('PAR-SIBLING-0000-1111', { studentId: 'free1', email: 'par1@x.com', createdByUid: 'free1' }));
SEED.set('parentInvites/PAR-NEWPARENT-0000-0000', inviteDoc('PAR-NEWPARENT-0000-0000', { email: 'newparent@x.com' }));

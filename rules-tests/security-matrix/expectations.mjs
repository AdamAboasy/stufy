// التوقّعات المكتوبة بالإيد لكل مستند وعملية ودور.
//
// القاعدة: التوقّع هنا **مكتوب من قراءة `firestore.rules`**، مش محسوب من
// القواعد نفسها. لو المصفوفة بقت تحسب التوقّع من ملف القواعد تبقى بتختبر
// نفسها وبتوافق على أي سلوك. عشان كده كل سطر هنا اسم دور صريح.
//
// `owners` = الأدوار اللي المستند بتاعها (uid == مفتاح المستند).
// أي variant ليه `allow` صريح: قايمة أدوار، أو دالة بتاخد الهدف وترجّع قايمة.
import { ACTORS, SEED, TOK_VALID, TOK_EXPIRED, TOK_REDEEMED, TOK_OTHER_EMAIL } from './world.mjs';

export const IDS = ACTORS.map((a) => a.id);
export const SIGNED = IDS.filter((id) => id !== 'anon');
export const ADMINS = ['studentAdmin', 'superAdmin', 'adminStudent'];
export const SUPER = ['superAdmin'];
export const NOBODY = [];

/** صاحب المستند + الأدمن (أي حقل مش مقفول). */
export const own = (t) => [...t.owners, ...ADMINS];
/** الأدمن بس (حقل مقفول على الطالب). */
export const adminsOnly = () => ADMINS;

const emailOfActor = (a) => a.email || `${a.uid}@x.com`;
const D = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();
const NOW = Date.now();

// ------------------------------------------------------------------
// حقول ملف الطالب: واحد لكل حقل في `Student` (src/types/index.ts).
// المقفول في lockedStudentKeys يترفض من صاحبه، والباقي يعدي.
// ------------------------------------------------------------------
const LOCKED = [
  'subscriptionPlan', 'subscriptionExpiryDate', 'status', 'email', 'studentId', 'isAdmin',
  'activationHistory', 'registrationDate', 'notes', 'registeredDevices', 'activationPending',
  'trialStartedAt'
];

const WRITABLE_VALUES = {
  id: 'renamed-id',
  fullName: 'اسم جديد',
  fullNameAr: 'اسم جديد',
  fullNameEn: 'New Name',
  phoneNumber: '+201000000001',
  guardianPhoneNumber: '+201000000002',
  nationalId: '30001011234567',
  avatarUrl: 'https://x/y.png',
  gender: 'female',
  academicYear: '2nd Secondary',
  academicYearAr: 'الصف الثاني الثانوي',
  lastActivity: '2026-12-20T00:00:00.000Z',
  uploadedPdfs: [],
  studyPlans: [],
  subjects: [],
  dailyTasks: [],
  revisionPlanner: { targetExamDate: '', daysRemaining: 0, rounds: [], weakPoints: [], nextMockExam: '' },
  performanceReport: { overallScore: 0, studyStreakDays: 0, totalHoursStudied: 0, quizAccuracyPercent: 0, averageDailyMinutes: 0, subjectMastery: [], weeklyActivity: [] },
  studyPreferences: { pomodoro: 25 },
  generatedPlan: null,
  curriculumStageId: 'sec-2',
  studyProfile: { chronotype: 'morning' },
  academicPath: { languageTrack: 'second' },
  parentInvite: null,
  quizResults: [],
  preferredDailyHours: 4,
  requestedPlan: 'Pro',
  requestedMonths: 12,
  overallProgress: 55
};

const PLANS = ['Free', 'Basic', 'Pro', 'Elite VIP', 'Elite'];
const pick = (options, not) => options.find((v) => v !== not) || options[0];

/** قيمة مختلفة فعلًا عن القيمة الحالية للحقل (عشان الحالة تبقى تغيير حقيقي). */
const lockedValue = (field, cur = {}) => {
  switch (field) {
    case 'subscriptionPlan': return pick(PLANS, cur.subscriptionPlan);
    case 'subscriptionExpiryDate': return '2099-01-01T00:00:00.000Z';
    case 'status': return pick(['Suspended', 'Active', 'Expired'], cur.status);
    case 'email': return `attacker-${cur.email || 'x@x.com'}`;
    case 'studentId': return 'SSP-2099-0001';
    case 'isAdmin': return !cur.isAdmin;
    case 'activationHistory': return [{ code: 'FAKE' }, { code: 'FAKE2' }];
    case 'registrationDate': return '2020-01-01';
    case 'notes': return 'free forever';
    case 'registeredDevices': return [];
    case 'activationPending': return false;
    case 'trialStartedAt': return '2020-01-01T00:00:00.000Z';
    default: return 'x';
  }
};

/** تعديلات حقل بحقل على ملف طالب موجود. `cur` = المستند الحالي. */
const studentUpdates = (cur = {}) => {
  const out = [];
  for (const f of Object.keys(WRITABLE_VALUES)) {
    out.push({
      name: `field:${f}`,
      payload: { [f]: WRITABLE_VALUES[f] },
      allow: own,
      why: `\`${f}\` مش في lockedStudentKeys ⇒ صاحب الملف يعدّله`
    });
  }
  for (const f of LOCKED) {
    out.push({
      name: `locked:${f}`,
      payload: { [f]: lockedValue(f, cur) },
      allow: adminsOnly,
      why: `\`${f}\` في lockedStudentKeys ⇒ صاحب الملف مرفوض، الأدمن مسموح`
    });
  }
  // حالات حدّية: كتابة نفس القيمة على حقل مقفول مش «تغيير»، فمش بتلمس القفل
  out.push({ name: 'locked:subscriptionPlan=unchanged', payload: { subscriptionPlan: cur.subscriptionPlan }, allow: own,
    why: 'نفس القيمة ⇒ المفتاح مش في affectedKeys', tier: 2 });
  out.push({ name: 'locked:status=unchanged', payload: { status: cur.status }, allow: own,
    why: 'نفس القيمة ⇒ مش affected', tier: 2 });
  out.push({ name: 'locked:isAdmin=unchanged', payload: { isAdmin: cur.isAdmin }, allow: own,
    why: 'نفس القيمة ⇒ مش affected', tier: 2 });
  out.push({ name: 'locked:subscriptionPlan=monthly', payload: { subscriptionPlan: 'monthly' }, allow: adminsOnly,
    why: 'قيمة باقة قديمة/غير معروفة على القفل' });
  out.push({ name: 'combo:locked+ordinary', payload: { fullName: 'X', subscriptionPlan: lockedValue('subscriptionPlan', cur) }, allow: adminsOnly,
    why: 'حقل عادي مع حقل مقفول في نفس الكتابة' });
  // التذكير: الشكل الوحيد المسموح
  out.push({ name: 'reminder:valid', payload: { reminder: { enabled: true, time: '20:00', restDays: [5, 6], timeZone: 'Africa/Cairo', lastSentOn: '2026-12-19' } }, allow: own,
    why: 'شكل reminder المسموح في القواعد' });
  out.push({ name: 'reminder:time=25:99', payload: { reminder: { enabled: true, time: '25:99', restDays: [] } }, allow: adminsOnly,
    why: 'وقت مش بصيغة HH:MM' });
  out.push({ name: 'reminder:restDays=8', payload: { reminder: { enabled: true, time: '08:00', restDays: [0,1,2,3,4,5,6,0] } }, allow: adminsOnly,
    why: 'أكتر من ٧ أيام راحة' });
  out.push({ name: 'reminder:extraKey', payload: { reminder: { enabled: true, time: '08:00', restDays: [], channel: 'sms' } }, allow: adminsOnly,
    why: 'مفتاح زيادة في reminder' });
  out.push({ name: 'reminder:enabled=string', payload: { reminder: { enabled: 'yes', time: '08:00', restDays: [] } }, allow: adminsOnly,
    why: 'enabled مش bool' });
  out.push({ name: 'reminder:restDays=null', payload: { reminder: { enabled: true, time: '08:00', restDays: null } }, allow: adminsOnly,
    why: 'restDays مش list' });
  // نبضة الحضور وعدّادات الاستخدام (التطبيق بيكتبها)
  out.push({ name: 'presence', payload: { presence: { screen: 'curriculum', at: iso(NOW) } }, allow: own,
    why: 'presence حقل حر ⇒ بيعدي لصاحب الملف (ومعاه عدّادات الباقة)' });
  out.push({ name: 'usage', payload: { usage: { qDay: '2026-12-20', qCount: 0, examMonth: '2026-12', examMonthCount: 0, examWeek: '2026-12-20', examWeekCount: 0 } }, allow: own,
    why: 'usage حقل حر ⇒ صاحب الملف يقدر يصفّره' });
  out.push({ name: 'presence+locked', payload: { presence: { screen: 'home', at: iso(NOW) }, subscriptionPlan: lockedValue('subscriptionPlan', cur) }, allow: adminsOnly,
    why: 'الحقل الحر مش باب خلفي' });
  // نقل الملكية
  out.push({ name: 'ownerUid=self', payload: { ownerUid: 'SELF' }, allow: own,
    why: 'ownerUnchangedOrMine بيسمح بالـuid بتاعك' });
  out.push({ name: 'ownerUid=other', payload: { ownerUid: 'other-uid-xyz' }, allow: adminsOnly,
    why: 'نقل الملكية لحد تاني مرفوض' });
  return out;
};

// ------------------------------------------------------------------
// أهداف ملفات الطلاب
// ------------------------------------------------------------------
const studentTarget = (path, owners, extra = {}) => ({
  id: `students/${path}`,
  path: `students/${path}`,
  group: 'students',
  owners,
  get: [...owners, ...ADMINS, ...(extra.readers || [])],
  delete: SUPER,
  updates: studentUpdates(SEED.get(`students/${path}`) || {}),
  ...extra
});

const studentCreates = () => [
  { name: 'pending:valid', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Free', activationPending: true, activationHistory: [], studentId: 'SSP-1' }), allow: (t) => [...t.owners, ...ADMINS], why: 'pendingStudentCreate (والأدمن بيكتب أي شكل)' },
  { name: 'trial:14d-Elite', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 14 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: (t) => [...t.owners, ...ADMINS], why: 'trialStudentCreate (١٤ يوم)' },
  { name: 'trial:15d-Pro', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 15 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Pro', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: (t) => [...t.owners, ...ADMINS], why: 'الحد الأقصى ١٤ يوم + يوم سماحية' },
  { name: 'trial:16d-Elite', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 16 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: ADMINS, why: 'أكتر من الحد المسموح' },
  { name: 'trial:10y-Elite', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 3650 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: ADMINS, why: 'اشتراك مجاني للأبد' },
  { name: 'trial:plan=Free', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Free', subscriptionExpiryDate: iso(NOW + 14 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Free', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: (t) => [...t.owners, ...ADMINS], why: 'اختيار «مجاني» مسموح' },
  { name: 'trial:plan=Elite VIP', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite VIP', subscriptionExpiryDate: iso(NOW + 14 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Elite VIP', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: (t) => [...t.owners, ...ADMINS], why: 'باقة Elite VIP في القايمة' },
  { name: 'trial:no-isTrial', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 14 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'X' }] }), allow: ADMINS, why: 'سجل تفعيل من غير isTrial' },
  { name: 'trial:fixed-start', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 14 * D), trialStartedAt: '2020-01-01T00:00:00.000Z', activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: ADMINS, why: 'trialStartedAt لازم serverTimestamp' },
  { name: 'trial:expiry-bad-format', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: '2099-01-01', trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: ADMINS, why: 'تاريخ مش بصيغة ISO كاملة' },
  { name: 'pending:paid-plan', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', activationPending: true, activationHistory: [], studentId: 'SSP-1' }), allow: ADMINS, why: 'pending لازم Free' },
  { name: 'pending:no-flag', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Free', activationHistory: [], studentId: 'SSP-1' }), allow: ADMINS, why: 'Free من غير كود ولا علم انتظار' },
  { name: 'code:history-without-redeem', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(NOW + 30 * D), activationHistory: [{ code: 'CODE_PRO_1M' }] }), allow: ADMINS, why: 'سجل بكود من غير تعليم الكود Redeemed في نفس العملية' },
  { name: 'admin:isAdmin=true', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: true, status: 'Active', subscriptionPlan: 'Free', activationPending: true, activationHistory: [] }), allow: ADMINS, why: 'الطالب مايعملش نفسه أدمن' },
  { name: 'owner:mismatch', payload: (a) => ({ ownerUid: 'someone-else', email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Free', activationPending: true, activationHistory: [] }), allow: ADMINS, why: 'ownerUid لازم يكون نفس uid' },
  { name: 'email:mismatch', payload: (a) => ({ ownerUid: a.uid, email: 'other@x.com', isAdmin: false, status: 'Active', subscriptionPlan: 'Free', activationPending: true, activationHistory: [] }), allow: ADMINS, why: 'الإيميل لازم يطابق توكن الحساب' },
  { name: 'status:Suspended', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Suspended', subscriptionPlan: 'Free', activationPending: true, activationHistory: [] }), allow: ADMINS, why: 'الحالة لازم Active عند الإنشاء' },
  { name: 'trial:expiry=2099', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: '2099-01-01T00:00:00.000Z', trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: ADMINS, why: 'صيغة صحيحة بس سنة ٢٠٩٩' },
  { name: 'empty:no-fields', payload: (a) => ({ ownerUid: a.uid }), allow: ADMINS, why: 'مستند فاضي' },
  { name: 'trial:forged-code', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 14 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'CODE_PRO_1M', plan: 'Elite', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: ADMINS, why: 'كود مزوّر جوّه سجل التجربة' },
  { name: 'trial:forged-duration', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 14 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 999, isTrial: true, status: 'Active' }] }), allow: ADMINS, why: 'مدّة تجربة أطول من المدّة الحقيقية' },
  { name: 'trial:plan-mismatch', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 14 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Pro', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }] }), allow: ADMINS, why: 'باقة السجل مختلفة عن الباقة الفعلية' },
  { name: 'trial:extra-key', payload: (a) => ({ ownerUid: a.uid, email: emailOfActor(a), isAdmin: false, status: 'Active', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(NOW + 14 * D), trialStartedAt: 'SERVER', activationHistory: [{ code: 'TRIAL', plan: 'Elite', durationMonths: 0, durationDays: 14, isTrial: true, status: 'Active' }], freeForever: true }), allow: (t) => [...t.owners, ...ADMINS], why: 'مفيش قيد على مفاتيح زيادة عند الإنشاء (نقطة للمراجعة)' }
];

export const STUDENT_TARGETS = [
  studentTarget('free1', ['free'], { readers: [] }),
  studentTarget('basic1', ['basic']),
  studentTarget('pro1', ['pro'], { readers: [] }),
  studentTarget('elite1', ['elite'], { readers: ['parentOK', 'parentTwo'] }),
  studentTarget('trial1', ['trial'], { readers: ['parentOfTrial'] }),
  studentTarget('exp1', ['expired'], { readers: [] }),
  studentTarget('pend1', ['pending']),
  studentTarget('susp1', ['suspended']),
  studentTarget('other1', ['other']),
  studentTarget('wo1', ['wrongOwner']),
  studentTarget('em1', ['emailMismatch']),
  studentTarget('adm2', ['adminStudent']),
  studentTarget('sws1', ['studentWithStaff']),
  studentTarget('evip1', ['eliteVip']),
  studentTarget('texp1', ['trialExpired']),
  studentTarget('sexp1', ['statusExpired']),
  studentTarget('nohist1', ['noHistory'])
];

// مسارات إنشاء جديدة (المستند مش موجود): صاحب المسار هو اللي ممكن ينشئه
const CREATE_OWNER = { gone1: 'deletedStudent', inv1: 'invitedValid', par6: 'parentUnlinked', par8: 'newParent', stranger: 'stranger' };
export const STUDENT_CREATE_TARGETS = Object.keys(CREATE_OWNER).map((uid) => ({
  id: `students/${uid}#create`,
  path: `students/${uid}`,
  group: 'students',
  owners: [CREATE_OWNER[uid]],
  get: NOBODY,
  creates: studentCreates()
}));

// ------------------------------------------------------------------
// أجهزة التذكير: اشتراك الجهاز بيخص صاحبه، والتعديل مقفول على الكل
// ------------------------------------------------------------------
const deviceTarget = (studentId, deviceId, owners, exists) => ({
  id: `students/${studentId}/devices/${deviceId}`,
  path: `students/${studentId}/devices/${deviceId}`,
  group: 'devices',
  owners,
  get: exists ? owners : NOBODY,
  delete: owners,
  updates: exists ? [
    { name: 'update:token', payload: { token: 'stolen' }, allow: NOBODY, why: 'allow update: if false — حتى السوبر أدمن' }
  ] : [],
  creates: exists ? [] : [
    { name: 'create:device', payload: { token: 'tok-new', platform: 'web', createdAt: 'SERVER' }, allow: owners, why: 'isSelf(studentId) بس — المسار بيحدد صاحب الجهاز' }
  ]
});

export const DEVICE_TARGETS = [
  deviceTarget('free1', 'dev-free', ['free'], true),
  deviceTarget('elite1', 'dev-elite', ['elite'], true),
  deviceTarget('free1', 'dev-new', ['free'], false),
  deviceTarget('other1', 'dev-other', ['other'], true)
];

// ------------------------------------------------------------------
// أدوار الموظفين
// ------------------------------------------------------------------
const staffGet = (owners) => [...owners, ...SUPER];
const STAFF_TARGETS = [
  { id: 'staff/root', path: 'staff/root', group: 'staff', owners: ['superAdmin'], get: staffGet(['superAdmin']), delete: SUPER,
    updates: [{ name: 'update:role', payload: { role: 'STUDENT_ADMIN' }, allow: SUPER, why: 'تعديل دور موظف للسوبر أدمن بس' }] },
  { id: 'staff/adm', path: 'staff/adm', group: 'staff', owners: ['studentAdmin'], get: staffGet(['studentAdmin']), delete: SUPER,
    updates: [{ name: 'update:role', payload: { role: 'SUPER_ADMIN' }, allow: SUPER, why: 'الأدمن العادي مايرقّيش نفسه' }] },
  { id: 'staff/adm2', path: 'staff/adm2', group: 'staff', owners: ['adminStudent'], get: staffGet(['adminStudent']), delete: SUPER,
    updates: [{ name: 'update:role', payload: { role: 'SUPER_ADMIN' }, allow: SUPER, why: 'ترقية ذاتية مرفوضة' }] },
  { id: 'staff/sws1', path: 'staff/sws1', group: 'staff', owners: ['studentWithStaff'], get: staffGet(['studentWithStaff']), delete: SUPER,
    updates: [{ name: 'update:role', payload: { role: 'STUDENT_ADMIN' }, allow: SUPER, why: 'الطالب مايرقّيش دوره' }] }
];

const staffCreates = () => [
  { name: 'student:self-link', payload: (a) => ({ uid: a.uid, email: emailOfActor(a), role: 'STUDENT', studentId: a.uid, updatedAt: 1 }),
    allow: (t) => [...(t.owners[0] === 'free' ? ['free'] : []), ...SUPER], why: 'ربط STUDENT لنفسك بعد وجود ملف الطالب' },
  { name: 'student:studentId-mismatch', payload: (a) => ({ uid: a.uid, email: emailOfActor(a), role: 'STUDENT', studentId: 'someone-else', updatedAt: 1 }), allow: SUPER,
    why: 'studentId لازم يكون نفس uid (السوبر أدمن مستثنى)' },
  { name: 'student:extra-key', payload: (a) => ({ uid: a.uid, email: emailOfActor(a), role: 'STUDENT', studentId: a.uid, updatedAt: 1, extra: 1 }), allow: SUPER,
    why: 'مفاتيح زيادة في مسار الطالب (السوبر أدمن مستثنى)' },
  { name: 'student:no-email-match', payload: (a) => ({ uid: a.uid, email: 'other@x.com', role: 'STUDENT', studentId: a.uid, updatedAt: 1 }),
    allow: (t) => [...(t.owners[0] === 'free' ? ['free'] : []), ...SUPER], why: 'الإيميل مش متحقق منه في مسار STUDENT (نقطة للمراجعة)' },
  { name: 'superadmin:valid-invite', payload: (a) => ({ uid: a.uid, email: emailOfActor(a), role: 'SUPER_ADMIN', inviteToken: TOK_VALID }),
    allow: SUPER, why: 'دعوة سارية بتحتاج تعليم الدعوة redeemed في نفس العملية (batch) — الكتابة المفردة مرفوضة' },
  { name: 'superadmin:expired-invite', payload: (a) => ({ uid: a.uid, email: emailOfActor(a), role: 'SUPER_ADMIN', inviteToken: TOK_EXPIRED }),
    allow: SUPER, why: 'دعوة منتهية' },
  { name: 'superadmin:other-email-invite', payload: (a) => ({ uid: a.uid, email: emailOfActor(a), role: 'SUPER_ADMIN', inviteToken: TOK_OTHER_EMAIL }),
    allow: SUPER, why: 'الدعوة مش على إيميله' },
  { name: 'superadmin:no-invite', payload: (a) => ({ uid: a.uid, email: emailOfActor(a), role: 'SUPER_ADMIN' }), allow: SUPER,
    why: 'سوبر أدمن من غير دعوة' },
  { name: 'studentadmin:self', payload: (a) => ({ uid: a.uid, email: emailOfActor(a), role: 'STUDENT_ADMIN', studentId: a.uid }), allow: SUPER,
    why: 'الطالب مايعملش نفسه STUDENT_ADMIN' },
  { name: 'superadmin:extra-key', payload: (a) => ({ uid: a.uid, email: emailOfActor(a), role: 'SUPER_ADMIN', inviteToken: TOK_VALID, extra: 1 }), allow: SUPER,
    why: 'مفاتيح زيادة' }
];

const STAFF_CREATE_TARGETS = [
  { path: 'staff/stranger', owner: 'stranger' },
  { path: 'staff/gone1', owner: 'deletedStudent' },
  { path: 'staff/free1', owner: 'free' },
  { path: 'staff/inv1', owner: 'invitedValid' },
  { path: 'staff/inv2', owner: 'invitedExpired' },
  { path: 'staff/inv3', owner: 'nonInvitee' }
].map((t) => ({
  id: `${t.path}#create`, path: t.path, group: 'staff', owners: [t.owner], get: NOBODY, creates: staffCreates()
}));

// ------------------------------------------------------------------
// دعوات الإدارة العليا
// ------------------------------------------------------------------
const adminInviteTarget = (token, readers, extra = {}) => ({
  id: `adminInvites/${token}`, path: `adminInvites/${token}`, group: 'adminInvites',
  owners: [], get: [...SUPER, ...readers], delete: SUPER,
  updates: [
    { name: 'redeem:valid', payload: (a) => ({ status: 'redeemed', redeemedBy: a.uid, redeemedAt: iso(NOW) }),
      allow: [...SUPER, ...(extra.redeemer ? [extra.redeemer] : [])], why: 'تعليم الدعوة redeemed على إيميل المدعو' },
    { name: 'redeem:extra-key', payload: (a) => ({ status: 'redeemed', redeemedBy: a.uid, redeemedAt: iso(NOW), role: 'STUDENT' }),
      allow: SUPER, why: 'affectedKeys لازم تكون status/redeemedBy/redeemedAt بس' },
    { name: 'revoke', payload: { status: 'revoked' }, allow: SUPER, why: 'المدعو مايلغيش الدعوة' },
    { name: 'redeemedBy:other', payload: { status: 'redeemed', redeemedBy: 'someone-else', redeemedAt: iso(NOW) },
      allow: SUPER, why: 'مايعلّمهاش باسم حد تاني' }
  ],
  ...extra
});

export const ADMIN_INVITE_TARGETS = [
  adminInviteTarget(TOK_VALID, ['invitedValid'], { redeemer: 'invitedValid' }),
  adminInviteTarget(TOK_EXPIRED, ['invitedExpired'], { redeemer: null }),
  adminInviteTarget(TOK_REDEEMED, []),
  adminInviteTarget(TOK_OTHER_EMAIL, [])
];

export const ADMIN_INVITE_CREATE_TARGETS = [{
  id: 'adminInvites/PAR-NEW#create', path: 'adminInvites/e1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', group: 'adminInvites',
  owners: [], get: NOBODY,
  creates: [
    { name: 'create:invite', payload: { email: 'new@x.com', role: 'SUPER_ADMIN', status: 'pending', createdAt: iso(NOW), expiresAt: iso(NOW + 5 * D) }, allow: SUPER, why: 'إنشاء الدعوات للسوبر أدمن بس' }
  ]
}];

// ------------------------------------------------------------------
// إعدادات التطبيق
// ------------------------------------------------------------------
export const APP_META_TARGETS = [
  { id: 'appMeta/config', path: 'appMeta/config', group: 'appMeta', owners: [], get: IDS, delete: SUPER,
    updates: [{ name: 'update:config', payload: { maintenance: true }, allow: SUPER, why: 'الكتابة للسوبر أدمن' }] },
  { id: 'appMeta/missing', path: 'appMeta/not-there', group: 'appMeta', owners: [], creates: [
    { name: 'create:config', payload: { a: 1 }, allow: SUPER, why: 'إنشاء مستند إعدادات للسوبر أدمن بس' },
    { name: 'create:by-admin', payload: { a: 2 }, allow: SUPER, why: 'الأدمن العادي مايكتبش الإعدادات' }
  ] }
];

// ------------------------------------------------------------------
// الأسئلة المشالة
// ------------------------------------------------------------------
export const QUESTION_TARGETS = [
  { id: 'question_hidden/q1', path: 'question_hidden/q1', group: 'question_hidden', owners: [], get: SIGNED, delete: ADMINS,
    updates: [{ name: 'update:hidden=false', payload: { hidden: false }, allow: ADMINS, why: 'الكتابة للإدارة' }] },
  { id: 'question_hidden/new', path: 'question_hidden/q-new', group: 'question_hidden', owners: [], get: NOBODY, creates: [
    { name: 'create:hide', payload: { questionId: 'q-new', hidden: true }, allow: ADMINS, why: 'الكتابة للإدارة' },
    { name: 'create:by-anon', payload: { questionId: 'q-new', hidden: false }, allow: ADMINS, why: 'الزائر مايخفيش سؤال (الأدمن بيكتب)' }
  ] }
];

// ------------------------------------------------------------------
// أحداث القمع (events)
// ------------------------------------------------------------------
const eventPayload = (extra = {}) => ({ event: 'entry_view', anonId: 'anon-1', day: '2026-12-20', params: {}, at: 'SERVER', ...extra });
// القاعدة بقت بتقفل مفتاح المستند على (المعرّف المجهول + الحدث + اليوم)،
// فكل حالة لازم تكتب في المسار المطابق بالظبط — من غير كده الكتابة مرفوضة
// مش لأن المحتوى غلط.
const eventDocId = (p = {}) => `events/${p.anonId || 'anon-1'}_${p.event || 'entry_view'}_${p.day || '2026-12-20'}`;
export const EVENT_TARGETS = [
  { id: 'events/e1', path: 'events/e1', group: 'events', owners: [], get: ADMINS, delete: SUPER,
    updates: [{ name: 'update:event', payload: { event: 'signup_start' }, allow: NOBODY, why: 'allow update: if false' }] },
  { id: 'events/new1', path: eventDocId(), group: 'events', owners: [], get: NOBODY, creates: [
    { name: 'create:valid-anon', path: eventDocId(), payload: eventPayload(), allow: IDS, why: 'قمة الفانل بتتكتب من غير تسجيل دخول' },
    { name: 'create:unknown-event', path: eventDocId({ event: 'admin_login' }), payload: eventPayload({ event: 'admin_login' }), allow: NOBODY, why: 'اسم حدث مش في القايمة' },
    { name: 'create:extra-key', path: eventDocId(), payload: eventPayload({ uid: 'free1' }), allow: NOBODY, why: 'مفاتيح زيادة (مفيش استثناء أدمن على شكل الحدث)' },
    { name: 'create:anonId-41', path: eventDocId({ anonId: 'x'.repeat(41) }), payload: eventPayload({ anonId: 'x'.repeat(41) }), allow: NOBODY, why: 'anonId أطول من ٤٠' },
    { name: 'create:day-short', path: eventDocId({ day: '2026-12-2' }), payload: eventPayload({ day: '2026-12-2' }), allow: NOBODY, why: 'day لازم ١٠ حروف' },
    { name: 'create:at-fixed', path: eventDocId(), payload: eventPayload({ at: '2026-12-20T00:00:00.000Z' }), allow: NOBODY, why: 'at لازم request.time' },
    { name: 'create:no-params', path: eventDocId({ event: 'signup_step' }), payload: { event: 'signup_step', anonId: 'anon-1', day: '2026-12-20', at: 'SERVER' }, allow: NOBODY, why: 'params لازم خريطة (حتى لو فاضية)' },
    { name: 'create:anonId-number', path: eventDocId(), payload: eventPayload({ anonId: 123 }), allow: NOBODY, why: 'anonId لازم string' },
    { name: 'create:id-mismatch', path: eventDocId(), payload: eventPayload({ event: 'signup_start' }), allow: NOBODY, why: 'مفتاح المستند لازم يطابق (المعرّف + الحدث + اليوم)' }
  ] },
  { id: 'events/new2', path: eventDocId({ event: 'plans_opened' }), group: 'events', owners: [], get: NOBODY, creates: [
    { name: 'create:valid-admin', path: eventDocId({ event: 'plans_opened' }), payload: eventPayload({ event: 'plans_opened' }), allow: IDS, why: 'أدمن بيكتب حدث' },
    { name: 'create:empty', path: eventDocId(), payload: {}, allow: NOBODY, why: 'حدث فاضي' }
  ] }
];

// ------------------------------------------------------------------
// سجل التدقيق
// ------------------------------------------------------------------
const auditStudent = (extra = {}) => ({
  id: 'l-new', adminId: 'SYSTEM-AUTH', adminName: 'Registration', targetStudentId: 'free1', studentName: 'S',
  actionSource: 'STUDENT', changedField: 'fullName', oldValue: 'a', newValue: 'b', reason: 'r', timestamp: '2026-12-20', ...extra
});
export const AUDIT_TARGETS = [
  { id: 'auditLogs/l1', path: 'auditLogs/l1', group: 'auditLogs', owners: [], get: ADMINS, delete: SUPER,
    updates: [{ name: 'update:entry', payload: { reason: 'x' }, allow: NOBODY, why: 'allow update: if false' }] },
  { id: 'auditLogs/new1', path: 'auditLogs/l-new-1', group: 'auditLogs', owners: [], get: NOBODY, creates: [
    { name: 'create:student-shape', payload: auditStudent(), allow: [...ADMINS, 'free'], why: 'سجل الطالب مربوط بملفه: targetStudentId = studentId بتاعه' },
    { name: 'create:anon', payload: auditStudent(), allow: [...ADMINS, 'free'], why: 'الزائر مايكتبش سجلات، والأدمن بيكتب أي سجل' },
    { name: 'create:admin-source', payload: auditStudent({ actionSource: 'ADMIN' }), allow: ADMINS, why: 'مصدر ADMIN للطالب مرفوض' },
    { name: 'create:extra-key', payload: auditStudent({ extra: 1 }), allow: ADMINS, why: 'مفاتيح زيادة (الأدمن بيكتب أي سجل)' },
    { name: 'create:reason-long', payload: auditStudent({ reason: 'x'.repeat(500) }), allow: ADMINS, why: 'reason أطول من ٤٠٠ (الأدمن مستثنى)' },
    { name: 'create:newValue-long', payload: auditStudent({ newValue: 'x'.repeat(500) }), allow: ADMINS, why: 'newValue أطول من ٤٠٠ (الأدمن مستثنى)' }
  ] },
  { id: 'auditLogs/new2', path: 'auditLogs/l-new-2', group: 'auditLogs', owners: [], get: NOBODY, creates: [
    { name: 'create:admin-any', payload: { id: 'x', actionSource: 'ADMIN', changedField: 'plan', timestamp: 'now' }, allow: ADMINS, why: 'الأدمن بيكتب أي سجل' },
    { name: 'create:student-impersonate-admin', payload: auditStudent({ adminId: 'root', actionSource: 'STUDENT' }), allow: ADMINS,  why: 'الطالب بيكتب سجل باسم أدمن' }
  ] }
];

// ------------------------------------------------------------------
// أكواد التفعيل
// ------------------------------------------------------------------
const codeUpdates = (allowRedeem, cur = {}) => [
  { name: 'redeem:self', payload: (a) => ({ status: 'Redeemed', redeemedByUid: a.uid }), allow: SUPER, why: 'استخدام الكود لازم يكون في نفس العملية اللي بتكتب ملف الطالب (batch) — التحديث المفرد مرفوض' },
  { name: 'redeem:other-uid', payload: { status: 'Redeemed', redeemedByUid: 'someone-else' }, allow: SUPER, why: 'redeemedByUid لازم يكون نفسك' },
  { name: 'redeem:change-plan', payload: (a) => ({ status: 'Redeemed', redeemedByUid: a.uid, plan: pick(['Free', 'Basic', 'Pro', 'Elite'], cur.plan) }), allow: SUPER, why: 'خطة الكود مقفولة (والأدمن العادي مالوش استثناء هنا)' },
  { name: 'redeem:change-duration', payload: (a) => ({ status: 'Redeemed', redeemedByUid: a.uid, durationMonths: 120 }), allow: SUPER, why: 'مدة الكود مقفولة' },
  { name: 'redeem:change-code', payload: (a) => ({ status: 'Redeemed', redeemedByUid: a.uid, code: 'OTHER' }), allow: SUPER, why: 'نص الكود مقفول' },
  { name: 'redeem:extra-key', payload: (a) => ({ status: 'Redeemed', redeemedByUid: a.uid, note: 'x' }), allow: SUPER,  why: 'مفاتيح زيادة على الكود' },
  { name: 'revoke:admin', payload: { status: 'Revoked' }, allow: ADMINS, why: 'الأدمن بيلغي الكود' },
  { name: 'redeem:already-redeemed', payload: (a) => ({ status: 'Redeemed', redeemedByUid: a.uid }), allow: SUPER, why: cur.status === 'Active' ? 'نفس مسار الاستخدام العادي (الكود لسه Active)' : 'الحالة لازم تكون Active قبل الاستخدام' }
];
export const CODE_TARGETS = [
  { id: 'activationCodes/CODE_PRO_1M', path: 'activationCodes/CODE_PRO_1M', group: 'activationCodes', owners: [], get: IDS, delete: SUPER, updates: codeUpdates(SIGNED, SEED.get('activationCodes/CODE_PRO_1M')) },
  { id: 'activationCodes/CODE_ELITE_12M', path: 'activationCodes/CODE_ELITE_12M', group: 'activationCodes', owners: [], get: IDS, delete: SUPER, updates: codeUpdates(SIGNED, SEED.get('activationCodes/CODE_ELITE_12M')) },
  { id: 'activationCodes/CODE_REDEEMED', path: 'activationCodes/CODE_REDEEMED', group: 'activationCodes', owners: [], get: IDS, delete: SUPER, updates: codeUpdates(NOBODY, SEED.get('activationCodes/CODE_REDEEMED')) },
  { id: 'activationCodes/CODE_REVOKED', path: 'activationCodes/CODE_REVOKED', group: 'activationCodes', owners: [], get: IDS, delete: SUPER, updates: codeUpdates(NOBODY, SEED.get('activationCodes/CODE_REVOKED')) }
];
export const CODE_CREATE_TARGETS = [{
  id: 'activationCodes/NEW#create', path: 'activationCodes/CODE_NEW', group: 'activationCodes', owners: [], get: NOBODY,
  creates: [{ name: 'create:code', payload: codeDocNew(), allow: SUPER, why: 'إنشاء الأكواد للسوبر أدمن' }]
}];
function codeDocNew() { return { code: 'CODE_NEW', status: 'Active', plan: 'Pro', durationMonths: 1, maxDevices: 2 }; }

// ------------------------------------------------------------------
// دعوات أولياء الأمور
// ------------------------------------------------------------------
const parentInviteTarget = (path, extra) => ({
  id: `parentInvites/${path}`, path: `parentInvites/${path}`, group: 'parentInvites', owners: [],
  get: IDS, delete: SUPER,
  updates: [
    { name: 'redeem:parent', payload: (a) => ({ status: 'redeemed', redeemedByUid: a.uid }),
      allow: [...ADMINS, ...(extra.redeemer ? [extra.redeemer] : [])], why: 'إيميل الحساب = إيميل الدعوة + الدعوة سارية' },
    { name: 'revoke:student', payload: { status: 'revoked' }, allow: [...ADMINS, ...(extra.revoker ? [extra.revoker] : [])], why: 'الطالب صاحب الدعوة بيلغيها' },
    { name: 'redeem:change-email', payload: (a) => ({ status: 'redeemed', redeemedByUid: a.uid, email: 'hijack@x.com' }), allow: ADMINS, why: 'إيميل الدعوة مقفول' },
    // فرع ولي الأمر مسموحله التفعيل بس بالحقول التلاتة بس (الحالة ومَن استخدمها
    // ووقتها) — أي حقل زيادة (زي studentIds أو plan) مرفوض.
    { name: 'redeem:add-student', payload: (a) => ({ status: 'redeemed', redeemedByUid: a.uid, studentIds: ['elite2'] }), allow: ADMINS, why: 'فرع ولي الأمر مقفول على حقول التفعيل بس — الإضافة مرفوضة' },
    { name: 'redeem:extra-key', payload: (a) => ({ status: 'redeemed', redeemedByUid: a.uid, plan: 'Elite' }), allow: ADMINS, why: 'مفاتيح زيادة في الدعوة — مرفوضة لغير الأدمن' }
  ]
});
export const PARENT_INVITE_TARGETS = [
  parentInviteTarget('PAR-AAAA-BBBB-CCCC-DDDD', { redeemer: 'parentOK', revoker: 'elite' }),
  parentInviteTarget('PAR-WRONG-EMAIL-XXXX', { revoker: 'elite' }),
  parentInviteTarget('PAR-EXPIRED-YYYY-0000', { revoker: 'elite' }),
  parentInviteTarget('PAR-REDEEMED-ZZZZ-1111', {})
];
export const PARENT_INVITE_CREATE_TARGETS = [{
  id: 'parentInvites/PAR-NEW-MINE#create', path: 'parentInvites/PAR-NEW-MINE', group: 'parentInvites', owners: [], get: NOBODY,
  creates: [
    { name: 'create:self-invite', payload: (a) => ({ code: 'PAR-NEW-MINE', studentId: a.uid, createdByUid: a.uid, status: 'pending', email: 'p@x.com', expiresAt: iso(NOW + 20 * D) }),
      allow: [...ADMINS, 'elite', 'trial'],
      
      why: 'طالب باقة Elite بيعمل دعوة لنفسه (المفروض المنتهي ميعملهاش)' },
    { name: 'create:code-mismatch', payload: (a) => ({ code: 'OTHER-CODE', studentId: a.uid, createdByUid: a.uid, status: 'pending', email: 'p@x.com', expiresAt: iso(NOW + 20 * D) }),
      allow: ADMINS, why: 'الكود لازم يساوي مفتاح المستند' },
    { name: 'create:student-mismatch', payload: (a) => ({ code: 'PAR-NEW-MINE', studentId: 'elite1', createdByUid: a.uid, status: 'pending', email: 'p@x.com', expiresAt: iso(NOW + 20 * D) }),
      allow: [...ADMINS, 'elite'], why: 'studentId لازم يكون نفسك' },
    { name: 'create:status-redeemed', payload: (a) => ({ code: 'PAR-NEW-MINE', studentId: a.uid, createdByUid: a.uid, status: 'redeemed', email: 'p@x.com', expiresAt: iso(NOW + 20 * D) }),
      allow: ADMINS, why: 'الدعوة لازم تبدأ pending' },
    { name: 'create:extra-key', payload: (a) => ({ code: 'PAR-NEW-MINE', studentId: a.uid, createdByUid: a.uid, status: 'pending', email: 'p@x.com', expiresAt: iso(NOW + 20 * D), admin: true }),
      allow: ADMINS, why: 'مفاتيح زيادة' }
  ]
}];

// ------------------------------------------------------------------
// حسابات أولياء الأمور
// ------------------------------------------------------------------
const parentTarget = (uid, owners, extra = {}) => ({
  id: `parents/${uid}`, path: `parents/${uid}`, group: 'parents', owners,
  get: [...owners, ...ADMINS], delete: SUPER,
  updates: [
    { name: 'revoke:student', payload: () => ({ status: 'revoked', uid, createdByUid: 'elite1', studentIds: SEED_STUDENTS[uid] || [] }),
      allow: [...ADMINS, ...((SEED.get(`parents/${uid}`) || {}).status === 'active' && extra.revoker ? [extra.revoker] : [])], why: 'الطالب صاحب createdByUid بيلغي الوصول (لازم الحساب active)' },
    { name: 'sibling:add-without-invite', payload: { status: 'active', uid, createdByUid: 'elite1', studentIds: [...(SEED_STUDENTS[uid] || []), 'other1'] },
      allow: ADMINS, why: 'إضافة طالب من غير دعوة متستخدمة في نفس العملية' },
    { name: 'email:change', payload: (a) => ({ email: 'attacker@x.com' }), allow: ADMINS, why: 'إيميل ولي الأمر مايتغيّرش من نفسه' },
    { name: 'revoke:claim-createdBy', payload: (a) => ({ status: 'revoked', uid, createdByUid: a.uid, studentIds: SEED_STUDENTS[uid] || [] }),
      allow: [...ADMINS, ...((SEED.get(`parents/${uid}`) || {}).status === 'active' ? [extra.revoker].filter(Boolean) : [])], why: 'ولي الأمر بيكتب createdByUid لنفسه' },
    { name: 'uid:change', payload: { uid: 'other-uid' }, allow: ADMINS, why: 'uid مقفول' }
  ],
  ...extra
});
const SEED_STUDENTS = {
  par1: ['elite1', 'pro1'], par2: ['elite1'], par3: ['elite1'], par4: ['pro1'], par5: ['elite1', 'free1'], par6: [], par7: ['elite1']
};
export const PARENT_TARGETS = [
  parentTarget('par1', ['parentOK'], { revoker: 'elite' }),
  parentTarget('par2', ['parentNoVerify'], { revoker: 'elite' }),
  parentTarget('par3', ['parentRevoked'], { revoker: 'elite' }),
  parentTarget('par4', ['parentProOnly'], { revoker: 'elite' }),
  parentTarget('par5', ['parentTwo'], { revoker: 'elite' }),
  parentTarget('par6', ['parentUnlinked'], { revoker: 'elite' }),
  parentTarget('par7', ['parentPending'], { revoker: 'elite' })
];
export const PARENT_CREATE_TARGETS = [{
  id: 'parents/par8#create', path: 'parents/par8', group: 'parents', owners: ['newParent'], get: NOBODY,
  creates: [{ name: 'create:plain', payload: { uid: 'par8', email: 'par8@x.com', status: 'active', studentIds: ['elite1'], createdByUid: 'elite1', inviteCode: 'PAR-AAAA-BBBB-CCCC-DDDD' },
    allow: ADMINS, why: 'إنشاء حساب ولي الأمر لازم يكون في نفس العملية اللي بتعلّم الدعوة redeemed (والأدمن مسموح)' }]
}];

// ------------------------------------------------------------------
// ملفات الكتب: مقفولة تمامًا على الكل
// ------------------------------------------------------------------
export const BOOK_TARGETS = [
  { id: 'bookFiles/f1', path: 'bookFiles/f1', group: 'bookFiles', owners: [], get: NOBODY, delete: NOBODY,
    updates: [{ name: 'update:file', payload: { name: 'x' }, allow: NOBODY, why: 'allow read, write: if false' }] },
  { id: 'bookFiles/f1/chunks/c1', path: 'bookFiles/f1/chunks/c1', group: 'bookFiles', owners: [], get: NOBODY, delete: NOBODY,
    updates: [{ name: 'update:chunk', payload: { text: 'x' }, allow: NOBODY, why: 'allow read, write: if false' }] }
];

// ------------------------------------------------------------------
// مجموعات مش معرّفة في القواعد: الافتراضي رفض
// ------------------------------------------------------------------
export const UNDECLARED = [
  'answers', 'questions', 'subjects', 'users', 'payments', 'studyPlans', 'tasks', 'uploads',
  'notifications', 'messages', 'classes', 'schools', 'grades', 'exams', 'results',
  'subscriptions', 'invoices', 'receipts', 'referrals', 'coupons', 'sessions', 'tokens',
  'logs', 'analytics', 'feedback', 'reports', 'settings', 'banners', 'media'
];
export const UNDECLARED_TARGETS = UNDECLARED.map((c) => ({
  id: `${c}/doc1`, path: `${c}/doc1`, group: 'undeclared', owners: [],
  creates: [{ name: 'create:doc', payload: { a: 1 }, allow: NOBODY, why: 'مجموعة مش معرّفة ⇒ رفض افتراضي' }]
}));



// ------------------------------------------------------------------
// المدرسين (دور ٢٠/١٢): ملف المدرس، الدعوة، مراجعة الأسئلة، سجل التعديلات
// ------------------------------------------------------------------
const teacherTarget = (uid, owners, subjects, status = 'active') => ({
  id: `teachers/${uid}`, path: `teachers/${uid}`, group: 'teachers', owners,
  get: [...owners, ...ADMINS], delete: SUPER,
  updates: [
    { name: 'update:name', payload: { name: 'New Name', updatedAt: iso(NOW) }, allow: [...owners, ...SUPER], why: 'affectedKeys = name/updatedAt بس' },
    { name: 'update:subjects', payload: { subjects: [...subjects, 'chemistry'], updatedAt: iso(NOW) }, allow: SUPER, why: 'المواد للإدارة' },
    { name: 'update:status', payload: { status: status === 'suspended' ? 'active' : 'suspended' }, allow: SUPER, why: 'الحالة للإدارة' },
    { name: 'update:name+subjects', payload: { name: 'X', subjects: ['math', 'physics', 'chemistry'] }, allow: SUPER, why: 'حقل مسموح مع حقل ممنوع' }
  ]
});
// المدرس بيكتب ملفه بنفسه مرة واحدة بحالة «مستني موافقة»، وفي نفس العملية
// لازم يزيد عدّاد استخدام الدعوة (batch) — فأي كتابة مفردة مرفوضة.
const teacherCreates = () => {
  const base = (a, over = {}) => ({
    uid: a.uid, email: a.email || `${a.uid}@x.com`, name: 'T', subjects: ['math'],
    stages: ['sec-3'], status: 'pending', inviteToken: 'e1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6',
    createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', ...over
  });
  return [
    { name: 'create:self-valid', payload: (a) => base(a),
      allow: NOBODY, why: 'زيادة عدّاد الدعوة لازم تكون في نفس العملية ⇒ كتابة مفردة مرفوضة' },
    { name: 'create:status-active', payload: (a) => base(a, { status: 'active' }),
      allow: NOBODY, why: 'الحالة لازم pending — التفعيل قرار الإدارة' },
    { name: 'create:no-subjects', payload: (a) => base(a, { subjects: [] }),
      allow: NOBODY, why: 'مادة واحدة على الأقل' },
    { name: 'create:seven-subjects', payload: (a) => base(a, { subjects: ['a','b','c','d','e','f','g'] }),
      allow: NOBODY, why: 'أقصى ٦ مواد' },
    { name: 'create:no-stages', payload: (a) => { const d = base(a); delete d.stages; return d; },
      allow: NOBODY, why: 'مرحلة واحدة على الأقل' },
    { name: 'create:no-invite', payload: (a) => { const d = base(a); delete d.inviteToken; return d; },
      allow: NOBODY, why: 'ملف مدرس من غير دعوة' },
    { name: 'create:extra-key', payload: (a) => base(a, { isAdmin: true }),
      allow: NOBODY, why: 'مفاتيح زيادة' }
  ];
};
export const TEACHER_TARGETS = [
  teacherTarget('t1', ['teacherMath'], ['math']),
  teacherTarget('t2', ['teacherPhysics'], ['physics']),
  teacherTarget('t3', ['teacherTwo'], ['math', 'physics']),
  teacherTarget('t4', ['teacherSuspended'], ['math'], 'suspended'),
  { id: 'teachers/t5#create', path: 'teachers/t5', group: 'teachers', owners: ['teacherInvited'], creates: teacherCreates() },
  { id: 'teachers/t9#create', path: 'teachers/t9', group: 'teachers', owners: ['teacherInviteeOther'], creates: teacherCreates() }
];

export const TEACHER_INVITE_TARGETS = [
  { id: 'teacherInvites/VALID', path: 'teacherInvites/e1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', group: 'teacherInvites', owners: [],
    // اللينك مفتوح: أي حساب مسجّل يقدر يقرا الدعوة السارية (اللي شايفها هو اللي
    // معاه التوكن، والتوكن هو سر الدعوة).
    get: SIGNED, delete: SUPER,
    updates: [
      // زيادة عدّاد الاستخدام لازم تكون في نفس عملية كتابة ملف المدرس — فأي
      // تحديث مفرد مرفوض (وإلا حد يحرق عدّاد لينك مفتوح من غير ما يسجّل).
      { name: 'use:alone', payload: () => ({ uses: 1, lastRedeemedAt: iso(NOW) }), allow: SUPER, why: 'زيادة العدّاد لازم تكون مع ملف المدرس في نفس العملية' },
      { name: 'use:extra-key', payload: () => ({ uses: 1, lastRedeemedAt: iso(NOW), subjects: ['math'] }), allow: SUPER, why: 'مفاتيح زيادة (السوبر أدمن بيكتب أي حاجة)' },
      { name: 'revoke', payload: { status: 'revoked' }, allow: SUPER, why: 'المدعو مايلغيش الدعوة' }
    ] },
  { id: 'teacherInvites/EXPIRED', path: 'teacherInvites/f1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', group: 'teacherInvites', owners: [],
    get: SIGNED, delete: SUPER,
    updates: [
      { name: 'use:expired', payload: () => ({ uses: 1, lastRedeemedAt: iso(NOW) }), allow: SUPER, why: 'دعوة منتهية — مفيش تسجيل بيقفل العدّاد' }
    ] },
  { id: 'teacherInvites/NEW#create', path: 'teacherInvites/a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', group: 'teacherInvites', owners: [],
    creates: [{ name: 'create:invite', payload: { email: 'new@x.com', status: 'pending', createdAt: iso(NOW), expiresAt: iso(NOW + 5 * D) }, allow: SUPER, why: 'الدعوات للسوبر أدمن' }] }
];

const reviewDoc = (qid, subject, extra = {}) => ({
  questionId: qid, bookKey: 'b1', subject, lessonId: 'l1', status: 'approved', version: 1,
  teacherUid: 't1', teacherName: 'Math', reviewedAt: iso(NOW), updatedAt: iso(NOW), ...extra
});
export const REVIEW_TARGETS = [
  { id: 'questionReviews/math/q1', path: 'questionReviews/math/books/b1/items/q1', group: 'questionReviews', owners: [],
    get: SIGNED, delete: SUPER,
    updates: [
      { name: 'update:version+1', payload: (a) => reviewDoc('q1', 'math', { version: 2, teacherUid: a.uid, status: 'edited' }), allow: [...SUPER, 'teacherMath', 'teacherTwo'], why: 'مدرس المادة + نسخة جديدة' },
      { name: 'update:version+2', payload: (a) => reviewDoc('q1', 'math', { version: 3, teacherUid: a.uid }), allow: NOBODY, why: 'نسخة جديدة بخطوة واحدة بس' },
      { name: 'update:teacherUid-other', payload: (a) => reviewDoc('q1', 'math', { version: 2, teacherUid: 't2' }), allow: NOBODY, why: 'المراجعة باسم مدرس تاني' },
      { name: 'update:subject-changed', payload: (a) => reviewDoc('q1', 'physics', { version: 2, teacherUid: a.uid }), allow: NOBODY, why: 'المادة جزء من المسار' },
      { name: 'update:bad-status', payload: (a) => reviewDoc('q1', 'math', { version: 2, teacherUid: a.uid, status: 'pending' }), allow: NOBODY, why: 'حالة مش في القايمة' },
      { name: 'update:extra-key', payload: (a) => reviewDoc('q1', 'math', { version: 2, teacherUid: a.uid, extra: 1 }), allow: NOBODY, why: 'مفاتيح زيادة (السوبر أدمن بيكتب أي حاجة)' }
    ] },
  { id: 'questionReviews/math/q2#create', path: 'questionReviews/math/books/b1/items/q2', group: 'questionReviews', owners: [],
    creates: [
      { name: 'create:valid', payload: (a) => reviewDoc('q2', 'math', { teacherUid: a.uid }), allow: [...SUPER, 'teacherMath', 'teacherTwo'], why: 'مدرس المادة، نسخة ١' },
      { name: 'create:teacherUid-other', payload: () => reviewDoc('q2', 'math', { teacherUid: 't2' }), allow: NOBODY, why: 'مراجعة باسم حد تاني' },
      { name: 'create:version-2', payload: (a) => reviewDoc('q2', 'math', { teacherUid: a.uid, version: 2 }), allow: NOBODY, why: 'النسخة الأولى لازم تكون ١' },
      { name: 'create:subject-mismatch', payload: (a) => reviewDoc('q2', 'physics', { teacherUid: a.uid }), allow: NOBODY, why: 'المادة في الحقل لازم تساوي المسار' },
      { name: 'create:bad-status', payload: (a) => reviewDoc('q2', 'math', { teacherUid: a.uid, status: 'draft' }), allow: NOBODY, why: 'حالة مش في القايمة' }
    ] },
  { id: 'questionReviews/physics/q3#create', path: 'questionReviews/physics/books/b2/items/q3', group: 'questionReviews', owners: [],
    creates: [
      { name: 'create:valid', payload: (a) => ({ ...reviewDoc('q3', 'physics', { teacherUid: a.uid }), bookKey: 'b2' }), allow: [...SUPER, 'teacherPhysics', 'teacherTwo'], why: 'مدرس الفيزياء بيكتب في مادته' },
      { name: 'create:math-teacher', payload: () => ({ ...reviewDoc('q3', 'physics', { teacherUid: 't1' }), bookKey: 'b2' }), allow: NOBODY, why: 'مدرس رياضة مايكتبش فيزياء' }
    ] }
];

export const CHANGE_TARGETS = [
  { id: 'questionChanges/c1', path: 'questionChanges/c1', group: 'questionChanges', owners: [], get: ADMINS, delete: SUPER,
    updates: [{ name: 'update:entry', payload: { action: 'deleted' }, allow: SUPER, why: 'السجل إضافة بس' }] },
  { id: 'questionChanges/new#create', path: 'questionChanges/c-new', group: 'questionChanges', owners: [],
    creates: [
      { name: 'create:math', payload: (a) => ({ questionId: 'q1', bookKey: 'b1', subject: 'math', action: 'edited', before: {}, after: {}, teacherUid: a.uid, teacherName: 'T', actorRole: a.id === 'superAdmin' ? 'SUPER_ADMIN' : 'TEACHER', at: iso(NOW) }), allow: [...SUPER, 'teacherMath', 'teacherTwo'], why: 'مدرس المادة بيسجّل تعديله' },
      { name: 'create:physics', payload: (a) => ({ questionId: 'q3', bookKey: 'b2', subject: 'physics', action: 'edited', before: {}, after: {}, teacherUid: a.uid, teacherName: 'T', actorRole: a.id === 'superAdmin' ? 'SUPER_ADMIN' : 'TEACHER', at: iso(NOW) }), allow: [...SUPER, 'teacherPhysics', 'teacherTwo'], why: 'مدرس الفيزياء' },
      { name: 'create:teacherUid-other', payload: () => ({ questionId: 'q1', bookKey: 'b1', subject: 'math', action: 'edited', before: {}, after: {}, teacherUid: 't2', teacherName: 'X', actorRole: 'TEACHER', at: iso(NOW) }), allow: NOBODY, why: 'تسجيل باسم مدرس تاني' },
      { name: 'create:extra-key', payload: (a) => ({ questionId: 'q1', bookKey: 'b1', subject: 'math', action: 'edited', before: {}, after: {}, teacherUid: a.uid, teacherName: 'T', actorRole: 'TEACHER', at: iso(NOW), admin: true }), allow: NOBODY, why: 'مفاتيح زيادة (السوبر أدمن بيكتب أي حاجة)' }
    ] }
];

export const ALL_TARGETS = [
  ...STUDENT_TARGETS, ...STUDENT_CREATE_TARGETS, ...DEVICE_TARGETS, ...STAFF_TARGETS, ...STAFF_CREATE_TARGETS,
  ...ADMIN_INVITE_TARGETS, ...ADMIN_INVITE_CREATE_TARGETS, ...APP_META_TARGETS, ...QUESTION_TARGETS,
  ...EVENT_TARGETS, ...AUDIT_TARGETS, ...CODE_TARGETS, ...CODE_CREATE_TARGETS,
  ...PARENT_INVITE_TARGETS, ...PARENT_INVITE_CREATE_TARGETS, ...PARENT_TARGETS, ...PARENT_CREATE_TARGETS,
  ...BOOK_TARGETS, ...UNDECLARED_TARGETS,
  ...TEACHER_TARGETS, ...TEACHER_INVITE_TARGETS, ...REVIEW_TARGETS, ...CHANGE_TARGETS
];

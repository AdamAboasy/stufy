import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TEACHER_INVITE_MAX_USES,
  inviteEmailIssue,
  teacherInviteAccepts,
  teacherInviteIsOpen,
  teacherInviteUsable
} from '../src/lib/teacherInviteRules.ts';
import { inviteMessage, parentInviteLink, PARENT_INVITE_PARAM } from '../src/lib/parentAccount.ts';

/**
 * لينك دعوة المدرس بقى مفتوح: آدم بيعمله من غير إيميل، وأكتر من مدرس يستخدمه،
 * والبوابة هي موافقة الإدارة. وكمان لينك ولي الأمر بيوصل لصفحة المتابعة.
 */

const NOW = new Date('2026-12-26T12:00:00Z').getTime();
const FUTURE = new Date(NOW + 24 * 60 * 60 * 1000).toISOString();
const PAST = new Date(NOW - 1000).toISOString();

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('اللينك المفتوح مش مربوط بإيميل، والمقفول بيقبل إيميله بس', () => {
  assert.equal(teacherInviteIsOpen({}), true);
  assert.equal(teacherInviteIsOpen({ email: '   ' }), true);
  assert.equal(teacherInviteIsOpen({ email: 'a@b.com' }), false);

  assert.equal(teacherInviteAccepts({}, 'anyone@x.com'), true);
  assert.equal(teacherInviteAccepts({ email: 'Teacher@School.com' }, 'teacher@school.com'), true);
  assert.equal(teacherInviteAccepts({ email: 'teacher@school.com' }, 'other@school.com'), false);
});

test('اللينك صالح لحد ما يتلغى أو ينتهي أو يوصل سقفه', () => {
  assert.equal(teacherInviteUsable({ status: 'pending', expiresAt: FUTURE, uses: 0 }, NOW), true);
  assert.equal(teacherInviteUsable({ status: 'pending', expiresAt: FUTURE, uses: 7 }, NOW), true);
  assert.equal(teacherInviteUsable({ status: 'revoked', expiresAt: FUTURE, uses: 0 }, NOW), false);
  assert.equal(teacherInviteUsable({ status: 'pending', expiresAt: PAST, uses: 0 }, NOW), false);
  assert.equal(
    teacherInviteUsable({ status: 'pending', expiresAt: FUTURE, uses: TEACHER_INVITE_MAX_USES }, NOW),
    false,
    'سقف الاستخدام بيقفل اللينك'
  );
});

test('التسجيل بيكتب ملف المدرس pending وبيزوّد عدّاد اللينك، مش بيحرقه', () => {
  const lib = read('src/lib/teacherInvites.ts');
  assert.match(lib, /status: 'pending',\s*\n\s*inviteToken: token/, 'المدرس بيتسجل مستني موافقة');
  assert.match(lib, /uses: increment\(1\)/, 'عدّاد استخدام اللينك بيزيد');
  assert.doesNotMatch(lib, /status: 'redeemed',\s*\n\s*redeemedBy/, 'اللينك ما بيتحرقش بعد أول مدرس');
});

test('صفحة الدعوة بتخلي المدرس يختار أكتر من مادة', () => {
  const page = read('src/components/teacher/TeacherInviteAccept.tsx');
  assert.match(page, /const \[subjects, setSubjects\] = useState<string\[\]>\(\[\]\)/);
  assert.match(page, /aria-pressed=\{subjects\.includes\(option\)\}/, 'المواد شيبس متعددة');
  assert.match(page, /subjects\.length === 0/, 'مادة واحدة على الأقل');
  assert.match(page, /phase === 'sent' \|\| phase === 'pending'/, 'المدرس بيقف مستني الموافقة');
  assert.match(page, /phase === 'rejected'/, 'المرفوض بيشوف رفضه');
});

test('الإدارة بتعمل لينك من غير إيميل وبتقبل أو ترفض', () => {
  const admin = read('src/components/admin/TeacherInvites.tsx');
  assert.match(admin, /createTeacherInvite\(email\.trim\(\) \|\| null/, 'الإيميل اختياري');
  assert.match(admin, /setTeacherStatus\(teacher\.uid, 'active'\)/, 'قبول');
  assert.match(admin, /setTeacherStatus\(teacher\.uid, 'rejected'\)/, 'رفض');
  assert.match(admin, /teacherInviteIsOpen\(invite\)/, 'الدعوات المفتوحة بتتعرض باسمها');
});

test('شاشة الأدمن ما بتطلبش إيميل: الفاضي بيعمل لينك مفتوح', () => {
  // الخانة مش `required` في الـHTML، بس الـsubmit كان بيرفض الفاضي برسالة
  // «اكتب البريد الإلكتروني» فمفيش لينك مفتوح بيتعمل من الشاشة.
  assert.equal(inviteEmailIssue(''), null);
  assert.equal(inviteEmailIssue('   '), null);
  assert.equal(inviteEmailIssue(null), null);
  assert.equal(inviteEmailIssue('teacher@example.com'), null);
  assert.equal(inviteEmailIssue('not-an-email'), 'format');
  assert.equal(inviteEmailIssue('a b@example.com'), 'format');

  const admin = read('src/components/admin/TeacherInvites.tsx');
  assert.match(admin, /inviteEmailIssue\(email\)/, 'الشاشة بتستخدم فحص الدعوة');
  assert.doesNotMatch(admin, /if \(emailIssue\(email\)\)/, 'مفيش فحص بيرفض الفاضي');
});

test('لينك ولي الأمر جواه الكود وبيوصل لصفحة المتابعة', () => {
  const link = parentInviteLink('PAR-AAAA-BBBB-CCCC-DDDD', 'https://study.example');
  assert.equal(link, `https://study.example/?${PARENT_INVITE_PARAM}=PAR-AAAA-BBBB-CCCC-DDDD`);
  const ar = inviteMessage('PAR-AAAA-BBBB-CCCC-DDDD', 'أحمد', 'محمد', true, link);
  assert.ok(ar.includes(link), 'الرسالة فيها اللينك');
  assert.ok(ar.includes('PAR-AAAA-BBBB-CCCC-DDDD'), 'والكود كاحتياط لو اللينك ما فتحش');
  assert.ok(ar.includes('صفحة المتابعة'), 'الرسالة بتقول إنه بيدخل المتابعة');

  const redeem = read('src/components/parent/ParentInviteRedeemPage.tsx');
  assert.match(redeem, /initialCode/, 'الصفحة بتقرا الكود من اللينك');
  const nextPage = read('next-app/app/parent_invite/page.tsx');
  assert.match(nextPage, /router\.push\('\/parent_dashboard'\)/, 'النيكست بيدخل المتابعة بعد كلمة المرور');
  const app = read('src/App.tsx');
  assert.match(app, /setActiveTab\(session\?\.role === 'PARENT' \? 'parent_dashboard' : 'login'\)/);
});

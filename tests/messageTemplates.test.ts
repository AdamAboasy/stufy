import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MESSAGE_TEMPLATES,
  templateFor,
  suggestMessageType,
  type StudentMessageSnapshot
} from '../src/lib/messageTemplates';
import {
  isMessageKind,
  messageSubject,
  buildStudentMessage,
  buildParentMessage
} from '../api/_lib/message';

const DAY = 86_400_000;
const NOW = new Date('2026-12-22T12:00:00.000Z');
const daysAgo = (n: number): string => new Date(NOW.getTime() - n * DAY).toISOString();
const daysAhead = (n: number): string => new Date(NOW.getTime() + n * DAY).toISOString();

const base: StudentMessageSnapshot = {
  registrationDate: daysAgo(10),
  subscriptionExpiryDate: daysAhead(30),
  lastActivity: daysAgo(1),
  status: 'Active',
  generatedPlan: { some: 'plan' },
  studyPlans: [{ id: 'p1' }],
  subjects: [{ id: 'math' }]
};

test('القوالب التلاتة موجودة وكل واحد بيستبدل {name} بالاسم', () => {
  assert.deepEqual(MESSAGE_TEMPLATES.map(t => t.type), ['welcome', 'follow_up', 'not_started']);
  for (const t of MESSAGE_TEMPLATES) {
    const body = t.build('أحمد');
    assert.ok(body.includes('أحمد'), `${t.type} لازم يذكر الاسم`);
    assert.ok(body.includes('فريق SSP'), `${t.type} لازم يقفل بتوقيع SSP`);
    assert.ok(body.length > 80, `${t.type} القالب قصير أوي`);
  }
  // من غير اسم → تحية عامة بدل «أهلاً ،»
  assert.ok(templateFor('welcome').build('').includes('أهلاً بك'));
  // نوع غلط → أول قالب (مايطيحش)
  assert.equal(templateFor('never' as never).type, 'welcome');
});

test('الاقتراح: مسجل حديثًا → ترحيب', () => {
  const s = suggestMessageType({ ...base, registrationDate: daysAgo(1), lastActivity: undefined, generatedPlan: null }, NOW);
  assert.equal(s.type, 'welcome');
  assert.ok(s.reasonAr.includes('سجل حديثًا'));
});

test('الاقتراح: مسجل وما بدأش خطته → ليه لسه مبدأتش', () => {
  const s = suggestMessageType(
    { registrationDate: daysAgo(6), subscriptionExpiryDate: daysAhead(30), generatedPlan: null, studyPlans: [], subjects: [], lastActivity: undefined },
    NOW
  );
  assert.equal(s.type, 'not_started');
  assert.ok(s.reasonAr.includes('من 6 يوم'));
  assert.ok(s.reasonAr.includes('لم يبدأ'));
});

test('الاقتراح: الاشتراك خلص أو باقي ≤3 أيام → متابعة/تجديد', () => {
  const expired = suggestMessageType({ ...base, subscriptionExpiryDate: daysAgo(2) }, NOW);
  assert.equal(expired.type, 'follow_up');
  assert.ok(expired.reasonAr.includes('خلص من 2 يوم'));

  const soon = suggestMessageType({ ...base, subscriptionExpiryDate: daysAhead(3) }, NOW);
  assert.equal(soon.type, 'follow_up');
  assert.ok(soon.reasonAr.includes('باقي 3 يوم'));

  // الحالة بتقول منتهي حتى لو التاريخ لسه جاي (بيانات متناقضة)
  const byStatus = suggestMessageType({ ...base, status: 'Expired' }, NOW);
  assert.equal(byStatus.type, 'follow_up');
});

test('الاقتراح: نشاطه وقف ≥7 أيام أو مافيش نشاط → متابعة', () => {
  const stale = suggestMessageType({ ...base, lastActivity: daysAgo(9) }, NOW);
  assert.equal(stale.type, 'follow_up');
  assert.ok(stale.reasonAr.includes('من 9 يوم'));

  const none = suggestMessageType({ ...base, lastActivity: undefined }, NOW);
  // subjects موجودة ⇒ «started» بس مافيش lastActivity → مافيش نشاط
  assert.equal(none.type, 'follow_up');
  assert.ok(none.reasonAr.includes('مافيش نشاط'));
});

test('الاقتراح: لاعب نشط → متابعة عامة', () => {
  const s = suggestMessageType(base, NOW);
  assert.equal(s.type, 'follow_up');
  assert.ok(s.reasonAr.includes('نشط آخر مرة'));
});

test('الاقتراح: أولوية الترحيب فوق «لم يبدأ» للتوسجيل śwież', () => {
  const s = suggestMessageType(
    { registrationDate: daysAgo(1), generatedPlan: null, studyPlans: [], subjects: [], lastActivity: undefined },
    NOW
  );
  assert.equal(s.type, 'welcome');
});

test('isMessageKind وmessageSubject: قيم مغلقة وعنوان من النوع', () => {
  assert.equal(isMessageKind('welcome'), true);
  assert.equal(isMessageKind('not_started'), true);
  assert.equal(isMessageKind('spam'), false);
  assert.equal(isMessageKind(undefined), false);
  assert.ok(messageSubject('welcome').includes('ترحيب'));
  assert.ok(messageSubject('follow_up').includes('متابعة'));
  assert.ok(messageSubject('not_started').includes('ابدأ'));
  // نوع غلط → عنوان عام (مايرفضش الإرسال عشان عنوان)
  assert.equal(messageSubject('whatever'), 'رسالة من فريق SSP');
  assert.equal(messageSubject(undefined), 'رسالة من فريق SSP');
});

test('بناء الرسالة: العنوان من النوع والنص زي ما هو', () => {
  const m = buildStudentMessage('أحمد', 'نص المدير', 'welcome');
  assert.ok(m.subject.includes('ترحيب'));
  assert.ok(m.text.includes('نص المدير'));
  const p = buildParentMessage('نص المدير', 'follow_up');
  assert.ok(p.subject.includes('متابعة'));
  assert.ok(p.text.includes('ولي الأمر'));
  // بدون النوع → العنوان العام (سلوك قديم زي ما هو)
  assert.equal(buildStudentMessage('أحمد', 'x').subject, 'رسالة من فريق SSP');
});

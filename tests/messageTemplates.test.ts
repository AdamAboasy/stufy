import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MESSAGE_TYPE_OPTIONS,
  typeLabel,
  suggestMessageType,
  messageContextFrom,
  buildMessage,
  pickVariantId,
  variantCount,
  isGeneratedMessage,
  type MessageGender,
  type MessageContext,
  type MessageTemplateType
} from '../src/lib/messageTemplates';
import {
  isMessageKind,
  messageSubject,
  buildStudentMessage,
  buildParentMessage
} from '../api/_lib/message';
// اختبارات WhatsApp نفسها في tests/sendMessage.test.ts (node:test)

const DAY = 86_400_000;
const NOW = new Date('2026-12-22T12:00:00.000Z');
const daysAgo = (n: number): string => new Date(NOW.getTime() - n * DAY).toISOString();
const daysAhead = (n: number): string => new Date(NOW.getTime() + n * DAY).toISOString();

const richCtx = (gender: MessageGender = 'male'): MessageContext => ({
  name: 'أحمد',
  gender,
  stageAr: 'الصف الأول الثانوي',
  subjectsCount: 6,
  planProgressPercent: 40,
  strongSubject: 'الفيزياء',
  streakDays: 5,
  lastActivityDays: 3
});

const bareCtx = (gender: MessageGender = 'male'): MessageContext => ({ name: '', gender });

const ALL_TYPES: MessageTemplateType[] = ['welcome', 'follow_up', 'not_started'];

/* -------------------------------------------------------------- */
/*  اقتراح نوع الرسالة (من حالة الطالب)                            */
/* -------------------------------------------------------------- */

test('اقتراح: التسجيل ≤ يومين → ترحيب', () => {
  const s = suggestMessageType(
    { registrationDate: daysAgo(1), subscriptionExpiryDate: daysAhead(30) },
    NOW
  );
  assert.equal(s.type, 'welcome');
  assert.ok(s.reasonAr.includes('سجل حديثًا'));
});

test('اقتراح: سجّل وما بدأش خطته → «ليه لسه مبدأتش؟»', () => {
  const s = suggestMessageType(
    {
      registrationDate: daysAgo(14),
      subscriptionExpiryDate: daysAhead(30),
      generatedPlan: null,
      studyPlans: [],
      subjects: []
    },
    NOW
  );
  assert.equal(s.type, 'not_started');
  assert.ok(s.reasonAr.includes('لم يبدأ خطته'));
  assert.ok(s.reasonAr.includes('من 14 يوم'));
});

test('اقتراح: اشتراك خلص → متابعة (تجديد)', () => {
  const s = suggestMessageType(
    {
      registrationDate: daysAgo(100),
      subscriptionExpiryDate: daysAgo(4),
      lastActivity: daysAgo(6),
      subjects: [{ nameAr: 'x' }]
    },
    NOW
  );
  assert.equal(s.type, 'follow_up');
  assert.ok(s.reasonAr.includes('تجديد'));
});

test('اقتراح: اشتراك باقي عليه يومين → متابعة (تجديد)', () => {
  const s = suggestMessageType(
    {
      registrationDate: daysAgo(100),
      subscriptionExpiryDate: daysAhead(2),
      lastActivity: daysAgo(2),
      subjects: [{ nameAr: 'x' }]
    },
    NOW
  );
  assert.equal(s.type, 'follow_up');
  assert.ok(s.reasonAr.includes('باقي 2 يوم'));
});

test('اقتراح: آخر نشاط من 7 أيام أو أكتر → متابعة', () => {
  const s = suggestMessageType(
    {
      registrationDate: daysAgo(100),
      subscriptionExpiryDate: daysAhead(30),
      lastActivity: daysAgo(9),
      subjects: [{ nameAr: 'x' }]
    },
    NOW
  );
  assert.equal(s.type, 'follow_up');
  assert.ok(s.reasonAr.includes('مافيش نشاط من 9 يوم'));
});

test('اقتراح: الحالات المتبقية كلها follow_up (الافتراضي)', () => {
  const s = suggestMessageType(
    {
      registrationDate: daysAgo(100),
      subscriptionExpiryDate: daysAhead(30),
      lastActivity: daysAgo(2),
      subjects: [{ nameAr: 'x' }]
    },
    NOW
  );
  assert.equal(s.type, 'follow_up');
  assert.ok(s.reasonAr.includes('متابعة عامة'));
});

/* -------------------------------------------------------------- */
/*  القوالب: تنوع + عامية مصرية + مذكر/مؤنث + مستوى الطالب        */
/* -------------------------------------------------------------- */

test('كل نوع ليه 4 نصوص مختلفة + تسمية عربية وإنجليزية', () => {
  assert.equal(MESSAGE_TYPE_OPTIONS.length, 3);
  for (const t of MESSAGE_TYPE_OPTIONS) {
    assert.ok(t.labelAr.length > 0);
    assert.ok(t.labelEn.length > 0);
    assert.equal(variantCount(t.type), 4);
    const texts = new Set(
      Array.from({ length: variantCount(t.type) }, (_, id) => buildMessage(t.type, id, richCtx()))
    );
    assert.equal(texts.size, 4);
  }
  assert.equal(typeLabel('follow_up', true), 'متابعة');
  assert.equal(typeLabel('not_started', false), 'Not started yet');
});

test('النصوص عامية مصرية وبتشاور على مستوى الطالب (مرحلة + نسبة + أقوى مادة)', () => {
  const ctx = richCtx();
  for (const type of ALL_TYPES) {
    for (let id = 0; id < variantCount(type); id++) {
      const text = buildMessage(type, id, ctx);
      assert.ok(text.length > 100, `${type}#${id} قصير`);
      assert.ok(text.includes('الصف الأول الثانوي'), `${type}#${id} بلا مرحلة`);
      assert.ok(text.includes('40%'), `${type}#${id} بلا نسبة`);
      assert.ok(text.includes('الفيزياء'), `${type}#${id} بلا أقوى مادة`);
      assert.ok(text.includes('أحمد'), `${type}#${id} بلا اسم`);
      assert.equal(text.includes('undefined'), false, `${type}#${id} فيه undefined`);
      assert.equal(text.includes('NaN'), false, `${type}#${id} فيه NaN`);
    }
  }
});

test('لما مافيش بيانات مستوى — النصوص بتفضل سليمة (بديل بدل undefined)', () => {
  for (const type of ALL_TYPES) {
    for (let id = 0; id < variantCount(type); id++) {
      const text = buildMessage(type, id, bareCtx());
      assert.equal(text.includes('undefined'), false);
      assert.equal(text.includes('NaN'), false);
      assert.ok(text.length > 60);
    }
  }
});

test('كل نص بيغيّر كلامه بين المذكر والمؤنث', () => {
  for (const type of ALL_TYPES) {
    for (let id = 0; id < variantCount(type); id++) {
      const male = buildMessage(type, id, richCtx('male'));
      const female = buildMessage(type, id, richCtx('female'));
      assert.notEqual(male, female, `${type}#${id} مذكر=مؤنث`);
    }
  }
  // مثال ملموس على صياغة المخاطَب
  assert.ok(buildMessage('follow_up', 0, richCtx('female')).includes('عاملة إيه'));
  assert.ok(buildMessage('follow_up', 0, richCtx('male')).includes('عامل إيه'));
  assert.ok(buildMessage('not_started', 2, richCtx('female')).includes('ما بدأتِش'));
  assert.ok(buildMessage('not_started', 2, richCtx('male')).includes('ما بدأتتش'));
});

test('pickVariantId بيجنّب النص الحالي (لزرار «رسالة تانية»)', () => {
  const excluded = 2;
  for (let i = 0; i < 100; i++) {
    assert.notEqual(pickVariantId('welcome', excluded), excluded);
  }
  const id = pickVariantId('welcome');
  assert.ok(id >= 0 && id < variantCount('welcome'));
});

test('isGeneratedMessage: بتعرف النص المولّد والفاضي والنص المعدّل بإيد الأدمن', () => {
  const ctx = richCtx();
  assert.equal(isGeneratedMessage(buildMessage('welcome', 0, ctx), ctx), true);
  assert.equal(isGeneratedMessage('', ctx), true);
  assert.equal(isGeneratedMessage('كلام الأدمن الخاص بيه', ctx), false);
  // نفس النص لكن من نوع/نص تاني في القوالب → برضو مولّد
  assert.equal(isGeneratedMessage(buildMessage('not_started', 1, ctx), ctx), true);
});

test('messageContextFrom بتبني السياق من ملف الطالب (اسم/جنس/مرحلة/نسبة/أقوى مادة)', () => {
  const ctx = messageContextFrom(
    {
      fullNameAr: 'سارة',
      gender: 'female',
      academicYearAr: 'الصف الثالث الثانوي',
      overallProgress: 61.4,
      subjects: [{ nameAr: 'a' }, { nameAr: 'b' }],
      performanceReport: {
        studyStreakDays: 9,
        subjectMastery: [
          { subject: 'أحياء', score: 88 },
          { subject: 'كيمياء', score: 55 }
        ]
      }
    },
    'female'
  );
  assert.equal(ctx.name, 'سارة');
  assert.equal(ctx.gender, 'female');
  assert.equal(ctx.stageAr, 'الصف الثالث الثانوي');
  assert.equal(ctx.planProgressPercent, 61.4);
  assert.equal(ctx.subjectsCount, 2);
  assert.equal(ctx.strongSubject, 'أحياء');
  assert.equal(ctx.streakDays, 9);
});

/* -------------------------------------------------------------- */
/*  API مسح المدخلات + أسماء الموضوع + WhatsApp (من PRs #129–#134) */
/* -------------------------------------------------------------- */

test('isMessageKind بيقبل المعرفات الثلاثة ويرفض أي كلام تاني', () => {
  assert.equal(isMessageKind('welcome'), true);
  assert.equal(isMessageKind('follow_up'), true);
  assert.equal(isMessageKind('not_started'), true);
  assert.equal(isMessageKind('hello'), false);
  assert.equal(isMessageKind('__proto__'), false);
  assert.equal(isMessageKind('constructor'), false);
  assert.equal(isMessageKind('toString'), false);
  assert.equal(isMessageKind(123), false);
});

test('messageSubject بيدي اسم الموضوع العربي لكل kind', () => {
  assert.equal(messageSubject('welcome'), 'رسالة ترحيب من SSP');
  assert.equal(messageSubject('follow_up'), 'متابعة من SSP');
  assert.equal(messageSubject('not_started'), 'ابدأ خطتك في SSP');
  assert.equal(messageSubject('anything-else'), 'رسالة من فريق SSP');
});

test('buildStudentMessage: الموضوع العربي، وممنوع تمرير kind من اليوزر', () => {
  assert.equal(buildStudentMessage('مرحباً', 'أهلاً بك', 'welcome').subject, 'رسالة ترحيب من SSP');
  assert.equal(buildStudentMessage('أحمد', 'كلام', 'anything-else').subject, 'رسالة من فريق SSP');
  assert.equal(
    buildStudentMessage('أحمد', 'كلام<script>alert(1)</script>', 'follow_up').subject,
    'متابعة من SSP'
  );
});

test('buildParentMessage: نفس عقد الموضوع العربي (نص ولي الأمر)', () => {
  const msg = buildParentMessage('نص الرسالة لولي الأمر', 'follow_up');
  assert.equal(msg.subject, 'متابعة من SSP');
  assert.ok(msg.text.includes('عزيزي ولي الأمر'));
  assert.ok(msg.text.includes('— فريق SSP'));
});

test('sanitizeMessage (سلوك متوقع — القياس الكامل في tests/api.test.ts)', () => {
  // String.fromCharCode لتفادي أي مشكلة في ملف الاختبار نفسه (نفس أسلوب PR #129)
  const invisible = String.fromCharCode(0x202e) + 'text' + String.fromCharCode(0x2066);
  assert.equal(
    invisible.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u2028\u2029]/gu, ''),
    'text'
  );
  assert.equal('hello\n\n\n\n\nworld'.replace(/[ \t]*\n{3,}/g, '\n\n').trim(), 'hello\n\nworld');
});


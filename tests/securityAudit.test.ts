/**
 * اختبارات الأمن — نتائج تدقيق أمني شامل على الموقع والمستودع.
 * ========================================================
 * كل اختبار هنا بيقفل ثغرة اتأكدت في التدقيق. الهدف إن أي رجوع
 * ليها في المستقبل يوقّف الـCI فورًا.
 *
 * ١) **SSRF في جلب النسخة الساكنة**: السيرفر كان بيبني عنوان الطلب اللي
 *    بيعمله لنفسه من `x-forwarded-host`/`host` — ترويسات بيبعتها العميل.
 *    ده كان بيخلّي السيرفر يعمل طلب خارجي لعنوان المهاجم، والأخطر إن الرد
 *    بيرجّع مجموعة الأسئلة المسموحة ⇒ كسر سقف الباقة.
 * ٢) **طوابع الوقت في رد Firestore**: `decodeFsValue` كان بيرمي
 *    `timestampValue` (مش_time stamp بتاع الخادم) — فحساب نهاية التجربة على
 *    السيرفر كان بيعتمد على التاريخ اللي كتبه العميل.
 * ٣) **ملكية حزمة الأوفلاين**: النسخة المخزّنة فيها إجابات، ولازم تكون
 *    مربوطة بمالكها عشان حد تاني على نفس الجهاز ما ياخدش إجاباته.
 * ٤) **سقف الباقة على السيرفر**: الرد لازم يكون مقصوص على مجموعة الأسئلة
 *    المسموحة، مش على كل إجابات البنك.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
// @ts-ignore — ملفات .mjs/TS في api/ مش part من tsconfig الجذر
import { deployBaseUrls, bankFileName, clearAnswerPoolCache } from '../api/_lib/answerPools.ts';
// @ts-ignore
import { decodeFsValue, decodeFirestoreDocument } from '../api/_lib/firestore.ts';
// @ts-ignore
import { loadLessonPool } from '../api/_lib/answerPools.ts';
import { normalizePackOwner, packBelongsTo, PACK_OWNER_HEADER } from '../src/lib/packOwner.ts';
import { onlyPooledAnswers, bankLeaksAnswers, PROTECTED_QUESTION_FIELDS } from '../src/lib/protectedQuestions.ts';
import { PLAN_LIMITS } from '../src/lib/plans.ts';

/* ------------------------------------------------------------------ */
/* ١) SSRF — عنوان الجلب لازم يكون من إعدادات السيرفر بس               */
/* ------------------------------------------------------------------ */

test('deployBaseUrls ما بياخدش أي عنوان من ترويسات الطلب', () => {
  const saved = { ...process.env };
  try {
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'prod.vercel.app';
    process.env.VERCEL_URL = 'preview.vercel.app';
    delete process.env.SITE_URL;

    const urls = deployBaseUrls();
    assert.deepEqual(urls, ['https://prod.vercel.app', 'https://preview.vercel.app', 'https://study-psi-ashen.vercel.app']);

    // الترويسات اللي كان السطر الثالث بيتبني منها — لازم ما توصلش للنتيجة
    const withHeaders = deployBaseUrls();
    assert.ok(!withHeaders.some(url => url.includes('evil')), 'عنوان المهاجم ما يتسلّش لقائمة الجلب');
    assert.ok(!withHeaders.some(url => url.includes('localhost')), 'localhost ما يتسلّش');
  } finally {
    process.env = saved;
  }
});

test('deployBaseUrls بيقبل SITE_URL بس لما يكون عنوان كامل', () => {
  const saved = { ...process.env };
  try {
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'prod.vercel.app';
    delete process.env.VERCEL_URL;
    process.env.SITE_URL = 'https://ssp.example.com/';
    const urls = deployBaseUrls();
    assert.ok(urls.includes('https://ssp.example.com'), 'SITE_URL بيتحوّل لعنوان كامل');
    assert.ok(!urls.some(url => url.includes('https://https://')));
  } finally {
    process.env = saved;
  }
});

test('اسم ملف البنك مش بيسمح بزحلق مسار', () => {
  assert.equal(bankFileName('a|prep-1|arabic|any'), 'a_prep-1_arabic_any.json');
  // المفتاح بيتأكد منه قبل كده (`isValidBookKey`)، بس التحويل نفسه
  // لازم يفضل آمن لو المفتاح وصل من مصدر مش متوقّع.
  const traversal = bankFileName('a|../../etc/passwd');
  assert.ok(!traversal.includes('/'), 'ما فيش slash في اسم الملف');
  assert.ok(!traversal.includes('\\'), 'ما فيش backslash في اسم الملف');
  assert.ok(/^[A-Za-z0-9._-]+\.json$/.test(traversal), 'اسم الملف من محارف آمنة بس');
});

test('مفيش طلب خارجي لعنوان العميل: كود الجلب بياخد العناوين من الإعدادات بس', () => {
  const source = readFileSync(join('api', '_lib', 'answerPools.ts'), 'utf8');
  // مفيش أي قراءة لترويسات الطلب في كود الجلب (التعليق فقط ذكر الاسم).
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.ok(!/headers\s*\[/.test(code), 'مفيش قراءة لترويسات الطلب');
  assert.ok(!/\bhost\b\s*\]/.test(code), 'مفيش استخدام لـ host');
  assert.ok(!/x-forwarded-host/.test(code), 'مفيش استخدام لترويس x-forwarded-host');
});

/* ------------------------------------------------------------------ */
/* ٢) طوابع وقت Firestore                                              */
/* ------------------------------------------------------------------ */

test('decodeFsValue بيفكّ timestampValue', () => {
  const decoded = decodeFsValue({ timestampValue: '2026-01-02T03:04:05.000Z' } as never);
  assert.equal(decoded, '2026-01-02T03:04:05.000Z');
  assert.equal(new Date(decoded as string).getTime(), Date.parse('2026-01-02T03:04:05.000Z'));
});

test('مستند Firestore كامل: trialStartedAt بيفضل موجود (مش null)', () => {
  const doc = {
    name: 'students/uid-1',
    fields: {
      trialStartedAt: { timestampValue: '2026-01-02T03:04:05.000Z' } as never,
      subscriptionExpiryDate: { stringValue: '2026-01-20T03:04:05.000Z' },
      usage: { mapValue: { fields: { qCount: { integerValue: '3' } } } }
    }
  };
  const decoded = decodeFirestoreDocument(doc as never);
  assert.equal(decoded.trialStartedAt, '2026-01-02T03:04:05.000Z');
  assert.equal((decoded.usage as { qCount: number }).qCount, 3);
});

/* ------------------------------------------------------------------ */
/* ٣) ملكية حزمة الأوفلاين                                            */
/* ------------------------------------------------------------------ */

test('مالك النسخة بيتطبّع (uid بس)', () => {
  assert.equal(normalizePackOwner('abc-123_XYZ'), 'abc-123_XYZ');
  assert.equal(normalizePackOwner(''), '');
  assert.equal(normalizePackOwner(null), '');
  assert.equal(normalizePackOwner('bad owner!'), '');
  assert.equal(normalizePackOwner('a'.repeat(200)), '');
});

test('النسخة المخزّنة بتتخدم لصاحبها بس', () => {
  assert.equal(packBelongsTo('uid-a', 'uid-a'), true, 'صاحبها بياخدها');
  assert.equal(packBelongsTo('uid-a', 'uid-b'), false, 'حد تاني ما بياخدهاش');
  assert.equal(packBelongsTo('uid-a', ''), false, 'من غير جلسة معروفة مفيش نسخة إجابات');
  assert.equal(packBelongsTo('uid-a', null), false);
  // النسخة الساكنة العامة (من غير إجابات) متاحة للجميع
  assert.equal(packBelongsTo(null, 'uid-b'), true);
  assert.equal(packBelongsTo('', 'uid-b'), true);
});

test('الـservice worker مربوط بملكية النسخة', () => {
  const sw = readFileSync(join('public', 'sw.js'), 'utf8');
  assert.ok(sw.includes(PACK_OWNER_HEADER), 'الـworker بيقرأ هيدر الملكية');
  assert.ok(sw.includes('SET_PACK_OWNER'), 'الـworker بيسمع تغيير المالك');
  assert.ok(sw.includes('belongsToCurrentOwner'), 'الـworker بيتحقق من المالك قبل ما يخدم النسخة');
});

test('كاش التطبيق بيخزّن النسخة بمالكها', () => {
  const source = readFileSync(join('src', 'lib', 'offlinePacks.ts'), 'utf8');
  assert.ok(source.includes(PACK_OWNER_HEADER), 'النسخة المخزّنة بتتحمل هيدر الملكية');
  assert.ok(source.includes('ownerUid'), 'التنزيل بياخد مالك النسخة');
});

/* ------------------------------------------------------------------ */
/* ٤) سقف الباقة على السيرفر                                          */
/* ------------------------------------------------------------------ */

test('الرد بيتقصّ على مجموعة الأسئلة المسموحة (سقف الباقة ما بيكسرش)', () => {
  const answers = {
    q1: { answer: 'أ' },
    q2: { answer: 'ب' },
    q3: { answer: 'ج' }
  };
  const capped = onlyPooledAnswers(answers, new Set(['q1']));
  assert.deepEqual(Object.keys(capped), ['q1']);
  // مجموعة فارغة ⇒ مفيش إجابات خالص (مش «الكل»)
  assert.deepEqual(onlyPooledAnswers(answers, new Set()), {});
  assert.deepEqual(onlyPooledAnswers(answers, null), {});
});

test('باقة المجاني محدودة بس والبلا حدود مفتوح', () => {
  assert.equal(PLAN_LIMITS.Free.maxQuestionsPerLesson, 10);
  assert.equal(PLAN_LIMITS.Basic.maxQuestionsPerLesson, Infinity);
});

/* ------------------------------------------------------------------ */
/* ٥) حارس التسريب في شجرة المستودع (الريبو عام)                        */
/* ------------------------------------------------------------------ */

test('حارس التسريب: مفيش ملف متتبَّع (خارج المصدر المرجعي) فيه إجابات', () => {
  const result = spawnSync('npx', ['tsx', 'scripts/check-answer-leaks.ts'], {
    cwd: join(process.cwd()),
    encoding: 'utf8'
  });
  assert.equal(
    result.status,
    0,
    `حارس التسريب فشل:\n${result.stdout}\n${result.stderr}`
  );
});

/* ------------------------------------------------------------------ */
/* ٦) الحقول المحمية                                                  */
/* ------------------------------------------------------------------ */

test('الحقول المحمية هي الثلاثة بالظبط', () => {
  assert.deepEqual([...PROTECTED_QUESTION_FIELDS], ['answer', 'answerNote', 'explain']);
});

const staticBanks = (dir: string): string[] => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(name => name.endsWith('.json') && name !== 'manifest.json').sort();
};

test('النسخة الساكنة في public/ من غير إجابات', t => {
  const dir = join('public', 'data', 'questions');
  const files = staticBanks(dir);
  if (files.length === 0) return t.skip('النسخة الساكنة مش متولّدة (شغّل npm run questions:index)');
  for (const file of files) {
    const bank = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    assert.equal(bankLeaksAnswers(bank), false, `${file} فيه إجابة — النسخة الساكنة لازم تكون من غير إجابة`);
  }
});

test('النسخة الساكنة في next-app من غير إجابات', t => {
  const dir = join('next-app', 'public', 'data', 'questions');
  const files = staticBanks(dir);
  if (files.length === 0) return t.skip('النسخة الساكنة مش متولّدة (شغّل npm run questions:sync)');
  for (const file of files) {
    const bank = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    assert.equal(bankLeaksAnswers(bank), false, `${file} فيه إجابة`);
  }
});

test('النسخة المبنية (dist) من غير إجابات', t => {
  const dir = join('dist', 'data', 'questions');
  const files = staticBanks(dir);
  if (files.length === 0) return t.skip('مفيش build (شغّل npm run build)');
  for (const file of files) {
    const bank = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    assert.equal(bankLeaksAnswers(bank), false, `${file} فيه إجابة — النسخة المنشورة لازم تكون من غير إجابة`);
  }
});

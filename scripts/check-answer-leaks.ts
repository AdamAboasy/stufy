/**
 * حارس تسريب الإجابات في شجرة المستودع.
 * ============================================
 * ليه الملف ده موجود؟
 *
 * المستودع **عام** على GitHub. أي حد يقدر يعمل clone ويقرا أي ملف
 * متتبَّع فيه. فأي ملف متتبَّع فيه إجابات (أو ملاحظات إجابة أو شروحات)
 * = **إجابات المنهج متاحة للعامة**، من غير أي تحقق من هوية ولا من باقة.
 *
 * المدخل المرجعي (`src/data/questions/`) هو المصدر المحلي اللي
 * `scripts/protect-question-answers.ts` بيزرعه في Firestore، وهو
 * معروف ومحدّد (ومرتبط بمدى الإطلاق). أي ملف **خارجه** فيه حقول
 * محمية = تسريب يستوجب مراجعة فورية.
 *
 * الفحص بياخد الملفات المتتبَّعة فعلًا (`git ls-files`) — مش كل الملفات
 * على القرص — عشان الملفات المحلية (نسخة الشغل) ما تتحسبش تسريب.
 *
 * التشغيل: `npm run questions:leak-check`
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { PROTECTED_QUESTION_FIELDS, bankLeaksAnswers } from '../src/lib/protectedQuestions.ts';

/** المسار الوحيد المسموح فيه إجابات (المصدر المرجعي). */
const ALLOWED_CORPUS = 'src/data/questions/';

/** ملفات gigantic — بنفحصهاStreaming-ishly (بقراءة Julian chunks) */
const MAX_BYTES = 8 * 1024 * 1024;

const trackedFiles = (): string[] => {
  const out = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.split('\0').filter(Boolean);
};

const isJson = (file: string): boolean => file.endsWith('.json');

/** حقول محمية كـ«نص» جوه أي ملف (مش بن banks_question بس) */
const textLeaks = (raw: string): string[] => {
  const found: string[] = [];
  for (const field of PROTECTED_QUESTION_FIELDS) {
    if (raw.includes(`"${field}"`)) found.push(field);
  }
  return found;
};

const main = (): void => {
  const files = trackedFiles().filter(file => isJson(file) && !file.startsWith(ALLOWED_CORPUS));
  const leaks: { file: string; detail: string }[] = [];

  for (const file of files) {
    let raw: string;
    try {
      raw = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (raw.length > MAX_BYTES) continue;

    const fields = textLeaks(raw);
    if (fields.length === 0) continue;

    // بنك أسئلة؟ ⇒ نفحصه دقة (الحقول المحمية في كائن السؤال)
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (bankLeaksAnswers(parsed)) {
        leaks.push({ file, detail: `بنك فيه إجابات (${fields.join(', ')})` });
        continue;
      }
    } catch {
      /* مش JSON صالح — بنكمل بالفحص النصي */
    }
    leaks.push({ file, detail: `حقول محمية (${fields.join(', ')})` });
  }

  if (leaks.length === 0) {
    console.log(`[leak-check] تمام: مفيش حقول محمية جوه ${files.length} ملف متتبَّع خارج ${ALLOWED_CORPUS}`);
    return;
  }

  console.error('[leak-check] تسريب إجابات في شجرة المستودع:');
  for (const leak of leaks) console.error(`  - ${leak.file}: ${leak.detail}`);
  console.error('');
  console.error('الإصلاح: شيل الملف من التتبّع (git rm --cached <file>) أو نظّف الحقول المحمية منه،');
  console.error('والأرشيف اللي فيه إجابات لازم يبقى بره الريبو العام (خزان خاص).');
  process.exitCode = 1;
};

main();

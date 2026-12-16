/**
 * sync-next-app-banks — يزامن بنوك الأسئلة لمجلد next-app
 * =======================================================
 * ليه الملف ده موجود؟
 *
 * التطبيق القديم بيقرا من `src/data/questions/` مباشرة. تطبيق `next-app`
 * بيخدم نسخته المتكومّتة من `next-app/public/data/questions/`، ومفيش أي حاجة
 * كانت بتحدّثها — فأي بنك بيتصلح أو يتضاف في المصدر كان بيفضل قديم في التطبيق
 * الجديد من غير ما حد ياخد باله.
 *
 * القواعد:
 *   - المصدر الوحيد للحقيقة `src/data/questions/` + `manifest.json`. النسخة
 *     التانية مخرَج بس، وعمرها ما تعدّل المصدر.
 *   - الملفات اللي في النسخة ومش في المصدر بتتبلَّغ عنها ومابتتمسحش.
 *   - بعد النسخ بيتأكد بالهاش إن الاتنين متطابقين، وبيفشل بصوت عالي لو لأ.
 *   - تشغيله تاني من غير أي تغيير في المصدر ما بيعملش حاجة.
 *
 * التشغيل: npm run questions:sync   (وبيشتغل تلقائيًا جوه questions:index)
 * الفحص:   npm run questions:sync -- --check   (مابيكتبش، وبيفشل لو فيه فرق)
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SRC_DIR = 'src/data/questions';
const DEST_DIR = 'next-app/public/data/questions';
const MANIFEST = 'manifest.json';

const check = process.argv.includes('--check');

function hash(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function main(): number {
  if (!existsSync(SRC_DIR)) {
    console.error(`✗ مش لاقي المصدر ${SRC_DIR}`);
    return 1;
  }

  const srcFiles = readdirSync(SRC_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  if (!existsSync(DEST_DIR)) {
    if (check) {
      console.error(`✗ نسخة next-app مش موجودة: ${DEST_DIR}`);
      return 1;
    }
    mkdirSync(DEST_DIR, { recursive: true });
  }

  const destFiles = new Set(readdirSync(DEST_DIR).filter((f) => f.endsWith('.json')));
  const copied: string[] = [];
  const same: string[] = [];

  for (const file of srcFiles) {
    const from = join(SRC_DIR, file);
    const to = join(DEST_DIR, file);
    const upToDate = destFiles.has(file) && hash(from) === hash(to);
    if (upToDate) {
      same.push(file);
      continue;
    }
    if (check) {
      console.error(`✗ قديم أو ناقص في next-app: ${file}`);
      continue;
    }
    copyFileSync(from, to);
    copied.push(file);
  }

  const orphans = [...destFiles].filter((f) => !srcFiles.includes(f)).sort();
  if (orphans.length) {
    console.warn(
      `⚠ ${orphans.length} ملف في نسخة next-app مش موجود في المصدر — ماتمسحش، راجعه بنفسك:`
    );
    for (const f of orphans) console.warn(`   - ${f}`);
  }

  // تحقق نهائي: لازم كل ملف في المصدر يكون متطابق في النسخة
  const mismatched: string[] = [];
  for (const file of srcFiles) {
    const to = join(DEST_DIR, file);
    if (!existsSync(to) || hash(join(SRC_DIR, file)) !== hash(to)) mismatched.push(file);
  }
  if (mismatched.length) {
    console.error(`✗ ${mismatched.length} ملف مش متطابق بعد النسخ:`);
    for (const f of mismatched.slice(0, 10)) console.error(`   - ${f}`);
    return 1;
  }

  if (check && copied.length === 0 && mismatched.length === 0 && orphans.length === 0) {
    console.log(`[questions:sync] متطابق · ${same.length} ملف · مفيش تغيير`);
    return 0;
  }

  console.log(
    `[questions:sync] ${srcFiles.length} ملف · نسخت ${copied.length} · متطابق ${same.length}` +
      (orphans.length ? ` · ${orphans.length} زايد في النسخة` : '') +
      (MANIFEST && srcFiles.includes(MANIFEST) ? ' · المانيفست جواهم' : '')
  );
  if (copied.length && copied.length <= 15) {
    for (const f of copied) console.log(`   + ${f}`);
  }
  return 0;
}

process.exit(main());

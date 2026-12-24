/**
 * copy-figures — ينسخ صور الأشكال من `public/questions` لـ `next-app`
 * ===================================================================
 * ليه الملف ده موجود؟
 *
 * صور أسئلة الأشكال بتتحفظ في `public/questions/` في جذر الريبو، والتطبيق
 * القديم بيخدمها من هناك. تطبيق `next-app` بيخدم بس اللي جوه `next-app/public`،
 * فالصور كانت بترجع 404 في النسخة الجديدة (٢٧٧ صورة فيزياء ٣ث مثلًا).
 *
 * النسخ بيحصل وقت البناء مش في الريبو: مصدر واحد للحقيقة، ومفيش نسخة متكومّتة
 * بتتقادم أو بتكبّر الريبو. `next-app/public/questions/` متجاهَل في .gitignore.
 *
 * التشغيل: بيتشغّل تلقائيًا قبل `next build` (سكربت prebuild).
 */
import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join('..', 'public', 'questions');
const DEST = join('public', 'questions');

if (!existsSync(SRC)) {
  console.warn(`⚠ مش لاقي ${SRC} — الصور مش هتتنسخ`);
  process.exit(0);
}

cpSync(SRC, DEST, { recursive: true });
console.log(`✓ نسخت صور الأشكال من ${SRC} إلى ${DEST}`);

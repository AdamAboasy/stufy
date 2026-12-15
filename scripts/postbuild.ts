/**
 * postbuild — بينسخ صفحات التشخيص لجوّه dist
 * ==========================================
 * كده الصفحة تكون متاحة على نفس الدومين في الإنتاج:
 *   /docs/diagnostics/health-check.html
 *   /docs/diagnostics/auth-check.html
 *
 * لازم تكون على نفس دومين التطبيق عشان فحص الـ Authorized Domains يكون
 * واقعي (الـ localhost مش بيمثل دومين الإنتاج).
 */
import fs from 'node:fs';
import path from 'node:path';

// نسخة .next (متوافقة مع بيئة النشر الحالية)
if (fs.existsSync('dist')) {
  try {
    if (!fs.existsSync('.next')) {
      fs.cpSync('dist', '.next', { recursive: true });
    }
  } catch (err) {
    // Ignore any non-critical copy error
  }
}

// نسخ صفحات التشخيص إلى الحزمة النهائية
const copies = [
  ['docs/diagnostics', 'dist/docs/diagnostics'],
  ['docs/diagnostics', '.next/docs/diagnostics']
];

for (const [from, to] of copies) {
  if (!fs.existsSync(from)) continue;
  try {
    if (!fs.existsSync(path.dirname(to))) fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(from, to, { recursive: true });
    console.log(`[postbuild] copied ${from} → ${to}`);
  } catch (err) {
    console.warn(`[postbuild] could not copy ${from} → ${to}: ${(err as Error).message}`);
  }
}

// ختم رقم البناء في الـ service worker: النسخة القديمة بتتشال والجديدة بتحل مكانها،
// والطالب بيشوف «فيه نسخة جديدة» بدل ما يقعد على نسخة قديمة.
const buildId = Date.now().toString(36);
// رقم البناء بيتكتب في ملف صغير، فالواجهة تقدر تقوله للطالب وتبعته مع أي خطأ
for (const dir of ['dist', '.next']) {
  try {
    fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify({ buildId, builtAt: new Date().toISOString() }));
  } catch (err) {
    console.warn(`[postbuild] could not write build.json: ${(err as Error).message}`);
  }
}

for (const dir of ['dist', '.next']) {
  const swPath = path.join(dir, 'sw.js');
  if (fs.existsSync(swPath)) {
    const stamped = fs.readFileSync(swPath, 'utf8').replace(/__BUILD__/g, buildId);
    fs.writeFileSync(swPath, stamped);
  }
}

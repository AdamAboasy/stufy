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

// نسخة .next (متوافقة مع بيئة النشر الحالية): بتتزامن مع كل بناء،
// وإلا تفضل شايلة index وأصول بناء قديم بينما sw.js وbuild.json جداد
if (fs.existsSync('dist')) {
  try {
    fs.cpSync('dist', '.next', { recursive: true, force: true });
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
    let stamped = fs.readFileSync(swPath, 'utf8').replace(/__BUILD__/g, buildId);
    // أصول الشل من index.html نفسه (JS/CSS/الخط العربي): الـservice worker
    // بيخزّنها وقت التثبيت، فأول زيارة بتكفي عشان التطبيق يفتح أوفلاين بعدها.
    const indexPath = path.join(dir, 'index.html');
    if (fs.existsSync(indexPath)) {
      const html = fs.readFileSync(indexPath, 'utf8');
      const assets = [...html.matchAll(/(?:src|href)="(\/(?:assets|fonts)\/[^"]+)"/g)].map(m => m[1]);
      const unique = [...new Set(assets)];
      stamped = stamped.replace('/*__SHELL_ASSETS__*/', unique.map(a => JSON.stringify(a)).join(', '));
      console.log(`[postbuild] shell assets precached: ${unique.length}`);
    }
    fs.writeFileSync(swPath, stamped);
  }
}

// صورة المشاركة (OG): الملف الثنائي public/brand/og-image.png ما قدرش يترفع
// مع الفرع، فالبناء بيولّدها من نسخة base64 نصية. لو الصورة الحقيقية بقت
// موجودة في public/brand، vite بينسخها لـ dist والخطوة دي بتتخطى لوحدها.
for (const dir of ['dist', '.next']) {
  const ogPath = path.join(dir, 'brand', 'og-image.png');
  if (fs.existsSync(ogPath)) continue;
  try {
    const b64 = fs.readFileSync('scripts/og-image.base64.txt', 'utf8').replace(/\s+/g, '');
    fs.mkdirSync(path.dirname(ogPath), { recursive: true });
    fs.writeFileSync(ogPath, Buffer.from(b64, 'base64'));
    console.log(`[postbuild] generated ${ogPath} from scripts/og-image.base64.txt`);
  } catch (err) {
    console.warn(`[postbuild] could not generate og-image: ${(err as Error).message}`);
  }
}

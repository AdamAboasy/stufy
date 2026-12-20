// بيئة اختبار مشتركة لكل ملف اختبار.
//
// **ليه كل ملف ليه projectId لوحده:**
// `emulators:exec` بيشغّل emulator واحد، و`node --test` بيشغّل ملفات الاختبار
// بالتوازي. لو الملفين استخدموا نفس الـprojectId، `clearFirestore()` في
// beforeEach بتاع ملف بيمسح بيانات الملف التاني وهو في نص الاختبار — فالاختبار
// بيفشل مرة ويعدي مرة حسب التوقيت (وده كان سبب الفلِيكي في
// «student cannot edit the registered devices list»).
// كل ملف بياخد projectId من اسمه، فالملفات تبقى معزولة وهي شغالة بالتوازي.
import { basename } from 'node:path';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';

/** اسم مشروع فريد لملف اختبار، مشتق من اسم الملف. */
export const projectIdFor = (testFileUrl) => {
  const name = basename(new URL(testFileUrl).pathname)
    .replace(/\.test\.mjs$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  return `demo-${name}`;
};

/**
 * يشغّل بيئة اختبار على قواعد `firestore.rules` الحقيقية.
 * @param {string} testFileUrl  استخدم `import.meta.url` بتاع ملف الاختبار
 * @param {string} [rulesPath]  مسار ملف القواعد نسبةً لمجلد rules-tests
 */
export const createRulesEnv = async (testFileUrl, rulesPath = '../firestore.rules') => {
  const rules = readFileSync(new URL(rulesPath, testFileUrl), 'utf8');
  return initializeTestEnvironment({
    projectId: projectIdFor(testFileUrl),
    firestore: { rules }
  });
};

// بيئة اختبار مشتركة لكل ملف اختبار.
//
// **ليه كل ملف ليه projectId لوحده (Issue #116):**
// `emulators:exec` بيشغّل emulator واحد، و`node --test` بيشغّل ملفات الاختبار
// بالتوازي. لو الملفات استخدمت نفس الـprojectId، `clearFirestore()` في
// beforeEach بتاع ملف بيمسح بيانات الملف التاني وهو في نص الاختبار — فالاختبار
// بيفشل مرة ويعدي مرة حسب التوقيت (وده كان سبب الفلِيكي في
// «student cannot edit the registered devices list» وتستات ٥ و٦ و٤٥).
// كل ملف بياخد projectId من اسمه ومساره (harness/project-id.mjs)، فالملفات
// تبقى معزولة وهي شغالة بالتوازي. اختبار isolation.test.mjs بيحرس العزل ده:
// أي ملف جديد يرجع لـprojectId مشترك أو ثابت هيفشل هناك قبل الـemulator.
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { projectIdFor } from './project-id.mjs';

export { projectIdFor };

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

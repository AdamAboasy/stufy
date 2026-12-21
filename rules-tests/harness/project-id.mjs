// اشتقاق projectId فريد لكل ملف اختبار قواعد — من غير أي تبعية خارجية،
// عشان اختبار العزل (isolation.test.mjs) يقدر يشتغل من غير emulator ولا
// node_modules.
//
// **ليه كل ملف ليه projectId لوحده (Issue #116):**
// `emulators:exec` بيشغّل emulator واحد، و`node --test` بيشغّل ملفات الاختبار
// بالتوازي. لما الملفات كانت بتشارك نفس الـprojectId (`demo-study`)،
// `clearFirestore()` في beforeEach بتاع ملف كان بيمسح بيانات الملف التاني وهو
// في نص الاختبار — فتستات مختلفة بتفشل من run لـrun على نفس الكود.
//
// الاسم لوحده مش كفاية: ملفين بنفس الاسم في مجلدين مختلفين، أو اسمين بيختلفوا
// في علامات الترقيم بس (`a-b` و`a_b`)، كانوا هيتصادموا. عشان كده بنضيف بصمة
// قصيرة (FNV-1a) من المسار الكامل. الناتج حتمي لنفس الملف، وطوله ≤ ٣٠ حرف
// (حد الـprojectId) وبيبدأ بـ`demo-` (مشروع وهمي، الإيموليتور بس).
import { basename } from 'node:path';

const fnv1a = (text) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(6, '0').slice(-6);
};

/** اسم مشروع فريد لملف اختبار، مشتق من اسمه ومساره الكامل. */
export const projectIdFor = (testFileUrl) => {
  const { pathname } = new URL(testFileUrl);
  const name = basename(pathname)
    .replace(/\.test\.mjs$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    // demo- (5) + الاسم (≤18) + - + البصمة (6) = ≤ 30 حرف
    .slice(0, 18)
    .replace(/-+$/, '');
  return `demo-${name}-${fnv1a(pathname)}`;
};

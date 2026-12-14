# AGENTS.md · توجيه الوكلاء

- أي شغل UI (بناء/تعديل/مراجعة): اقرأ `DESIGN.md` للاتجاه أولًا، بعدين
  `.agents/skills/antislop/SKILL.md` كفلتر إلزامي (وضع التشغيل يُسأل في أول مهمة UI).
- بناء/فحص صفحات: `.agents/skills/design-taste-frontend/SKILL.md` (يحتاج Node 22+
  ومتصفح: `CHROME_PATH`). فحص النسخة العربية: `node .agents/skills/design-taste-frontend/scripts/copy-lint.mjs <page>`.
- اختبارات: `npm test` · نوع: `./node_modules/.bin/tsc --noEmit` · بناء: `npm run build`.
- تحقّق قبل التسليم: `tsc` صفر أخطاء + `npm test` + `npm run build` + بوابة
  التسليم Delivery Gate من مهارة antislop (تقرير PASS/FAIL بالأدلة).

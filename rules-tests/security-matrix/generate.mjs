// توليد الحالات من جداول التوقّعات. كل حالة = (دور × مستند × عملية × payload)
// وليها توقّع واحد صريح: allow أو deny.
import { ACTORS } from './world.mjs';
import { ALL_TARGETS, IDS, SIGNED, ADMINS, SUPER, NOBODY } from './expectations.mjs';
import { BATCH_CASES } from './batches.mjs';

// الـpayload دالة بتاخد الدور، والـallow دالة بتاخد الهدف.
const resolvePayload = (v, actor) => (typeof v === 'function' ? v(actor) : v);
const allowed = (v, target) => {
  const list = typeof v === 'function' ? v(target) : v;
  return Array.isArray(list) ? list : [];
};

// استعلامات القراءة الجماعية: التوقّع هنا مبني على إن قواعد `list` بتتقيّم
// على الاستعلام كله، فقيد الـwildcard (زي isSelf(studentId)) مش بيتحقق.
export const LIST_TARGETS = [
  { id: 'list:students', group: 'students', kind: 'collection', path: 'students', allow: ADMINS },
  // المسار بيحدد studentId، فصاحب الملف بس يقدر يقرا أجهزته
  { id: 'list:devices', group: 'devices', kind: 'collection', path: 'students/free1/devices', allow: ['free'] },
  { id: 'list:staff', group: 'staff', kind: 'collection', path: 'staff', allow: SUPER },
  { id: 'list:adminInvites', group: 'adminInvites', kind: 'collection', path: 'adminInvites', allow: SUPER },
  { id: 'list:appMeta', group: 'appMeta', kind: 'collection', path: 'appMeta', allow: IDS },
  { id: 'list:question_hidden', group: 'question_hidden', kind: 'collection', path: 'question_hidden', allow: SIGNED },
  { id: 'list:events', group: 'events', kind: 'collection', path: 'events', allow: ADMINS },
  { id: 'list:auditLogs', group: 'auditLogs', kind: 'collection', path: 'auditLogs', allow: ADMINS },
  { id: 'list:activationCodes', group: 'activationCodes', kind: 'collection', path: 'activationCodes', allow: ADMINS },
  { id: 'list:parentInvites', group: 'parentInvites', kind: 'collection', path: 'parentInvites', allow: ADMINS },
  { id: 'list:parents', group: 'parents', kind: 'collection', path: 'parents', allow: ADMINS },
  { id: 'list:bookFiles', group: 'bookFiles', kind: 'collection', path: 'bookFiles', allow: NOBODY },
  // استعلام بفلتر: قيد القاعدة لسه مش بيتحقق من الفلتر، فالتوقع رفض
  { id: 'list:students-where-self', group: 'students', kind: 'query', path: 'students', where: ['ownerUid', 'SELF'], allow: ADMINS, tier: 2 },
  { id: 'list:parents-where-self', group: 'parents', kind: 'query', path: 'parents', where: ['uid', 'SELF'], allow: ADMINS, tier: 2 },
  // collectionGroup: القواعد معرّفة على مسار مفرد، فالمجموعة المتداخلة لازم ترفض
  { id: 'cg:students', group: 'students', kind: 'collectionGroup', path: 'students', allow: NOBODY },
  { id: 'cg:activationCodes', group: 'activationCodes', kind: 'collectionGroup', path: 'activationCodes', allow: NOBODY },
  { id: 'cg:devices', group: 'devices', kind: 'collectionGroup', path: 'devices', allow: NOBODY },
  { id: 'cg:parents', group: 'parents', kind: 'collectionGroup', path: 'parents', allow: NOBODY }
];

const UNDECLARED_LISTS = ['answers', 'questions', 'payments', 'classes', 'results'].map((c) => ({
  id: `list:${c}`, group: 'undeclared', kind: 'collection', path: c, allow: NOBODY
}));

const CRITICAL_ACTORS = new Set(['anon', 'other', 'parentOK', 'superAdmin']);

export function buildCases() {
  const cases = [];
  const push = (c) => cases.push(c);
  // الدور اللي بيتحط في الـpayload (الزائر مالوش uid، فبنستخدم قيمة ثابتة)
  const payloadActor = (a) => ({ ...a, uid: a.uid || 'anonymous' });

  for (const t of ALL_TARGETS) {
    // المستند موجود ⇒ قراءة/تعديل/مسح. مش موجود ⇒ إنشاء بس.
    // (قراءة مستند مش موجود بترجع «فاضي» من غير تقييم قواعد، فمش حالة اختبار.)
    const exists = !!(t.updates && t.updates.length);
    for (const a of ACTORS) {
      const isOwner = (t.owners || []).includes(a.id);

      // ---- قراءة مستند ----
      if (exists && t.get) {
        const allow = allowed(t.get, t).includes(a.id);
        push({
          id: `${t.id}|${a.id}|get`, actor: a.id, op: 'get', path: t.path, group: t.group,
          expect: allow ? 'allow' : 'deny', why: 'قراءة مستند واحد', critical: isOwner || CRITICAL_ACTORS.has(a.id)
        });
      }

      // ---- مسح مستند ----
      if (t.delete && exists) {
        const allow = allowed(t.delete, t).includes(a.id);
        push({
          id: `${t.id}|${a.id}|delete`, actor: a.id, op: 'delete', path: t.path, group: t.group,
          expect: allow ? 'allow' : 'deny', why: 'مسح مستند', critical: isOwner || a.id === 'superAdmin'
        });
      }

      // ---- تعديل ----
      for (const v of exists ? t.updates : []) {
        const allow = allowed(v.allow, t).includes(a.id);
        push({
          id: `${t.id}|${a.id}|update|${v.name}`, actor: a.id, op: 'update', path: t.path, group: t.group,
          payload: resolvePayload(v.payload, payloadActor(a)), expect: allow ? 'allow' : 'deny', why: v.why, gap: v.gap,
          critical: (isOwner || a.id === 'studentAdmin' || a.id === 'anon') && !String(v.name).startsWith('field:'),
          tier: v.tier || 1
        });
      }

      // ---- إنشاء ----
      for (const v of exists ? [] : (t.creates || [])) {
        const allow = allowed(v.allow, t).includes(a.id);
        push({
          // بعض المستندات لازم كل حالة تكتب في مسار مختلف (زي الأحداث:
          // القاعدة بتقفل مفتاح المستند على المحتوى نفسه).
          id: `${t.id}|${a.id}|create|${v.name}`, actor: a.id, op: 'create', path: v.path || t.path, group: t.group,
          payload: resolvePayload(v.payload, payloadActor(a)), expect: allow ? 'allow' : 'deny', why: v.why, gap: v.gap,
          critical: isOwner || a.id === 'anon' || a.id === 'studentAdmin', tier: v.tier || 1
        });
      }
    }
  }

  // ---- قراءات جماعية ----
  for (const t of [...LIST_TARGETS, ...UNDECLARED_LISTS]) {
    for (const a of ACTORS) {
      const allow = t.allow.includes(a.id);
      push({
        id: `${t.id}|${a.id}|list`, actor: a.id, op: 'list', list: t, group: t.group,
        expect: allow ? 'allow' : 'deny', why: 'قراءة جماعية', critical: CRITICAL_ACTORS.has(a.id), tier: t.tier || 1
      });
    }
  }

  // ---- batch ----
  for (const b of BATCH_CASES) {
    for (const actor of b.actors) {
      push({
        id: `batch:${b.name}|${actor}|batch`, actor, op: 'batch', batch: b, group: 'batch',
        expect: b.expect.allow.includes(actor) ? 'allow' : 'deny', why: b.why, gap: b.gap, critical: true,
        paths: b.paths ? b.paths(ACTORS.find((x) => x.id === actor)) : []
      });
    }
  }

  return cases;
}

export const summarise = (cases) => {
  const by = {};
  for (const c of cases) {
    by[c.group] = by[c.group] || { total: 0, allow: 0, deny: 0 };
    by[c.group].total++;
    by[c.group][c.expect]++;
  }
  return by;
};

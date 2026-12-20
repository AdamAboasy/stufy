// مشغّل مصفوفة الأمان.
//
// التشغيل:
//   npx firebase-tools emulators:exec --only firestore --project demo-study \
//     "node rules-tests/security-matrix/run.mjs --profile fast"
//   ... --profile full --shard 1/4
//
// القراءات بتشتغل بالتوازي، والكتابات بتشتغل واحدة واحدة (مع إرجاع المستند
// لحالته بعد كل كتابة ناجحة) عشان النتيجة تبقى حتمية: مفيش حالة بتشوف أثر
// كتابة حالة تانية.
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  setLogLevel, doc, getDoc, getDocs, collection, collectionGroup, query, where,
  setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp
} from 'firebase/firestore';
import { ACTORS, SEED, seedWorld } from './world.mjs';
import { buildCases, summarise } from './generate.mjs';

setLogLevel('silent');

const args = process.argv.slice(2);
const flag = (name, def = null) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? def : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true);
};
const profile = flag('profile', 'full');
const shard = String(flag('shard', '1/1')).split('/').map(Number);
const jsonOut = flag('json', null);
const onlyGroup = flag('group', null);

const projectId = 'demo-security-matrix';
const env = await initializeTestEnvironment({
  projectId,
  firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') }
});

// سياق لكل دور، مرة واحدة (إنشاء السياق مش مجاني)
const dbFor = new Map();
const contextFor = (actorId) => {
  if (dbFor.has(actorId)) return dbFor.get(actorId);
  const a = ACTORS.find((x) => x.id === actorId);
  let db;
  if (!a.uid) db = env.unauthenticatedContext().firestore();
  else {
    const claims = { email: a.email || `${a.uid}@x.com` };
    if (a.verified !== undefined) claims.email_verified = a.verified;
    db = env.authenticatedContext(a.uid, claims).firestore();
  }
  dbFor.set(actorId, db);
  return db;
};

/** يستبدل العلامات الخاصة في الـpayload (serverTimestamp و uid بتاع الدور). */
const materialise = (value, actor) => {
  if (value === 'SERVER') return serverTimestamp();
  if (value === 'SELF') return ACTORS.find((a) => a.id === actor).uid;
  if (Array.isArray(value)) return value.map((v) => materialise(v, actor));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = materialise(v, actor);
    return out;
  }
  return value;
};

const restore = async (paths) => {
  if (!paths || !paths.length) return;
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const p of paths) {
      if (SEED.has(p)) await setDoc(doc(db, p), SEED.get(p));
      else await deleteDoc(doc(db, p)).catch(() => {});
    }
  });
};

const runRead = async (c) => {
  const db = dbFor.get(c.actor) || contextFor(c.actor);
  if (c.op === 'get') {
    await getDoc(doc(db, c.path));
    return;
  }
  const t = c.list;
  const target = t.kind === 'collectionGroup' ? collectionGroup(db, t.path)
    : t.kind === 'query' ? query(collection(db, t.path), where(t.where[0], '==', materialise(t.where[1], c.actor)))
    : collection(db, t.path);
  await getDocs(target);
};

const runWrite = async (c) => {
  const db = contextFor(c.actor);
  const payload = materialise(c.payload, c.actor);
  if (c.op === 'create') await setDoc(doc(db, c.path), payload);
  else if (c.op === 'update') await updateDoc(doc(db, c.path), payload);
  else if (c.op === 'delete') await deleteDoc(doc(db, c.path));
};

const runBatch = async (c) => {
  const db = contextFor(c.actor);
  const a = ACTORS.find((x) => x.id === c.actor);
  const out = c.batch.build(db, a, { doc, writeBatch, updateDoc, setDoc });
  if (out && typeof out.commit === 'function') await out.commit();
  else await out;
};

const execute = async (c) => {
  try {
    if (c.op === 'batch') await runBatch(c);
    else if (c.op === 'get' || c.op === 'list') await runRead(c);
    else await runWrite(c);
    return { actual: 'allow' };
  } catch (e) {
    if (e && (e.code === 'permission-denied' || /PERMISSION_DENIED|Missing or insufficient permissions/.test(String(e.message)))) {
      return { actual: 'deny' };
    }
    return { actual: 'error', error: `${e && e.code ? e.code + ': ' : ''}${e && e.message ? e.message : e}` };
  }
};

// ------------------------------------------------------------------
// اختيار الحالات
// ------------------------------------------------------------------
let cases = buildCases();
if (onlyGroup) cases = cases.filter((c) => c.group === onlyGroup);
if (profile === 'fast') cases = cases.filter((c) => c.critical);
const [shardNo, shardCount] = [shard[0] || 1, shard[1] || 1];
if (shardCount > 1) cases = cases.filter((_, i) => i % shardCount === shardNo - 1);

await seedWorld(env);

const reads = cases.filter((c) => c.op === 'get' || c.op === 'list');
const writes = cases.filter((c) => c.op === 'create' || c.op === 'update' || c.op === 'delete');
const batches = cases.filter((c) => c.op === 'batch');

const results = [];
const started = Date.now();

// ---- قراءات بالتوازي ----
const WORKERS = Number(flag('parallel', 8));
let cursor = 0;
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (cursor < reads.length) {
    const c = reads[cursor++];
    const r = await execute(c);
    results.push({ ...c, ...r });
  }
}));

// ---- كتابات واحدة واحدة، مع إرجاع المستند بعد كل كتابة ناجحة ----
for (const c of writes) {
  const r = await execute(c);
  results.push({ ...c, ...r });
  if (r.actual === 'allow') await restore([c.path]);
}

// ---- batch في الآخر ----
for (const c of batches) {
  const r = await execute(c);
  results.push({ ...c, ...r });
  if (r.actual === 'allow') await restore(c.paths || []);
}

const elapsed = Date.now() - started;
// الحالات اللي بتوثّق ثغرة معروفة: التوقّع فيها هو السلوك **الصح**، ففشلها
// متوقع لحد ما القواعد تتصلح. أول ما تنجح بنقول إن الثغرة اتقفلت.
const findings = results.filter((r) => r.actual !== r.expect && !r.gap);
const knownGaps = results.filter((r) => r.actual !== r.expect && r.gap);
// «اتقفلت» = كل حالات الثغرة بقت بتعدّي زي ما المفروض
const gapKeysFailed = new Set(knownGaps.map((r) => r.gap));
const closedGaps = shardCount > 1 ? [] : [...new Set(results.filter((r) => r.gap).map((r) => r.gap))].filter((k) => !gapKeysFailed.has(k));
const errors = results.filter((r) => r.actual === 'error');

// ------------------------------------------------------------------
// التقرير
// ------------------------------------------------------------------
const byGroup = summarise(results);
const allow = results.filter((r) => r.actual === 'allow').length;
const deny = results.filter((r) => r.actual === 'deny').length;

const lines = [];
lines.push(`# مصفوفة أمان قواعد Firestore — ${profile}${shardCount > 1 ? ` (shard ${shardNo}/${shardCount})` : ''}`);
lines.push('');
lines.push(`- الحالات: **${results.length}** (allow ${allow} / deny ${deny} / error ${errors.length})`);
lines.push(`- مخالفات مش متوقعة: **${findings.length}**`);
lines.push(`- ثغرات معروفة (متوقّع إنها تفشل لحد ما تتصلح): **${knownGaps.length}**`);
if (closedGaps.length) lines.push(`- ثغرات اتقفلت (شيل علامة gap): **${closedGaps.length}** — ${closedGaps.join(' | ')}`);
lines.push(`- الوقت: ${(elapsed / 1000).toFixed(1)} ثانية`);
lines.push('');
lines.push('| المجموعة | حالات | مسموح | مرفوض |');
lines.push('| --- | --- | --- | --- |');
for (const [g, v] of Object.entries(byGroup).sort()) lines.push(`| ${g} | ${v.total} | ${v.allow} | ${v.deny} |`);
if (knownGaps.length) {
  lines.push('');
  lines.push('## ثغرات معروفة (القواعد الحالية بتسمح بحاجة المفروض تترفض)');
  lines.push('');
  const seen = new Set();
  for (const g of knownGaps) {
    const key = g.gap || g.id;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(`- **${g.gap}**`);
    lines.push(`  - مثال: \`${g.id}\``);
  }
}
if (findings.length) {
  lines.push('');
  lines.push('## حالات نتيجتها غير التوقّع');
  lines.push('');
  for (const f of findings.slice(0, 200)) {
    lines.push(`- \`${f.id}\` — متوقع **${f.expect}** وطلع **${f.actual}**${f.error ? ` (${f.error})` : ''}`);
    lines.push(`  - السبب المتوقع: ${f.why || ''}`);
  }
  if (findings.length > 200) lines.push(`- ... و${findings.length - 200} حالة كمان`);
}
console.log(lines.join('\n'));

if (jsonOut && typeof jsonOut === 'string') {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(jsonOut, JSON.stringify({
    profile, shard: `${shardNo}/${shardCount}`, total: results.length, allow, deny,
    errors: errors.length, findings: findings.length, knownGaps: knownGaps.length,
    closedGaps: closedGaps.length, elapsedMs: elapsed,
    byGroup, findingDetails: findings, knownGapDetails: knownGaps
  }, null, 2));
}

await env.cleanup();
process.exit(findings.length || errors.length ? 1 : 0);

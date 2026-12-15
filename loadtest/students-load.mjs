/**
 * اختبار حمل: كم طالب يتحمل السيرفر؟
 * =====================================
 * بيشتغل جوه Firestore emulator (نفس بروتوكول وقواعد السيرفر الحقيقي):
 *
 *   npx firebase-tools emulators:exec --only firestore --project demo-loadtest \
 *     "node loadtest/students-load.mjs"
 *
 * بيقيس عند 5 محطات (100 → 500 → 1000 → 1500 → 2000 طالب) نفس عمليات
 * التطبيق الحقيقية **من خلال القواعد** (evaluated rules + get()/exists()
 * بتاع isAdmin — يعني تكلفة قريبة من الإنتاج):
 *
 *  - seed:            إنشاء الطلاب على دفعات 400 (نفس نمط wipeService)
 *  - readAll:         تحميل لوحة الأدمن (subscribeStudents → getDocs الكل)
 *  - emailQuery:      بحث الإيميل (findStudentByEmail)
 *  - getById:         قراءة ملف طالب بالـ id (دخول الطالب)
 *  - regTx:           معاملة التسجيل الكاملة (طالب جديد + استهلاك كود)
 *  - updateStudent:   حفظ إعدادات طالب (أدمن)
 *  - auditLog:        إضافة سجل تدقيق
 *  - listener (2000): أول snapshot للاشتراك اللحظي على كل الطلاب
 *
 * المخرجات: جدول لكل محطة + سطر LOADTEST_RESULT:: json للقراءة الآلية.
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit as fsLimit,
  updateDoc,
  addDoc,
  setDoc,
  writeBatch,
  runTransaction,
  onSnapshot
} from 'firebase/firestore';

const POINTS = [100, 500, 1000, 1500, 2000];
const BATCH = 400;
const REG_PER_POINT = 5;

let env;

const hr = () => Number(process.hrtime.bigint()) / 1e6; // ms
const round = v => Math.round(v * 10) / 10;
const pct = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

function stats(values) {
  const s = [...values].sort((a, b) => a - b);
  return {
    n: s.length,
    min: round(s[0]),
    p50: round(pct(s, 50)),
    p95: round(pct(s, 95)),
    max: round(s[s.length - 1]),
    avg: round(s.reduce((a, b) => a + b, 0) / s.length)
  };
}

const fmt = st =>
  `p50=${st.p50}ms p95=${st.p95}ms min=${st.min} max=${st.max} (n=${st.n})`;

/** ملف طالب واقعي بحجم تقريبًا زي الإنتاج (مواد/دروس للـ payload) */
function studentDoc(i) {
  const uid = `load-uid-${i}`;
  const now = new Date().toISOString();
  return {
    id: uid,
    studentId: `STU-2026-${9000 + i}`,
    ownerUid: uid,
    fullName: `Load Student ${i}`,
    fullNameAr: `طالب اختبار ${i}`,
    email: `load${i}@load.test`,
    phoneNumber: `0100000${String(i).padStart(4, '0')}`,
    guardianPhoneNumber: '',
    nationalId: `304051${String(10000000 + i)}`,
    gender: i % 2 ? 'male' : 'female',
    isAdmin: false,
    status: 'Active',
    subscriptionPlan: 'Pro',
    academicYear: '1st Preparatory',
    academicYearAr: 'الصف الأول الإعدادي',
    curriculumStageId: 'prep-1',
    academicPath: { languageTrack: 'arabic', system: 'general' },
    registrationDate: now,
    subscriptionExpiryDate: new Date(Date.now() + 180 * 864e5).toISOString(),
    lastActivity: now,
    overallProgress: 15,
    avatarUrl: 'https://example.com/avatar.jpg',
    registeredDevices: [
      {
        id: 'dev-1',
        deviceName: 'Chrome on Windows',
        deviceType: 'desktop',
        os: 'Windows 11',
        browser: 'Chrome 131',
        ipAddress: '197.34.120.45',
        deviceFingerprint: `FP-${i}`,
        lastActive: now,
        isCurrent: true
      }
    ],
    uploadedPdfs: [],
    // payload واقعي: 3 مواد × 5 وحدات × 8 دروس
    subjects: Array.from({ length: 3 }, (_, s) => ({
      id: `sub-${s}`,
      nameAr: `مادة ${s + 1}`,
      chapters: Array.from({ length: 5 }, (_, c) => ({
        titleAr: `الوحدة ${c + 1}`,
        lessons: Array.from({ length: 8 }, (_, l) => ({
          titleAr: `الدرس ${l + 1}`,
          done: false
        }))
      }))
    })),
    studyPlans: [],
    dailyTasks: [],
    studyPreferences: null,
    generatedPlan: null,
    revisionPlanner: {
      targetExamDate: '',
      daysRemaining: 0,
      rounds: [],
      weakPoints: [],
      nextMockExam: ''
    },
    performanceReport: {
      overallScore: 0,
      studyStreakDays: 0,
      totalHoursStudied: 0,
      quizAccuracyPercent: 0,
      averageDailyMinutes: 0,
      subjectMastery: [],
      weeklyActivity: []
    },
    activationHistory: [
      {
        id: 'act-1',
        code: 'LOAD-SEED-CODE',
        plan: 'Pro',
        durationMonths: 6,
        activatedAt: now,
        expiresAt: new Date(Date.now() + 180 * 864e5).toISOString(),
        status: 'Active',
        paymentReference: 'VOUCHER-LOAD',
        paymentMethod: 'Activation Code'
      }
    ],
    notes: `load test student ${i}`
  };
}

/** معاملة تسجيل كاملة زي ما التطبيق بيعملها — من سياق الطالب نفسه */
async function registrationTx(studentCtx, i) {
  const uid = `load-reg-${i}`;
  const email = `reg${i}@load.test`;
  const codeId = `LOAD-RC-${i}`;
  const now = new Date().toISOString();
  const db = studentCtx(uid, email);
  await runTransaction(db, async tx => {
    const codeRef = doc(db, 'activationCodes', codeId);
    const codeSnap = await tx.get(codeRef);
    if (!codeSnap.exists() || codeSnap.data().status !== 'Active') {
      throw new Error(`code not Active: ${codeId}`);
    }
    const student = {
      ...studentDoc(100000 + i),
      id: uid,
      ownerUid: uid,
      email,
      subscriptionPlan: 'Pro',
      activationHistory: [
        {
          id: 'act-reg',
          code: codeId,
          plan: 'Pro',
          durationMonths: 6,
          activatedAt: now,
          expiresAt: new Date(Date.now() + 180 * 864e5).toISOString(),
          status: 'Active',
          paymentReference: `V-${i}`,
          paymentMethod: 'Activation Code'
        }
      ]
    };
    tx.set(doc(db, 'students', uid), student);
    tx.update(codeRef, {
      status: 'Redeemed',
      assignedStudentId: student.studentId,
      assignedStudentName: student.fullName,
      redeemedAt: now,
      redeemedByUid: uid
    });
  });
}

async function main() {
  const startedAt = Date.now();
  env = await initializeTestEnvironment({
    projectId: 'demo-loadtest',
    firestore: {
      rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
    }
  });
  await env.clearFirestore();

  // تجهيز: أدمن + بنك أكواد Active (raw = ده seeding مش قياس)
  await env.withSecurityRulesDisabled(async ctx => {
    const raw = ctx.firestore();
    await setDoc(doc(raw, 'staff/load-admin'), {
      uid: 'load-admin',
      email: 'load-admin@load.test',
      role: 'SUPER_ADMIN',
      studentId: null
    });
    let pending = writeBatch(raw);
    let n = 0;
    for (let i = 0; i < POINTS.length * REG_PER_POINT; i++) {
      pending.set(doc(raw, 'activationCodes', `LOAD-RC-${i}`), {
        code: `LOAD-RC-${i}`,
        status: 'Active',
        plan: 'Pro',
        durationMonths: 6,
        maxDevices: 3
      });
      if (++n % 400 === 0) {
        await pending.commit();
        pending = writeBatch(raw);
      }
    }
    await pending.commit();
  });

  // سياقات العمل: أدمن (القواعد بتقيم isAdmin فعلاً) وسياقات طلاب التسجيل
  const adminDb = env.authenticatedContext('load-admin').firestore();
  const studentCtx = (uid, email) =>
    env.authenticatedContext(uid, { email }).firestore();

  const rows = [];
  const errors = [];
  let seeded = 0;
  let regCounter = 0;
  const check = async (label, fn) => {
    try {
      return await fn();
    } catch (e) {
      errors.push(`${label}: ${e?.message || e}`);
      return null;
    }
  };

  for (const target of POINTS) {
    // ---- seed حتى المحطة (دفعات 400 — raw) ----
    const seededBefore = seeded;
    const seedMs = await check(`seed@${target}`, async () => {
      const t0 = hr();
      await env.withSecurityRulesDisabled(async ctx => {
        const raw = ctx.firestore();
        while (seeded < target) {
          const batch = writeBatch(raw);
          const end = Math.min(seeded + BATCH, target);
          for (let i = seeded; i < end; i++) {
            batch.set(doc(raw, 'students', `load-uid-${i}`), studentDoc(i));
          }
          await batch.commit();
          seeded = end;
        }
      });
      return hr() - t0;
    });
    const seedDocs = target - seededBefore;
    const seedRate =
      typeof seedMs === 'number' && seedMs > 0
        ? Math.round(seedDocs / (seedMs / 1000))
        : null;

    // ---- قراءة كل الطلاب (لوحة الأدمن) ----
    const readAll = [];
    for (let k = 0; k < 3; k++) {
      const t = await check(`readAll@${target}#${k}`, async () => {
        const t0 = hr();
        const snap = await getDocs(collection(adminDb, 'students'));
        const dt = hr() - t0;
        // المسجّلين الجداد (load-reg-*) بيضيفوا فوق المزروع — العدد أقل حد
        if (snap.size < target) {
          throw new Error(`expected >= ${target} docs, got ${snap.size}`);
        }
        return dt;
      });
      if (t != null) readAll.push(t);
    }

    // ---- بحث بالإيميل ----
    const emailQuery = [];
    for (let k = 0; k < 10; k++) {
      const t = await check(`emailQuery@${target}#${k}`, async () => {
        const t0 = hr();
        await getDocs(
          query(
            collection(adminDb, 'students'),
            where('email', '==', `load${k}@load.test`),
            fsLimit(1)
          )
        );
        return hr() - t0;
      });
      if (t != null) emailQuery.push(t);
    }

    // ---- قراءة ملف بالـ id ----
    const getById = [];
    for (let k = 0; k < 10; k++) {
      const t = await check(`getById@${target}#${k}`, async () => {
        const t0 = hr();
        await getDoc(
          doc(adminDb, 'students', `load-uid-${Math.floor(Math.random() * target)}`)
        );
        return hr() - t0;
      });
      if (t != null) getById.push(t);
    }

    // ---- معاملة تسجيل كاملة (طالب جديد + كود) ----
    const regTx = [];
    for (let k = 0; k < REG_PER_POINT; k++) {
      const idx = regCounter++;
      const t = await check(`regTx@${target}#${k}`, async () => {
        const t0 = hr();
        await registrationTx(studentCtx, idx);
        return hr() - t0;
      });
      if (t != null) regTx.push(t);
    }

    // ---- حفظ إعدادات طالب (أدمن) ----
    const updateStudent = [];
    for (let k = 0; k < 10; k++) {
      const t = await check(`update@${target}#${k}`, async () => {
        const t0 = hr();
        await updateDoc(
          doc(adminDb, 'students', `load-uid-${k % target}`),
          {
            lastActivity: new Date().toISOString(),
            overallProgress: (k * 7) % 100
          }
        );
        return hr() - t0;
      });
      if (t != null) updateStudent.push(t);
    }

    // ---- سجل تدقيق ----
    const auditLog = [];
    for (let k = 0; k < 5; k++) {
      const t = await check(`audit@${target}#${k}`, async () => {
        const t0 = hr();
        await addDoc(collection(adminDb, 'auditLogs'), {
          id: `log-${target}-${k}`,
          adminId: 'load-admin',
          adminName: 'Load Test',
          targetStudentId: `STU-2026-${9000 + k}`,
          studentName: 'Load Student',
          actionSource: 'ADMIN',
          changedField: 'loadTest',
          oldValue: '',
          newValue: `checkpoint ${target}`,
          reason: 'load test',
          timestamp: new Date().toISOString()
        });
        return hr() - t0;
      });
      if (t != null) auditLog.push(t);
    }

    // ---- أول snapshot للاشتراك اللحظي (لوحة الأدمن) — المحطة الأخيرة ----
    let listener = null;
    if (target === POINTS[POINTS.length - 1]) {
      const t = await check(
        'listener',
        () =>
          new Promise((resolve, reject) => {
            const t0 = hr();
            const unsub = onSnapshot(
              collection(adminDb, 'students'),
              () => {
                const dt = hr() - t0;
                unsub();
                resolve(dt);
              },
              e => {
                unsub();
                reject(e);
              }
            );
          })
      );
      if (t != null) listener = t;
    }

    const row = {
      students: target,
      seedTotalMs: typeof seedMs === 'number' ? round(seedMs) : null,
      seedWritesPerSec: seedRate,
      readAll: readAll.length ? stats(readAll) : null,
      emailQuery: emailQuery.length ? stats(emailQuery) : null,
      getById: getById.length ? stats(getById) : null,
      regTx: regTx.length ? stats(regTx) : null,
      updateStudent: updateStudent.length ? stats(updateStudent) : null,
      auditLog: auditLog.length ? stats(auditLog) : null,
      listenerFirstMs: listener != null ? round(listener) : null,
      rssMb: Math.round(process.memoryUsage().rss / 1048576)
    };
    rows.push(row);

    const line = [
      `── ${target} طالب ─────────────────────────`,
      `seed (دفعات ${BATCH}):       ${row.seedTotalMs}ms (${row.seedWritesPerSec ?? '—'} كتابة/ث)`,
      `readAll (لوحة الأدمن):      ${row.readAll ? fmt(row.readAll) : '—'}`,
      `emailQuery (بحث الإيميل):   ${row.emailQuery ? fmt(row.emailQuery) : '—'}`,
      `getById (ملف طالب):         ${row.getById ? fmt(row.getById) : '—'}`,
      `regTx (تسجيل + كود):        ${row.regTx ? fmt(row.regTx) : '—'}`,
      `updateStudent (حفظ إعدادات):${row.updateStudent ? fmt(row.updateStudent) : '—'}`,
      `auditLog (سجل تدقيق):       ${row.auditLog ? fmt(row.auditLog) : '—'}`,
      row.listenerFirstMs != null
        ? `listener أول snapshot:       ${row.listenerFirstMs}ms`
        : null,
      `ذاكرة السكربت RSS:         ${row.rssMb}MB`
    ]
      .filter(Boolean)
      .join('\n');
    console.log(`\n${line}`);
  }

  // حجم الـ payload بتاع لوحة الأدمن على 2000 طالب
  const snap = await getDocs(collection(adminDb, 'students'));
  let bytes = 0;
  snap.forEach(d => {
    bytes += JSON.stringify(d.data()).length;
  });
  const payloadKb = round(bytes / 1024);
  console.log(`\nحجم بيانات لوحة الأدمن @2000: ${payloadKb} KB (JSON تقريبى)`);

  const totalSec = Math.round((Date.now() - startedAt) / 1000);
  console.log(`\nإجمالي زمن الاختبار: ${totalSec}ث`);
  if (errors.length) {
    console.log(`\nأخطاء (${errors.length}):`);
    errors.forEach(e => console.log(`  ✗ ${e}`));
  } else {
    console.log('\n✓ كل العمليات نجحت بدون أي خطأ');
  }

  console.log(
    `LOADTEST_RESULT::${JSON.stringify({
      ok: errors.length === 0,
      errors,
      totalSec,
      payloadKb,
      rows
    })}`
  );

  await env.cleanup();
  if (errors.length) process.exit(1);
}

main().catch(e => {
  console.error('LOADTEST_FATAL::', e);
  process.exit(1);
});

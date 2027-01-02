'use client';

/**
 * تسجيل طالب جديد بكود تفعيل — منقول من `handleRegisterStudent` في `App.tsx`
 * بند بند. كل الخدمات من `src/lib` (نفس اللي Vite بيستخدمها)، مفيش نسخة تانية.
 *
 * ترتيب العمليات: تفرّد الإيميل ← قراءة الكود ← إنشاء حساب Auth ← معاملة واحدة
 * (الطالب + استهلاك الكود) ← ربط staff ← سجل تدقيق.
 */
import { findAcademicStage } from '../../../src/data/academicStages';
import { pathLabelForReport } from '../../../src/data/academicPath';
import { describeDataError, getActivationCode, redeemCodeAndCreateStudent, renewStudentWithCode } from '../../../src/lib/activationService';
import { adminSignOut, deleteCurrentAuthUser, getCurrentIdToken, linkStudentAccount, studentEnsureAccount } from '../../../src/lib/authService';
import { pushAuditLog } from '../../../src/lib/auditService';
import { track } from '../../../src/lib/analytics';
import { initialsAvatar } from '../../../src/lib/avatar';
import { currentDeviceInfo } from '../../../src/lib/device';
import { generateStudentCode } from '../../../src/lib/ids';
import { codeExpiry } from '../../../src/lib/plans';
import { findStudentByEmail } from '../../../src/lib/studentsService';
import { createTrialStudent } from '../../../src/lib/activationService';
import { DAY_MS, TRIAL_DAYS } from '../../../src/lib/plans';
import { captchaMessage, verifyCaptcha } from '../../../src/lib/recaptcha';
import { clampDailyHours } from '../../../src/lib/studyHours';
import type { RegistrationPayload } from '../../../src/components/auth/RegistrationWizard';
import type { AcademicPath, AuditLog, Gender, GeneratedActivationCode, Student, SubscriptionPlan } from '../../../src/types';

export interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
  activationCode: string;
  stage?: string;
  academicPath?: AcademicPath;
  preferredDailyHours?: number;
  gender?: Gender;
  phoneNumber?: string;
}

export type RegisterResult = { success: boolean; error?: string };

export const registerStudent = async (data: RegisterInput): Promise<RegisterResult> => {
  const cleanCode = data.activationCode.trim().toUpperCase();

  // (٢) فحص تفرّد الإيميل **مسموح يفشل**: الزائر مش قادر يقرا قايمة الطلاب،
  // والقواعد بترفض القراءة. لو عالجنا الرفض ده كخطأ، التسجيل الذاتي يقف خالص.
  // التفرّد بيتفرض في Firebase Auth (email-already-in-use) وفي المعاملة.
  const byEmail = await findStudentByEmail(data.email);
  if (!byEmail.ok) {
    const code = byEmail.error || 'unknown';
    if (code !== 'permission-denied' && code !== 'unauthenticated') {
      return { success: false, error: describeDataError(code, true) };
    }
  } else if (byEmail.student) {
    return { success: false, error: '❌ البريد الإلكتروني ده مسجّل بالفعل. جرّب تسجيل الدخول.' };
  }

  const codeResult = await getActivationCode(cleanCode);
  if (!codeResult.ok) {
    // فرق بين «الكود مش موجود» و«مشكلة صلاحيات/شبكة» — الرسالة الغلط بتضلّل الطالب
    if (codeResult.error === 'permission-denied' || codeResult.error === 'unavailable') {
      return { success: false, error: describeDataError(codeResult.error, true) };
    }
    return { success: false, error: '❌ كود التفعيل غير موجود. تأكد من الكود أو تواصل معنا.' };
  }

  const matchedCode: GeneratedActivationCode | null = codeResult.data || null;
  let plan: SubscriptionPlan = 'Pro';
  let durationMonths = 6;
  let durationDays: number | undefined;
  let maxDevices = 3;

  if (matchedCode) {
    // (٣) حالات الرفض مختلفة والرسالة لازم تفرق بينها
    if (matchedCode.status === 'Redeemed') {
      return { success: false, error: '❌ هذا الكود تم تفعيله واستخدامه مسبقاً.' };
    }
    if (matchedCode.status === 'Revoked') {
      return { success: false, error: '❌ هذا الكود تم إلغاؤه من قبل الإدارة.' };
    }
    plan = matchedCode.plan;
    durationMonths = matchedCode.durationMonths;
    durationDays = matchedCode.durationDays;
    maxDevices = matchedCode.maxDevices;
  } else if (!cleanCode.startsWith('SSP-') && !cleanCode.includes('2026') && cleanCode.length < 6) {
    return { success: false, error: '❌ كود التفعيل غير صالح. تأكد من الكود أو تواصل معنا.' };
  }

  const account = await studentEnsureAccount(data.email, data.password, true);
  if (!account.ok || !account.uid) {
    return { success: false, error: account.error || '❌ تعذّر إنشاء حساب الدخول.' };
  }

  const newStudentId = generateStudentCode(new Date().getFullYear());
  // (٤) معرّف المستند = uid بتاع Auth، لأن قواعد Firestore بتتحقق بيه إن الطالب
  // بيعدّل ملفه هو. أي معرّف تاني بيكسر الحماية.
  const studentDocId = account.uid;
  const nowIso = new Date().toISOString();
  const expiryDate = codeExpiry(new Date(), durationMonths, durationDays).toISOString();
  const stage = findAcademicStage(data.stage);

  const newStudent: Student = {
    id: studentDocId,
    studentId: newStudentId,
    fullName: data.fullName,
    fullNameAr: data.fullName,
    email: data.email.trim().toLowerCase(),
    phoneNumber: data.phoneNumber?.trim() || '',
    guardianPhoneNumber: '',
    nationalId: '',
    gender: data.gender || 'male',
    isAdmin: false,
    avatarUrl: initialsAvatar(data.fullName),
    academicYear: stage?.labelEn || '3rd Secondary (Thanawya)',
    academicYearAr: stage?.labelAr || 'الصف الثالث الثانوي',
    curriculumStageId: stage?.id || 'sec-3',
    academicPath: data.academicPath,
    preferredDailyHours: clampDailyHours(data.preferredDailyHours),
    studyProfile: null,
    status: 'Active',
    subscriptionPlan: plan,
    registrationDate: nowIso,
    subscriptionExpiryDate: expiryDate,
    lastActivity: nowIso,
    overallProgress: 0,
    notes: `Registered via activation code ${cleanCode}`,
    // (٥) الجهاز الحالي بيتكتب في التسجيل نفسه — حد الأجهزة جاي من الكود
    registeredDevices: [currentDeviceInfo(nowIso)],
    uploadedPdfs: [],
    subjects: [],
    studyPreferences: null,
    generatedPlan: null,
    dailyTasks: [],
    studyPlans: [],
    revisionPlanner: { targetExamDate: '', daysRemaining: 0, rounds: [], weakPoints: [], nextMockExam: '' },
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
        id: `act-${Date.now()}`,
        code: cleanCode,
        plan,
        durationMonths,
        isTrial: !!durationDays,
        activatedAt: nowIso,
        expiresAt: expiryDate,
        status: 'Active',
        paymentReference: `VOUCHER-${cleanCode}`,
        paymentMethod: 'Activation Code'
      }
    ]
  };

  const redeem = await redeemCodeAndCreateStudent({
    code: cleanCode,
    studentId: studentDocId,
    studentData: { ...newStudent, ownerUid: studentDocId },
    assignedStudentId: newStudentId,
    assignedStudentName: data.fullName
  });

  if (!redeem.ok) {
    const message =
      redeem.error === 'code-redeemed'
        ? '❌ هذا الكود تم استخدامه للتوّ على جهاز تاني.'
        : redeem.error === 'code-revoked'
          ? '❌ هذا الكود تم إلغاؤه من قبل الإدارة.'
          : redeem.error === 'code-missing'
            ? '❌ الكود مش موجود في قاعدة البيانات، تأكد منه أو اطلب كود جديد.'
            : describeDataError(redeem.error || 'unknown', true);

    // (١) أهم نقطة في الملف: لو المعاملة فشلت بعد إنشاء الحساب، لازم الحساب
    // يتمسح فورًا لو كان جديد — وإلا بيفضل إيميل محجوز في Auth والطالب مش قادر
    // يسجّل تاني ولا بيدخل. لو الحساب قديم (دخول ناجح) بنكتفي بالخروج.
    if (account.created) {
      await deleteCurrentAuthUser().catch(() => undefined);
    } else {
      await adminSignOut().catch(() => undefined);
    }
    return { success: false, error: message };
  }

  const linked = await linkStudentAccount(account.uid, data.email, studentDocId);
  if (!linked.ok) {
    // الملف اتعمل والكود اتستهلك — ما نرجّعش فشل عشان الطالب ما يحاولش تاني بكود
    // مستهلك. بنسجّل التحذير في سجل التدقيق، والدخول هيتظبط في المحاولة اللي بعدها.
    const warn: AuditLog = {
      id: `log-rolelink-${Date.now()}`,
      adminId: 'SYSTEM-AUTH',
      adminName: 'Registration System',
      targetStudentId: newStudentId,
      studentName: data.fullName,
      actionSource: 'STUDENT',
      changedField: 'staffRoleLink',
      oldValue: 'unlinked',
      newValue: 'link failed',
      reason: `Student document created but staff/{uid} link failed: ${linked.error || 'unknown'}`,
      timestamp: new Date().toISOString()
    };
    void pushAuditLog(warn);
  }

  const log: AuditLog = {
    id: `log-reg-${Date.now()}`,
    adminId: 'SYSTEM-AUTH',
    adminName: 'Registration System',
    targetStudentId: newStudentId,
    studentName: data.fullName,
    actionSource: 'STUDENT',
    changedField: 'accountRegistrationAndCodeActivation',
    oldValue: 'Unregistered',
    newValue: `Registered as ${plan} Student with Code ${cleanCode}`,
    reason: `Student registered and unlocked the plan (${durationMonths} Mo, ${maxDevices} Devices)`,
    timestamp: nowIso
  };
  void pushAuditLog(log);

  return { success: true };
};

/**
 * تسجيل بالمعالج (٤ خطوات) — منقول من `handleRegisterPending`.
 *
 * بيعمل حساب Auth + ملف طالب بتجربة ١٤ يوم على الباقة المختارة. مفيش كود
 * تفعيل هنا: الطالب يقدر يجدد بعدين من `/activation_page`.
 */
export const registerPending = async (p: RegistrationPayload): Promise<RegisterResult> => {
  const cap = await verifyCaptcha('register');
  if (!cap.ok) return { success: false, error: captchaMessage(cap, true) };

  // false = الإيميل المسجّل بالفعل يرجّع رسالة واضحة بدل ما يسجّل الدخول في نص التسجيل
  const account = await studentEnsureAccount(p.email, p.password, true, false);
  if (!account.ok || !account.uid) {
    return { success: false, error: account.error || '❌ تعذّر إنشاء حساب الدخول.' };
  }
  const uid = account.uid;
  const nowIso = new Date().toISOString();
  // التجربة ١٤ يوم من دلوقتي: الانتهاء لازم يبقى في المستقبل، وإلا الباقة بتتحسب
  // منتهية من أول لحظة والطالب بيشوف Free.
  const trialEndIso = new Date(Date.now() + TRIAL_DAYS * DAY_MS).toISOString();
  const stageInfo = findAcademicStage(p.stage);
  const newStudentId = generateStudentCode(new Date().getFullYear());

  const newStudent: Student = {
    id: uid, studentId: newStudentId, ownerUid: uid,
    fullName: p.nameEn, fullNameAr: p.nameAr, fullNameEn: p.nameEn,
    email: p.email, phoneNumber: p.phone, guardianPhoneNumber: '', nationalId: '',
    gender: p.gender, isAdmin: false, avatarUrl: initialsAvatar(p.nameAr),
    academicYear: stageInfo?.labelEn || '3rd Secondary (Thanawya)',
    academicYearAr: stageInfo?.labelAr || 'الصف الثالث الثانوي',
    curriculumStageId: stageInfo?.id || 'sec-3',
    academicPath: p.academicPath,
    preferredDailyHours: clampDailyHours(p.hours),
    studyProfile: null, status: 'Active',
    subscriptionPlan: p.plan, requestedPlan: p.plan, requestedMonths: p.months,
    registrationDate: nowIso, subscriptionExpiryDate: trialEndIso, lastActivity: nowIso,
    overallProgress: 0,
    notes: `Registered with a ${TRIAL_DAYS}-day trial on the chosen plan`,
    registeredDevices: [currentDeviceInfo(nowIso)],
    uploadedPdfs: [], subjects: [], studyPreferences: null, generatedPlan: null,
    dailyTasks: [], studyPlans: [],
    revisionPlanner: { targetExamDate: '', daysRemaining: 0, rounds: [], weakPoints: [], nextMockExam: '' },
    performanceReport: {
      overallScore: 0, studyStreakDays: 0, totalHoursStudied: 0, quizAccuracyPercent: 0,
      averageDailyMinutes: 0, subjectMastery: [], weeklyActivity: []
    },
    activationHistory: [{
      id: `trial-${Date.now()}`, code: 'TRIAL', plan: p.plan, durationMonths: 0,
      durationDays: TRIAL_DAYS, isTrial: true, activatedAt: nowIso, expiresAt: trialEndIso,
      status: 'Active', paymentReference: 'TRIAL', paymentMethod: 'Free Trial'
    }]
  };

  const created = await createTrialStudent(uid, newStudent as unknown as Record<string, unknown>);
  if (!created.ok) {
    const message =
      created.error === 'trial-used'
        ? `الرقم ده أخد تجربة ${TRIAL_DAYS} يوم قبل كده. تقدر تكمّل بكود تفعيل، أو تكلّم الدعم.`
        : describeDataError(created.error || 'unknown', true);
    // التراجع **بعد** إرجاع الرسالة مش قبلها: مسح حساب Auth بيرجّع حدث «مفيش
    // جلسة» بيعيد رسم الشاشة، فلو مسحناه الأول الطالب بيشوف الفورم فاضي من غير سبب.
    const rollback = () => (account.created ? deleteCurrentAuthUser() : adminSignOut());
    setTimeout(() => {
      void rollback().catch(() => undefined);
    }, 0);
    return { success: false, error: message };
  }

  void track('account_created', { plan: p.plan, months: p.months, stage: p.stage });
  void track('trial_started', { plan: p.plan });
  const linked = await linkStudentAccount(uid, p.email, uid);
  if (!linked.ok) {
    void pushAuditLog({
      id: `log-rolelink-${Date.now()}`, adminId: 'SYSTEM-AUTH', adminName: 'Registration System',
      targetStudentId: newStudentId, studentName: p.nameEn, actionSource: 'STUDENT',
      changedField: 'staffRoleLink', oldValue: 'unlinked', newValue: 'link failed',
      reason: `Trial student created but staff/{uid} link failed: ${linked.error || 'unknown'}`,
      timestamp: new Date().toISOString()
    } satisfies AuditLog);
  }

  // إشعار الفريق: نفس نداء Vite، والـroute handler في `app/api/register-notify`.
  // لو فشل، الحساب فاضل شغال — الفشل مش بيرجّع خطأ للطالب (زي Vite بالحرف).
  void (async () => {
    try {
      const token = await getCurrentIdToken();
      await fetch('/api/register-notify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({
          nameAr: p.nameAr,
          nameEn: p.nameEn,
          gender: p.gender,
          phone: p.phone,
          email: p.email,
          stageLabel: stageInfo?.labelAr || p.stage,
          pathLabel: pathLabelForReport(p.academicPath),
          hours: p.hours,
          plan: p.plan,
          months: p.months,
          price: p.price
        })
      });
    } catch {
      /* الإشعار مش حرج */
    }
  })();

  return { success: true };
};

export const renewExistingStudent = async (code: string, student: Student): Promise<RegisterResult> => {
  const result = await renewStudentWithCode({ code: code.trim().toUpperCase(), student });
  if (result.ok) return { success: true };

  switch (result.error) {
    case 'code-redeemed': return { success: false, error: 'الكود مستخدم بالفعل.' };
    case 'code-revoked': return { success: false, error: 'الكود ملغي.' };
    case 'code-missing': return { success: false, error: 'الكود غير موجود.' };
    default: return { success: false, error: describeDataError(result.error || 'unknown', true) };
  }
};

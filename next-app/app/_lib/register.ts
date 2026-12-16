'use client';

/**
 * تسجيل طالب جديد بكود تفعيل — منقول من `handleRegisterStudent` في `App.tsx`
 * بند بند. كل الخدمات من `src/lib` (نفس اللي Vite بيستخدمها)، مفيش نسخة تانية.
 *
 * ترتيب العمليات: تفرّد الإيميل ← قراءة الكود ← إنشاء حساب Auth ← معاملة واحدة
 * (الطالب + استهلاك الكود) ← ربط staff ← سجل تدقيق.
 */
import { findAcademicStage } from '../../../src/data/academicStages';
import { describeDataError, getActivationCode, redeemCodeAndCreateStudent } from '../../../src/lib/activationService';
import { adminSignOut, deleteCurrentAuthUser, linkStudentAccount, studentEnsureAccount } from '../../../src/lib/authService';
import { pushAuditLog } from '../../../src/lib/auditService';
import { initialsAvatar } from '../../../src/lib/avatar';
import { currentDeviceInfo } from '../../../src/lib/device';
import { generateStudentCode } from '../../../src/lib/ids';
import { codeExpiry } from '../../../src/lib/plans';
import { findStudentByEmail } from '../../../src/lib/studentsService';
import { clampDailyHours } from '../../../src/lib/studyHours';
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
        ...(durationDays ? { durationDays, isTrial: true } : {}),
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

import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
// تسجيل مزوّد توكين الإجابات: من غيره مفيش حد يقدر يطلب إجابات بنك.
// الاستيراد ده بيجيب `authService` معاه، فبيبقى في مكان واحد بدل كل ملف.
import './lib/answersAuth';
import { pathLabelForReport } from './data/academicPath';
import { Student, AuditLog, ViewTab, UserRole, GeneratedActivationCode, SubscriptionPlan, Gender, GeneratedPlan, StudyProfile, AcademicPath, ParentAccount } from './types';
import { findAcademicStage } from './data/academicStages';
import { Logo } from './components/brand/Logo';
import { Button } from './components/ui/button';
import { Tab, TabList, tabBadgeClass, bottomTabClass } from './components/ui/tabs';
import { UPDATE_EVENT, applyUpdate } from './lib/pwa';
import { setPackOwner } from './lib/packOwner';
const StudentMonitoring = lazy(() => import('./components/admin/StudentMonitoring').then(m => ({ default: m.StudentMonitoring })));
const StudentDeletionPanel = lazy(() => import('./components/admin/StudentDeletionPanel').then(m => ({ default: m.StudentDeletionPanel })));
const ActivationCodeGenerator = lazy(() => import('./components/admin/ActivationCodeGenerator').then(m => ({ default: m.ActivationCodeGenerator })));
const StudentProfileModal = lazy(() => import('./components/admin/StudentProfileModal').then(m => ({ default: m.StudentProfileModal })));
const AdminEditModal = lazy(() => import('./components/admin/AdminEditModal').then(m => ({ default: m.AdminEditModal })));
const PasswordResetModal = lazy(() => import('./components/admin/PasswordResetModal').then(m => ({ default: m.PasswordResetModal })));
const QuestionsReview = lazy(() => import('./components/admin/QuestionsReview').then(m => ({ default: m.QuestionsReview })));
const MeasurementDashboard = lazy(() => import('./components/admin/MeasurementDashboard').then(m => ({ default: m.MeasurementDashboard })));
const AuditLogViewer = lazy(() => import('./components/admin/AuditLogViewer').then(m => ({ default: m.AuditLogViewer })));
const PaymentRequests = lazy(() => import('./components/admin/PaymentRequests').then(m => ({ default: m.PaymentRequests })));
const StudentSupportMode = lazy(() => import('./components/admin/StudentSupportMode').then(m => ({ default: m.StudentSupportMode })));
// لوحة الطالب بتحمّل محرك الخطة و٢١٦ كتاب منهج، فمش من حقها تكون في نفس
// الملف اللي بيرسم شاشة الدخول. بتتحمّل بعد ما الطالب يدخل بس.
const StudentDashboardView = lazy(() =>
  import('./components/student/StudentDashboardView').then(m => ({ default: m.StudentDashboardView }))
);
import { LoginPage } from './components/auth/LoginPage';
import {
  subscribeStudents,
  subscribeStudentById,
  getStudentById,
  getStudentFromServer,
  fetchStudentsFromServer,
  findStudentByEmail,
  upsertStudent,
  removeStudent,
  verifyDeleted,
  forgetLocalStudent,
  updateStudentPresence,
  type SyncState
} from './lib/studentsService';
import {
  subscribeActivationCodes,
  saveActivationCode,
  renewStudentWithCode,
  revokeActivationCode,
  getActivationCode,
  redeemCodeAndCreateStudent,
  createPendingStudent,
  describeDataError,
  createTrialStudent
} from './lib/activationService';

import { subscribeAuditLogs, pushAuditLog } from './lib/auditService';
import { newAuditLogId } from './lib/ids';
import type { PaymentRequest } from './lib/paymentRequests';
import { subscribeRecentPaymentRequests, decidePaymentRequest } from './lib/paymentRequestsStore';
import { sendActivationCodeEmail } from './lib/adminActivationApi';
import { initAnalytics } from './lib/firebase';
import { track } from './lib/analytics';
import { subscribeHidden } from './lib/questionOverrides';
import type { HiddenByLesson } from './lib/questionIndex';
import { generateStudentCode, generateActivationCodeString } from './lib/ids';
import { initialsAvatar } from './lib/avatar';
import { clampDailyHours } from './lib/studyHours';
import { currentDeviceInfo } from './lib/device';
import { wipeAllAppData } from './lib/wipeService';
import { DAY_MS, TRIAL_DAYS, codeExpiry, codeStatusIssue, planDisplayName } from './lib/plans';
import { cleanActivationCode, cleanPhone } from './lib/registration';
import { parseStudentDeepLink, stripStudentDeepLinkParam, type StudentDeepLink } from './lib/deepLinks';
import { verifyCaptcha, captchaMessage } from './lib/recaptcha';
import { createParentInvite, subscribeParentAccount } from './lib/parentsService';
import { needsParentSetup, PARENT_INVITE_PARAM, type ParentDraft } from './lib/parentAccount';
// شاشات مش كل زائر بيحتاجها (ولي أمر/مدرس/دعوات/تفعيل/أقسام أدمن):
// بتتحمّل عند فتحها بس، مش مع شاشة الدخول. كل استخدام ملفوف بـSuspense
// محلي عشان التحميل ما يعلّقش التطبيق كله على هيكل الصفحة.
const ActivationCodePage = lazy(() => import('./components/student/ActivationCodePage').then(m => ({ default: m.ActivationCodePage })));
const PendingActivationPage = lazy(() => import('./components/student/PendingActivationPage').then(m => ({ default: m.PendingActivationPage })));
const ParentSetupPage = lazy(() => import('./components/parent/ParentSetupPage').then(m => ({ default: m.ParentSetupPage })));
const ParentDashboardView = lazy(() => import('./components/parent/ParentDashboardView').then(m => ({ default: m.ParentDashboardView })));
const ParentInviteRedeemPage = lazy(() => import('./components/parent/ParentInviteRedeemPage').then(m => ({ default: m.ParentInviteRedeemPage })));
const ParentVerifyEmailPage = lazy(() => import('./components/parent/ParentVerifyEmailPage').then(m => ({ default: m.ParentVerifyEmailPage })));
const AdminInvites = lazy(() => import('./components/admin/AdminInvites').then(m => ({ default: m.AdminInvites })));
const AdminInviteAccept = lazy(() => import('./components/auth/AdminInviteAccept').then(m => ({ default: m.AdminInviteAccept })));
const TeacherInvites = lazy(() => import('./components/admin/TeacherInvites').then(m => ({ default: m.TeacherInvites })));
const QuestionChanges = lazy(() => import('./components/admin/QuestionChanges').then(m => ({ default: m.QuestionChanges })));
const TeacherWorkspace = lazy(() => import('./components/teacher/TeacherWorkspace').then(m => ({ default: m.TeacherWorkspace })));
const TeacherInviteAccept = lazy(() => import('./components/teacher/TeacherInviteAccept').then(m => ({ default: m.TeacherInviteAccept })));
/** هيكل تحميل شاشة كاملة (نفس نمط لوحة الطالب) */
const PageFallback = <div className="min-h-screen bg-surface" aria-busy="true" />;
/** هيكل تحميل قسم جوّه لوحة الأدمن (نفس نمط قسم القياس) */
const TabFallback = <div className="min-h-[40vh]" aria-busy="true" />;
import { getTeacherInviteTokenFromUrl } from './lib/teacherInvites';
import { getInviteTokenFromUrl } from './lib/invites';
import { isWizardOpen } from './lib/uiFlags';
import type { RegistrationPayload } from './components/auth/RegistrationWizard';
import {
  watchSession,
  refreshOwnVerification,
  resendOwnVerification,
  adminSignIn,
  adminSignOut,
  sendAdminPasswordReset,
  studentEnsureAccount,
  getCurrentIdToken,
  deleteCurrentAuthUser,
  studentSignIn,
  linkStudentAccount,
  setStudentAdminRole,
  isAdminRole,
  type AppSession
} from './lib/authService';
import { 
  Users, 
  CreditCard,
  BarChart3,
  ListChecks,
  FileCheck2, 
  KeyRound, 
  Globe, 
  LogOut,
  ShieldCheck,
  Home,
  UserX,
  Cloud,
  CloudOff,
  GraduationCap,
  History,
  Pencil
} from 'lucide-react';

/* ============================================================
   حفظ موضع الصفحة والتبويب عبر الريفريش
   sessionStorage بيتمسح لوحة المتصفح نفسها، فالتطبيق بيرجع
   لنفس الحتة (تبويب + موضع تمرير) بعد الفريش بس، مش بعد إغلاق التبويب.
   ============================================================ */
const UI_STATE_KEY = 'ssp_ui_state';
type SavedUiState = { tab: ViewTab; y: number };
const readSavedUiState = (): SavedUiState | null => {
  try {
    const raw = sessionStorage.getItem(UI_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedUiState;
    return parsed && typeof parsed.tab === 'string' && typeof parsed.y === 'number' ? parsed : null;
  } catch {
    return null;
  }
};

export const App: React.FC = () => {
  // Global App & Language State
  const [isArabic, setIsArabic] = useState<boolean>(true);

  /* ---------- Authentication (Firebase Auth, no passwords in code) ---------- */
  const [session, setSession] = useState<AppSession | null>(null);
  // هوية الأدمن الفعلي (من جلسة Firebase) تتسجّل في سجل التدقيق
  const adminId = session?.uid || 'UNKNOWN-ADMIN';
  const adminName = session?.displayName || session?.email || 'Admin';
  const [authReady, setAuthReady] = useState(false);

  const isAuthenticated = isAdminRole(session?.role);
  const adminEmail = session?.email || '';
  const [currentRole, setCurrentRole] = useState<UserRole>('STUDENT');

  const isSuperAdmin = session?.role === 'SUPER_ADMIN';
  // لوحة الإدارة بتتفتح بالأدوار القادمة من السيرفر فقط (مش من localStorage)
  const canSeeAdminPanel = isAdminRole(session?.role);

  // Active View Tab: Defaults to 'login' if not authenticated as admin
  // لينك دعوة ولي الأمر بيفتح صفحة المتابعة على طول، والكود جواه
  const parentInviteCode = (() => {
    try {
      const code = new URLSearchParams(window.location.search).get(PARENT_INVITE_PARAM);
      return code ? code.trim() : null;
    } catch {
      return null;
    }
  })();
  const [activeTab, setActiveTab] = useState<ViewTab>(parentInviteCode ? 'parent_redeem' : 'login');
  const activeTabRef = useRef<ViewTab>('login');
  const [studentDocLoaded, setStudentDocLoaded] = useState(false);
  // آخر تبويب وموضع تمرير قبل الريفريش (بيتقرا مرة واحدة عند التركيب)
  const savedUiRef = useRef<SavedUiState | null | undefined>(undefined);
  if (savedUiRef.current === undefined) savedUiRef.current = readSavedUiState();
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  /* ============================================================
     DATA LAYER, Firestore is the ONLY source of truth.
     مفيش أي نسخة محلية بتتخلط مع السيرفر: كل الأجهزة تشوف نفس البيانات.
     ============================================================ */
  const [students, setStudents] = useState<Student[]>([]);
  const [studentsLoaded, setStudentsLoaded] = useState(false);
  const [sync, setSync] = useState<SyncState>({ status: 'connecting' });
  const cloudConnected = sync.status === 'online';

  // Currently logged-in student session (resolved from the shared DB)
  const [currentStudent, setCurrentStudent] = useState<Student | null>(null);
  /** حساب ولي الأمر لما الجلسة تكون دور PARENT */
  const [parentProfile, setParentProfile] = useState<ParentAccount | null>(null);
  // بعد ما ولي الأمر يتسجل، شاشة «تم التسجيل بنجاح» لازم تفضل معروضة لحد ما
  // الطالب يدوس «تمام» — فالبوابة بتقفل بالعلم ده، مش بتحديث الملف وحده.
  const [parentSetupComplete, setParentSetupComplete] = useState(false);
  const [pendingEmailSent, setPendingEmailSent] = useState<boolean | null>(null);
  /** كود جاهز لشاشة التفعيل (من متابعة طلب الدفع) */
  const [activationPrefill, setActivationPrefill] = useState('');
  const goToActivation = (code?: string) => {
    setActivationPrefill(code || '');
    setActiveTab('activation_page');
  };

  // رابط إيميل الكود (?tab=activation_page) بيفتح شاشة التفعيل على طول —
  // الطالب مش محتاج يدوّر عليها بعد ما يفتح الموقع من الرسالة.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'activation_page') {
      setActiveTab('activation_page');
    }
  }, []);

  // رابط عميق/اختصار تطبيق (?tab=today|focus|plan|questions): النية
  // بتفضل في ذاكرة الصفحة بس لحد ما لوحة الطالب تفتح، فاللي برّه
  // بيدخل ويلاقي نفسه في القسم اللي اختاره. الرابط نفسه ما بيتمسحش
  // قبل التنفيذ (ريفريش على شاشة الدخول ما يضيّعش الاختيار)، وبعده
  // بيتمسح منه tab بس وباقي الباراميترات زي ما هي. قيمة برّه قائمة
  // السماح بتتجاهل، ورابط التفعيل فوق مش منها فمش بيتأثر.
  const [pendingDeepLink, setPendingDeepLink] = useState<StudentDeepLink | null>(() => {
    try {
      return parseStudentDeepLink(window.location.search)?.tab ?? null;
    } catch {
      return null;
    }
  });
  const consumeDeepLink = useCallback(() => {
    setPendingDeepLink(null);
    try {
      const cleaned = stripStudentDeepLinkParam(window.location.search);
      if (cleaned !== window.location.search) {
        window.history.replaceState(
          window.history.state,
          '',
          `${window.location.pathname}${cleaned}${window.location.hash}`
        );
      }
    } catch {
      /* الرابط ما اتنضّفش: القيمة صالحة أصلًا فمفيش ضرر */
    }
  }, []);
  // الاختصارات للطالب بس: جلسة ولي أمر/مدرس/إدارة بتقفل النية
  // وبتنضّف الرابط بدل ما تفضل معلّقة للي يدخل بعدها على نفس الجهاز.
  useEffect(() => {
    if (!pendingDeepLink || !session) return;
    if (session.role === 'PARENT' || session.role === 'TEACHER' || isAdminRole(session.role)) {
      consumeDeepLink();
    }
  }, [pendingDeepLink, session, consumeDeepLink]);

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [activationCodes, setActivationCodes] = useState<GeneratedActivationCode[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);

  // Real-time data from the shared database — للأدمن فقط
  // (قواعد الأمان بتمنع الطالب من قراءة كل الطلاب؛ هو عنده اشتراك على مستنده)
  useEffect(() => {
    initAnalytics();

    if (!isAdminRole(session?.role)) {
      setStudents([]);
      setStudentsLoaded(true);
      return;
    }

    const unsubscribeStudents = subscribeStudents(
      (list, meta) => {
        setStudents(list);
        setStudentsLoaded(true);
        if (meta.fromCache) setSync(prev => ({ ...prev, status: 'connecting' }));
      },
      state => {
        setSync(state);
        if (state.error) setDataError(state.error);
        if (state.status === 'online') setDataError(null);
      }
    );

    // Audit trail (best effort, needs rules to allow reads)
    const unsubscribeAudit = subscribeAuditLogs(
      logs => setAuditLogs(logs),
      error => console.warn('[firebase] audit listener', error)
    );

    // Activation codes (shared, so a code generated here works on any device)
    const unsubscribeCodes = subscribeActivationCodes(
      codes => setActivationCodes(codes),
      error => console.warn('[firebase] codes listener', error)
    );

    // طلبات الاشتراك (إثبات التحويل) — للأدمن، حيّة زي سجل التدقيق
    const unsubscribePaymentRequests = subscribeRecentPaymentRequests(
      60,
      rows => setPaymentRequests(rows),
      error => console.warn('[firebase] payment requests listener', error)
    );

    return () => {
      unsubscribeStudents();
      unsubscribeAudit();
      unsubscribeCodes();
      unsubscribePaymentRequests();
    };
  }, [session?.uid, session?.role]);

  // ---------- Firebase Auth session ----------
  // ملكية حزمة الأوفلاين: الـservice worker لازم يعرف uid صاحب الجلسة
  // عشان ما يرجّعش نسخة حد تاني (والنسخة فيها إجابات). من غير UID
  // (زائر أو بعد الخروج) الـworker مش بيرجّع أي نسخة فيها إجابات.
  useEffect(() => {
    setPackOwner(session?.uid ?? null);
  }, [session?.uid]);

  useEffect(() => {
    const unsubscribe = watchSession(next => {
      setSession(next);
      setAuthReady(true);

      if (!next) {
        // مفيش جلسة ⇒ نرجع صفحة الدخول (إلا لو صفحة التفعيل مفتوحة)
        //
        // ومعالج التسجيل مفتوح كمان: لما ملف الطالب يفشل في الكتابة، التطبيق
        // بيمسح حساب Auth اللي لسه اتعمل، وده بيطلّع حدث «مفيش جلسة» هنا. لو
        // رجّعنا الطالب لصفحة الدخول، المعالج بيتركّب من جديد فرسالة الخطأ
        // بتضيع، وكلمة المرور بتتمسح (المسودة مش بتخزّنها)، فالطالب بيشوف
        // الفورم رجع فاضي من غير أي سبب. نسيب المعالج مكانه يعرض رسالته.
        if (!isWizardOpen()) {
          setActiveTab(prev => (prev === 'activation_page' ? prev : 'login'));
        }
        return;
      }

      // نرجّع آخر تبويب كان مفتوح قبل الريفريش — مع التحقق من الدور
      //
      // ومعالج التسجيل مفتوح: إنشاء حساب Auth في نص التسجيل بيطلّع حدث «فيه
      // جلسة» هنا قبل ما ملف الطالب يتكتب. لو نقلنا الطالب للداشبورد، المعالج
      // بيتشال من الشجرة، ورسالة الخطأ بتضيع وكلمة المرور بتتمسح (المسودة مش
      // بتخزّنها)، فالطالب بيشوف الفورم رجع نص فاضي من غير أي سبب. التسجيل هو
      // اللي بيقرر: نجاح ⇒ هو اللي بينقل، فشل ⇒ هو اللي بيعرض الرسالة.
      if (isWizardOpen()) return;

      const isAdmin = isAdminRole(next.role);
      const isParent = next.role === 'PARENT';
      setActiveTab(prev => {
        if (prev !== 'login') return prev; // المستخدم فتح حاجة بنفسه قبل ما الجلسة ترجع
        const saved = savedUiRef.current?.tab;
        let restored: ViewTab | null = null;
        if (saved && saved !== 'login') {
          if (saved === 'activation_page' || saved === 'student_dashboard' || saved === 'parent_dashboard') {
            restored = saved;
          } else if (saved === 'delete_students') {
            restored = next.role === 'SUPER_ADMIN' ? 'delete_students' : isAdmin ? 'students' : null;
          } else if (isAdmin) {
            restored = saved; // students / code_generator / audit_logs
          }
        }
        if (isParent) return 'parent_dashboard';
        return restored || (isAdmin ? 'students' : 'student_dashboard');
      });
    });
    return () => unsubscribe();
  }, []);

  // استرجاع جلسة الطالب: بعد ما Firebase Auth يرجّع المستخدم بنقرأ ملفه هو بس
  useEffect(() => {
    if (!authReady || currentStudent) return;
    if (isAdminRole(session?.role)) return;

    const studentDocId = session?.studentId || session?.uid || localStorage.getItem('ssp_student_id');
    if (!studentDocId) return;

    setStudentDocLoaded(false);
    return subscribeStudentById(
      studentDocId,
      student => {
        if (student) {
          setCurrentStudent(student);
          localStorage.setItem('ssp_student_id', student.id);
        } else {
          setCurrentStudent(null);
          localStorage.removeItem('ssp_student_id');
        }
        setStudentDocLoaded(true);
      },
      error => {
        console.warn('[students] own-document listener', error);
        setStudentDocLoaded(true);
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, session?.uid]);

  // حساب ولي الأمر: بنقرا مستنده عشان نعرف اسمه (والطلبة المرتبطين بيه)
  useEffect(() => {
    if (session?.role !== 'PARENT') {
      setParentProfile(null);
      return;
    }
    return subscribeParentAccount(
      session.uid,
      parent => setParentProfile(parent),
      error => console.warn('[parents] profile listener', error)
    );
  }, [session?.uid, session?.role]);

  // مزامنة ملف الطالب مع القائمة الحيّة — للأدمن بس (الطالب عنده اشتراك مباشر)
  useEffect(() => {
    if (!currentStudent || !isAdminRole(session?.role)) return;
    const fresh = students.find(s => s.id === currentStudent.id);
    if (fresh && fresh !== currentStudent) setCurrentStudent(fresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students]);

  // Selected Student & Modals State (Super Admin)
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [passwordResetStudent, setPasswordResetStudent] = useState<Student | null>(null);
  const [supportModeStudent, setSupportModeStudent] = useState<Student | null>(null);

  // نحفظ التبويب وموضع التمرير قبل ما الصفحة تقفل (ريفريش/إغلاق)
  useEffect(() => {
    const save = () => {
      try {
        sessionStorage.setItem(
          UI_STATE_KEY,
          JSON.stringify({ tab: activeTabRef.current, y: window.scrollY } satisfies SavedUiState)
        );
      } catch {
        /* غير متفق — نتجاهل */
      }
    };
    window.addEventListener('pagehide', save);
    window.addEventListener('beforeunload', save);
    return () => {
      window.removeEventListener('pagehide', save);
      window.removeEventListener('beforeunload', save);
    };
  }, []);

  // نرجّع موضع التمرير بتاع نفس التبويب بعد الريفريش، ونبتدي من فوق عند أي تبديل
  useEffect(() => {
    const saved = savedUiRef.current;
    const restoreY = saved && saved.tab === activeTab ? saved.y : 0;
    if (restoreY > 0) savedUiRef.current = null; // نستهلكه مرة واحدة
    const tryRestore = () => {
      if (restoreY <= 0) return false;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (maxScroll < restoreY) return false; // المحتوى لسه قصير (البيانات لسه ما وصلتش)
      window.scrollTo(0, restoreY);
      return window.scrollY >= restoreY - 1;
    };

    const raf = requestAnimationFrame(() => {
      if (restoreY <= 0) window.scrollTo(0, 0);
      else tryRestore();
    });

    // Firestore ممكن يتأخر عن الرسم — بنحاول كذا مرة طول ما المحتوى مقصر
    const timers: number[] = [];
    if (restoreY > 0) {
      [450, 1000, 1800].forEach(ms => {
        timers.push(
          window.setTimeout(() => {
            if (window.scrollY < restoreY - 1) tryRestore();
          }, ms)
        );
      });
    }

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(timer => window.clearTimeout(timer));
    };
  }, [activeTab]);

  // Toast Notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Toggle Language & Direction
  const toggleLanguage = () => {
    const nextLang = !isArabic;
    setIsArabic(nextLang);
    document.documentElement.dir = nextLang ? 'rtl' : 'ltr';
    document.documentElement.lang = nextLang ? 'ar' : 'en';
  };

  // Login Success Handler (Guaranteed Super Admin Authorization & Student Access)
  /** دخول السوبر أدمن عبر Firebase Auth */
  const handleAdminAuthSignIn = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    const result = await adminSignIn(email, password, isArabic);
    if (!result.ok || !result.session) {
      return { success: false, error: result.error };
    }
    setSession(result.session);
    setActiveTab('students');
    showToast(
      isArabic
        ? `تم تسجيل الدخول بنجاح! أهلاً ${result.session.displayName || 'بك'} في لوحة الإدارة.`
        : `Signed in successfully. Welcome ${result.session.displayName || ''}!`
    );
    return { success: true };
  };

  /** إعادة تعيين كلمة مرور حساب الإدارة */
  const handleAdminPasswordReset = async (
    email: string
  ): Promise<{ success: boolean; error?: string }> => {
    const result = await sendAdminPasswordReset(email, isArabic);
    return { success: result.ok, error: result.error };
  };

  /**
   * تسجيل دخول الطالب: Firebase Auth (إيميل + كلمة سر) ثم قراءة مستند الطالب
   * من قاعدة البيانات المشتركة. مفيش أي دخول بدون كلمة سر صحيحة.
   */
  const handleStudentSignIn = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    const clean = email.trim().toLowerCase();

    const authResult = await studentSignIn(clean, password, isArabic);
    if (!authResult.ok) {
      return { success: false, error: authResult.error };
    }

    // ولي الأمر بيدخل من نفس الفورم، ودوره بييجي من مستند `parents/{uid}`
    if (authResult.session?.role === 'PARENT') {
      setCurrentRole('PARENT');
      setActiveTab('parent_dashboard');
      showToast(isArabic ? 'أهلاً بك، دي صفحة متابعة ابنك.' : "Welcome, this is your child's follow-up page.");
      return { success: true };
    }

    // ملف الطالب معرّفه = uid بتاعه، فبنقرأه مباشرة (قواعد الأمان بتسمح له بذلك)
    let matched: Student | null = null;
    const docId = authResult.session?.studentId || authResult.session?.uid;
    if (docId) {
      try {
        matched = await getStudentById(docId);
      } catch {
        matched = null;
      }
    }
    // لو الحساب أدمن طالب: نقدر نبحث بالإيميل كمان
    if (!matched && isAdminRole(authResult.session?.role)) {
      const byEmail = await findStudentByEmail(clean).catch(() => ({ ok: false as const }));
      if (byEmail.ok) matched = byEmail.student || null;
    }

    if (!matched) {
      return {
        success: false,
        error: isArabic
          ? '❌ لا يوجد ملف طالب مرتبط بهذا البريد. تواصل مع الدعم لربط حسابك.'
          : '❌ No student profile is linked to this email. Please contact support.'
      };
    }

    const promoted = !!matched.isAdmin || authResult.session?.role === 'STUDENT_ADMIN';
    setCurrentRole(promoted ? 'STUDENT_ADMIN' : 'STUDENT');
    setCurrentStudent(matched);
    localStorage.setItem('ssp_student_id', matched.id);
    setActiveTab('student_dashboard');
    showToast(
      isArabic
        ? `أهلاً بك يا ${matched.fullNameAr || matched.fullName}! تم فتح صفحتك الرئيسية.`
        : `Welcome ${matched.fullName}! Launched your home dashboard.`
    );
    return { success: true };
  };

  // Student Registration Handler: Requires Full Name, Email, Password, Activation Code
  const handleRegisterStudent = async (data: {
    fullName: string;
    email: string;
    password: string;
    activationCode: string;
    stage?: string;
    academicPath?: AcademicPath;
    preferredDailyHours?: number;
    gender?: Gender;
    phoneNumber?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    const cleanCode = cleanActivationCode(data.activationCode);

    // 1) فحص تفرّد الإيميل على ملفات الطلاب — القراءة دي للأدمن فقط.
    //    الزائر (طالب بيسجّل من جهازه) مش بيقدر يقرأ القائمة، فالتحقق بيتأجل
    //    لحساب Firebase Auth (email-already-in-use) وللمعاملة (ملف موجود مسبقاً).
    const byEmail = await findStudentByEmail(data.email);
    if (!byEmail.ok) {
      const code = byEmail.error || 'unknown';
      if (code === 'permission-denied' || code === 'unauthenticated') {
        // تسجيل ذاتي: نكمل — التفرّد هيتفرض في Auth + المعاملة تحت
      } else {
        return {
          success: false,
          error: describeDataError(code, isArabic)
        };
      }
    } else if (byEmail.student) {
      return {
        success: false,
        error: isArabic
          ? '❌ البريد الإلكتروني ده مسجّل بالفعل. جرّب تسجيل الدخول.'
          : '❌ This email is already registered. Try signing in instead.'
      };
    }
    // 2) كود التفعيل: من قاعدة البيانات المشتركة (قراءة واحدة موثوقة)
    const codeResult = await getActivationCode(cleanCode);

    if (!codeResult.ok) {
      // فرق بين «الكود مش موجود» و«مشكلة صلاحيات/شبكة» — عشان الرسالة تبقى صح
      if (codeResult.error === 'permission-denied' || codeResult.error === 'unavailable') {
        return {
          success: false,
          error: describeDataError(codeResult.error, isArabic)
        };
      }
      return {
        success: false,
        error: isArabic
          ? '❌ كود التفعيل غير موجود. تأكد من الكود أو تواصل معنا عبر الإيميل.'
          : '❌ This activation code was not found. Check it or contact support by email.'
      };
    }

    const matchedCode: GeneratedActivationCode | null = codeResult.data || null;

    let plan: SubscriptionPlan = 'Pro';
    let durationMonths = 6;
    let durationDays: number | undefined;
    let maxDevices = 3;

    if (matchedCode) {
      if (matchedCode.status === 'Redeemed') {
        return {
          success: false,
          error: isArabic ? '❌ هذا الكود تم تفعيله واستخدامه مسبقاً.' : 'This activation code has already been redeemed.'
        };
      }
      if (matchedCode.status === 'Revoked') {
        return {
          success: false,
          error: isArabic ? '❌ هذا الكود تم إلغاؤه من قبل الإدارة.' : 'This activation code has been revoked by admin.'
        };
      }
      if (codeStatusIssue(matchedCode.status)) {
        return {
          success: false,
          error: isArabic
            ? '❌ هذا الكود منتهي الصلاحية. اطلب كود جديد على الإيميل.'
            : 'This activation code has expired. Ask for a new code by email.'
        };
      }
      plan = matchedCode.plan;
      durationMonths = matchedCode.durationMonths;
      durationDays = matchedCode.durationDays;
      maxDevices = matchedCode.maxDevices;
    } else if (!cleanCode.startsWith('SSP-') && !cleanCode.includes('2026') && cleanCode.length < 6) {
      return {
        success: false,
        error: isArabic 
          ? '❌ كود التفعيل غير صالح. تأكد من إدخال كود صحيح أو تواصل معنا عبر الإيميل للحصول على كود جديد.' 
          : 'Invalid activation code. Please check or contact support by email.'
      };
    }

    // 3) حساب Firebase Auth حقيقي للطالب (كلمة السر مش بتتخزن في Firestore)
    const account = await studentEnsureAccount(data.email, data.password, isArabic);
    if (!account.ok || !account.uid) {
      return {
        success: false,
        error: account.error || (isArabic ? '❌ تعذّر إنشاء حساب الدخول.' : '❌ Could not create the sign-in account.')
      };
    }

    const newStudentId = generateStudentCode(new Date().getFullYear());
    // معرّف المستند = uid بتاع Auth ⇒ القواعد تقدر تتحقق إن الطالب بيعدّل ملفه هو
    const newStudentInternalId = account.uid;
    const nowIso = new Date().toISOString();
    const expiryDate = codeExpiry(new Date(), durationMonths, durationDays).toISOString();

    const newStudent: Student = {
      id: newStudentInternalId,
      studentId: newStudentId,
      fullName: data.fullName,
      fullNameAr: data.fullName,
      email: data.email.trim().toLowerCase(),
      phoneNumber: cleanPhone(data.phoneNumber || ''),
      guardianPhoneNumber: '',
      nationalId: '',
      gender: data.gender || 'male',
      isAdmin: false,
      avatarUrl: initialsAvatar(data.fullName),
      academicYear: findAcademicStage(data.stage)?.labelEn || '3rd Secondary (Thanawya)',
      academicYearAr: findAcademicStage(data.stage)?.labelAr || 'الصف الثالث الثانوي',
      // السنة اللي اختارها وقت التسجيل — بيبدأ منها المنهج (ويقدر يغيّرها في الإعداد)
      curriculumStageId: findAcademicStage(data.stage)?.id || 'sec-3',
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
      registeredDevices: [currentDeviceInfo(nowIso)],
      uploadedPdfs: [],
      // مفيش مواد/مهام جاهزة — الخطة بتتبني من كتاب الطالب وموعد الامتحان
      subjects: [],
      studyPreferences: null,
      generatedPlan: null,
      dailyTasks: [],
      studyPlans: [],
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
          id: `act-${Date.now()}`,
          code: cleanCode,
          plan: plan,
          durationMonths: durationMonths,
          isTrial: !!durationDays,
          activatedAt: nowIso,
          expiresAt: expiryDate,
          status: 'Active',
          paymentReference: `VOUCHER-${cleanCode}`,
          paymentMethod: 'Activation Code'
        }
      ]
    };

    // 3) الحفظ في قاعدة البيانات: إنشاء الطالب + استهلاك الكود في معاملة واحدة
    const redeem = await redeemCodeAndCreateStudent({
      code: cleanCode,
      studentId: newStudentInternalId,
      studentData: { ...newStudent, ownerUid: newStudentInternalId },
      assignedStudentId: newStudentId,
      assignedStudentName: data.fullName
    });

    if (!redeem.ok) {
      const message =
        redeem.error === 'code-redeemed'
          ? isArabic
            ? '❌ هذا الكود تم استخدامه للتوّ على جهاز تاني.'
            : '❌ This code was just redeemed on another device.'
          : redeem.error === 'code-revoked'
          ? isArabic
            ? '❌ هذا الكود تم إلغاؤه من قبل الإدارة.'
            : '❌ This activation code has been revoked.'
          : redeem.error === 'code-expired'
          ? isArabic
            ? '❌ هذا الكود منتهي الصلاحية. اطلب كود جديد على الإيميل.'
            : '❌ This activation code has expired. Ask for a new code by email.'
          : redeem.error === 'code-missing'
          ? isArabic
            ? '❌ الكود مش موجود في قاعدة البيانات، تأكد منه أو اطلب كود جديد.'
            : '❌ The code is not in the database, check it or request a new one.'
          : describeDataError(redeem.error || 'unknown', isArabic);

      // تنظيف: لو الحساب اتعمل للتو وفشلت أي خطوة بعده نمسحه فوراً
      // (مفيش مشكلة recent-login بعد الإنشاء مباشرة) — وإن كان حساب قديم
      // (الدخول نجح بنفسه) نكتفي بتسجيل الخروج من غير حذف.
      if (account.created) {
        await deleteCurrentAuthUser().catch(() => undefined);
      } else {
        await adminSignOut().catch(() => undefined);
      }
      return { success: false, error: message };
    }

    setStudents(prev => [newStudent, ...prev.filter(st => st.id !== newStudent.id)]);

    // ربط حساب الدخول بالملف (staff/{uid} = STUDENT + studentId)
    const linked = await linkStudentAccount(account.uid, data.email, newStudentInternalId);
    if (!linked.ok) {
      showToast(
        isArabic
          ? '⚠️ الحساب اتسجل بس تعذّر ربط الدور، جرّب تسجيل الدخول تاني.'
          : '⚠️ Account created but the role link failed, try signing in again.'
      );
    }

    // Add immutable audit log entry
    const newAuditLog: AuditLog = {
      id: newAuditLogId('log-reg'),
      adminId: 'SYSTEM-AUTH',
      adminName: 'Registration System',
      targetStudentId: newStudentId,
      studentName: data.fullName,
      actionSource: 'STUDENT',
      changedField: 'accountRegistrationAndCodeActivation',
      oldValue: 'Unregistered',
      newValue: `Registered as ${plan} Student with Code ${cleanCode}`,
      reason: `Student successfully registered account and unlocked study plan (${durationMonths} Mo, ${maxDevices} Devices)`,
      timestamp: nowIso
    };
    setAuditLogs(prev => [newAuditLog, ...prev]);
    await pushAuditLog(newAuditLog);

    // Set active student and switch to student dashboard
    setCurrentStudent(newStudent);
    setCurrentRole('STUDENT');
    localStorage.setItem('ssp_student_id', newStudentInternalId);
    setActiveTab('student_dashboard');

    showToast(
      isArabic
        ? `🎉 أهلاً بك يا ${data.fullName}! تم تفعيل كود (${cleanCode}) وفتح صفحتك الرئيسية بنجاح.`
        : `🎉 Welcome ${data.fullName}! Code (${cleanCode}) redeemed and home page opened.`
    );

    return { success: true };
  };

  /**
   * تسجيل بالمعالج (٤ خطوات): بينشئ حساب Firebase + ملف طالب «مستني كود التفعيل»
   * (باقة Free + activationPending)، ويبعت الإيميل لفريق SSP، وبعدها تظهر صفحة إدخال الكود.
   */
  /**
   * تسجيل بالمعالج (٤ خطوات): بينشئ حساب Firebase + ملف طالب.
   *
   * آخر خطوة بقت الباقة وفيها خانة كود اختيارية (بطلب آدم، ٢٠/١٢/٢٠٢٦):
   *  - معاه كود صالح ⇒ الحساب بيتعمل **مفعّل** على باقة الكود، في نفس المعاملة
   *    اللي بتعلّم الكود Redeemed (القواعد بتتحقق من الاتنين بـgetAfter).
   *  - من غير كود ⇒ تجربة ١٤ يوم على الباقة اللي اختارها.
   *  - كود غلط/مستخدم ⇒ مفيش حساب خالص، ورسالة واضحة، والتجربة تفضل متاحة.
   */
  const handleRegisterPending = async (
    p: RegistrationPayload
  ): Promise<{ success: boolean; error?: string; codeRejected?: boolean }> => {
    const cap = await verifyCaptcha('register');
    if (!cap.ok) return { success: false, error: captchaMessage(cap, isArabic) };

    // ١) الكود (لو اتكتب) بيتحقق منه **قبل** أي حساب: كود غلط ما يسيبش حساب يتيم.
    //    قراءة كود واحد مسموحة من غير تسجيل دخول (القواعد: allow get: if true).
    const cleanCode = cleanActivationCode(p.activationCode || '');
    let codePlan: { plan: SubscriptionPlan; months: number; days?: number; maxDevices: number; expiryIso: string } | null = null;
    if (cleanCode) {
      const codeResult = await getActivationCode(cleanCode);
      if (!codeResult.ok) {
        if (codeResult.error === 'permission-denied' || codeResult.error === 'unavailable') {
          return { success: false, error: describeDataError(codeResult.error, isArabic) };
        }
        return {
          success: false,
          codeRejected: true,
          error: isArabic
            ? `❌ الكود ده مش موجود. راجع الكود، أو كمّل من غير كود بتجربة ${TRIAL_DAYS} يوم.`
            : `❌ This activation code was not found. Check it, or continue on the ${TRIAL_DAYS}-day trial without a code.`
        };
      }
      const matched = codeResult.data as GeneratedActivationCode;
      if (matched.status === 'Redeemed') {
        return {
          success: false,
          codeRejected: true,
          error: isArabic
            ? `❌ الكود ده اتستخدم قبل كده. تقدر تكمّل بتجربة ${TRIAL_DAYS} يوم، أو تطلب كود جديد على الإيميل.`
            : `❌ This code was already used. You can continue on the ${TRIAL_DAYS}-day trial, or ask for a new code by email.`
        };
      }
      if (matched.status === 'Revoked') {
        return {
          success: false,
          codeRejected: true,
          error: isArabic
            ? `❌ الكود ده ملغي من الإدارة. تقدر تكمّل بتجربة ${TRIAL_DAYS} يوم، أو تطلب كود جديد على الإيميل.`
            : `❌ This code was revoked by admin. You can continue on the ${TRIAL_DAYS}-day trial, or ask for a new code by email.`
        };
      }
      if (codeStatusIssue(matched.status)) {
        return {
          success: false,
          codeRejected: true,
          error: isArabic
            ? `❌ الكود ده منتهي الصلاحية. تقدر تكمّل بتجربة ${TRIAL_DAYS} يوم، أو تطلب كود جديد على الإيميل.`
            : `❌ This code has expired. You can continue on the ${TRIAL_DAYS}-day trial, or ask for a new code by email.`
        };
      }
      const codeMonths = Number(matched.durationMonths) || 0;
      codePlan = {
        plan: matched.plan,
        months: codeMonths,
        days: matched.durationDays,
        maxDevices: Number(matched.maxDevices) || 1,
        expiryIso: codeExpiry(new Date(), codeMonths, matched.durationDays).toISOString()
      };
    }

    // false: الإيميل المسجّل بالفعل يرجّع رسالة واضحة بدل ما يسجّل الدخول في نص التسجيل
    const account = await studentEnsureAccount(p.email, p.password, isArabic, false);
    if (!account.ok || !account.uid) {
      return { success: false, error: account.error || (isArabic ? '❌ تعذّر إنشاء حساب الدخول.' : '❌ Could not create the sign-in account.') };
    }
    const uid = account.uid;
    const nowIso = new Date().toISOString();
    // التجربة ١٤ يوم من دلوقتي: تاريخ الانتهاء لازم يبقى في المستقبل، وإلا الباقة
    // بتتحسب منتهية من أول لحظة والطالب بيشوف Free في الداشبورد وإعداداته Basic.
    const trialEndIso = new Date(Date.now() + TRIAL_DAYS * DAY_MS).toISOString();
    // باقة الكود هي اللي بتتطبّق لو الطالب كتب كود: القواعد بتشترط إن
    // subscriptionPlan يساوي باقة الكود اللي بيتعلّم Redeemed في نفس العملية.
    const plan: SubscriptionPlan = codePlan ? codePlan.plan : p.plan;
    const months = codePlan ? codePlan.months : p.months;
    const expiryIso = codePlan ? codePlan.expiryIso : trialEndIso;
    const stageInfo = findAcademicStage(p.stage);
    const newStudentId = generateStudentCode(new Date().getFullYear());

    const newStudent: Student = {
      id: uid,
      studentId: newStudentId,
      ownerUid: uid,
      fullName: p.nameEn,
      fullNameAr: p.nameAr,
      fullNameEn: p.nameEn,
      email: p.email,
      phoneNumber: p.phone,
      guardianPhoneNumber: '',
      nationalId: '',
      gender: p.gender,
      isAdmin: false,
      avatarUrl: initialsAvatar(p.nameAr),
      academicYear: stageInfo?.labelEn || '3rd Secondary (Thanawya)',
      academicYearAr: stageInfo?.labelAr || 'الصف الثالث الثانوي',
      curriculumStageId: stageInfo?.id || 'sec-3',
      academicPath: p.academicPath,
      preferredDailyHours: clampDailyHours(p.hours),
      studyProfile: null,
      status: 'Active',
      subscriptionPlan: plan,
      requestedPlan: plan,
      requestedMonths: months,
      registrationDate: nowIso,
      subscriptionExpiryDate: expiryIso,
      lastActivity: nowIso,
      overallProgress: 0,
      notes: codePlan ? `Activated with code ${cleanCode}` : `Registered with a ${TRIAL_DAYS}-day trial on the chosen plan`,
      registeredDevices: [currentDeviceInfo(nowIso)],
      uploadedPdfs: [],
      subjects: [],
      studyPreferences: null,
      generatedPlan: null,
      dailyTasks: [],
      studyPlans: [],
      revisionPlanner: { targetExamDate: '', daysRemaining: 0, rounds: [], weakPoints: [], nextMockExam: '' },
      performanceReport: {
        overallScore: 0, studyStreakDays: 0, totalHoursStudied: 0, quizAccuracyPercent: 0,
        averageDailyMinutes: 0, subjectMastery: [], weeklyActivity: []
      },
      activationHistory: [
        codePlan
          ? {
              id: `act-${Date.now()}`,
              code: cleanCode,
              plan,
              durationMonths: codePlan.months,
              isTrial: !!codePlan.days,
              activatedAt: nowIso,
              expiresAt: expiryIso,
              status: 'Active',
              paymentReference: `VOUCHER-${cleanCode}`,
              paymentMethod: 'Activation Code'
            }
          : {
              id: `trial-${Date.now()}`,
              code: 'TRIAL',
              plan,
              durationMonths: 0,
              durationDays: TRIAL_DAYS,
              isTrial: true,
              activatedAt: nowIso,
              expiresAt: trialEndIso,
              status: 'Active',
              paymentReference: 'TRIAL',
              paymentMethod: 'Free Trial'
            }
      ]
    };

    // ٢) الكتابة: بكود ⇒ ملف الطالب + تعليم الكود Redeemed في معاملة واحدة.
    //    من غير كود ⇒ ملف تجربة ١٤ يوم (نفس الشكل اللي القواعد بتقبله).
    const created = codePlan
      ? await redeemCodeAndCreateStudent({
          code: cleanCode,
          studentId: uid,
          studentData: { ...newStudent, ownerUid: uid } as unknown as Record<string, unknown>,
          assignedStudentId: newStudentId,
          assignedStudentName: p.nameEn
        })
      : await createTrialStudent(uid, newStudent as unknown as Record<string, unknown>);
    if (created.ok) {
      void track('account_created', { plan, months, stage: p.stage, viaCode: !!codePlan });
      if (codePlan) void track('plan_created', { plan, months, stage: p.stage });
      else void track('trial_started', { plan });
    }
    if (!created.ok) {
      // الرسالة الأول، والتراجع بعدها: مسح حساب Auth بيرجّع حدث «مفيش جلسة»
      // بيعيد رسم الشاشة، فلو مسحناه قبل ما الطالب يقرأ السبب بيشوف الفورم
      // رجع فاضي من غير أي تفسير (وده اللي كان بيحصل في الإنتاج).
      const message =
        created.error === 'code-redeemed'
          ? isArabic
            ? `❌ الكود ده اتستخدم للتوّ على جهاز تاني. تقدر تكمّل بتجربة ${TRIAL_DAYS} يوم.`
            : `❌ This code was just redeemed on another device. You can continue on the ${TRIAL_DAYS}-day trial.`
          : created.error === 'code-revoked'
          ? isArabic
            ? `❌ الكود ده ملغي من الإدارة. تقدر تكمّل بتجربة ${TRIAL_DAYS} يوم.`
            : `❌ This activation code was revoked. You can continue on the ${TRIAL_DAYS}-day trial.`
          : created.error === 'code-expired'
          ? isArabic
            ? `❌ الكود ده منتهي الصلاحية. تقدر تكمّل بتجربة ${TRIAL_DAYS} يوم.`
            : `❌ This code has expired. You can continue on the ${TRIAL_DAYS}-day trial.`
          : created.error === 'code-missing'
          ? isArabic
            ? `❌ الكود مش موجود في قاعدة البيانات، تأكد منه أو كمّل بتجربة ${TRIAL_DAYS} يوم.`
            : `❌ The code is not in the database. Check it or continue on the ${TRIAL_DAYS}-day trial.`
          : created.error === 'student-exists'
          ? isArabic
            ? '❌ فيه ملف طالب بالإيميل ده بالفعل. جرّب تسجيل الدخول.'
            : '❌ A student profile already exists for this email. Try signing in.'
          : created.error === 'trial-used'
          ? isArabic
            ? `❌ الرقم ده أخد تجربة ${TRIAL_DAYS} يوم قبل كده. تقدر تكمّل بكود تفعيل، أو تكلّم الدعم.`
            : `❌ This phone number already used the ${TRIAL_DAYS}-day trial. Continue with an activation code, or contact support.`
          : describeDataError(created.error || 'unknown', isArabic);
      const rollback = () =>
        account.created ? deleteCurrentAuthUser() : adminSignOut();
      setTimeout(() => {
        void rollback().catch(() => undefined);
      }, 0);
      return { success: false, error: message, codeRejected: !!codePlan };
    }

    const linked = await linkStudentAccount(uid, p.email, uid);
    if (!linked.ok) {
      showToast(isArabic ? '⚠️ الحساب اتسجل بس تعذّر ربط الدور، جرّب تسجيل الدخول تاني.' : '⚠️ Account created but the role link failed، try signing in again.');
    }

    setStudents(prev => [newStudent, ...prev.filter(st => st.id !== uid)]);
    setCurrentStudent(newStudent);
    setCurrentRole('STUDENT');
    localStorage.setItem('ssp_student_id', uid);
    setActiveTab('student_dashboard');

    if (codePlan) {
      // الكود اتفعّل: الطالب دخل على باقته على طول، والسجل بيثبت الكود اللي استخدمه
      showToast(
        isArabic
          ? `🎉 أهلاً يا ${p.nameAr}! الكود اتفعّل وباقتك بقت ${planDisplayName(plan, true)}.`
          : `🎉 Welcome ${p.nameAr}! Your code is activated and your plan is now ${planDisplayName(plan, false)}.`
      );
      const activationLog: AuditLog = {
        id: newAuditLogId('log-reg'),
        adminId: 'SYSTEM-AUTH',
        adminName: 'Registration System',
        targetStudentId: newStudentId,
        studentName: p.nameAr || p.nameEn,
        actionSource: 'STUDENT',
        changedField: 'accountRegistrationAndCodeActivation',
        oldValue: 'Unregistered',
        newValue: `Registered as ${plan} Student with Code ${cleanCode}`,
        reason: `Student registered from the signup wizard and activated code ${cleanCode}`,
        timestamp: nowIso
      };
      setAuditLogs(prev => [activationLog, ...prev]);
      void pushAuditLog(activationLog).catch(() => undefined);
    } else {
      showToast(
        isArabic
          ? `أهلاً يا ${p.nameAr}! تجربتك ${TRIAL_DAYS} يوم بدأت على باقة ${planDisplayName(plan, true)}.`
          : `Welcome ${p.nameAr}! Your ${TRIAL_DAYS}-day trial started on ${planDisplayName(plan, false)}.`
      );
    }

    // إيميل لفريق SSP — للتجربة بس: الطالب اللي دخل بكود متفعّل خلاص، والكود
    // نفسه اتعلّم Redeemed في مكانه. لو الإيميل فشل، الحساب فضل شغال.
    setPendingEmailSent(null);
    if (!codePlan) void (async () => {
      try {
        const token = await getCurrentIdToken();
        const r = await fetch('/api/register-notify', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token || ''}` },
          body: JSON.stringify({
            nameAr: p.nameAr, nameEn: p.nameEn, gender: p.gender, phone: p.phone, email: p.email,
            stageLabel: stageInfo?.labelAr || p.stage,
            pathLabel: pathLabelForReport(p.academicPath),
            hours: p.hours, plan, months, price: p.price
          })
        });
        setPendingEmailSent(r.ok);
      } catch {
        setPendingEmailSent(false);
      }
    })();

    return { success: true };
  };

  // Logout Handler (Locks the dashboard)
  const handleLogout = async () => {
    await adminSignOut();
    setSession(null);
    setCurrentRole('STUDENT');
    localStorage.removeItem('ssp_admin_auth');
    localStorage.removeItem('ssp_admin_email');
    localStorage.removeItem('ssp_role');
    localStorage.removeItem('ssp_student_id');
    localStorage.removeItem('ssp_student_email');
    setCurrentStudent(null);
    setParentProfile(null);
    setActiveTab('login');
    showToast(
      isArabic
        ? 'تم تسجيل الخروج وقفل لوحة الإدارة العليا بنجاح.'
        : 'Logged out and locked the Super Admin session.'
    );
  };

  // Generate Activation Code Handler (Super Admin)
  const handleGenerateCode = async (newCode: GeneratedActivationCode) => {
    const saved = await saveActivationCode(newCode);
    if (!saved.ok) {
      showToast(
        isArabic
          ? `❌ لم يتم حفظ الكود في قاعدة البيانات (${describeDataError(saved.error || 'unknown', isArabic)})، مفيش كود اتعمل.`
          : `❌ The code was not saved (${describeDataError(saved.error || 'unknown', false)}), nothing was created.`
      );
      return;
    }
    setActivationCodes(prev => [newCode, ...prev.filter(c => c.id !== newCode.id)]);

    // Log the creation in Audit Trail
    const newAuditLog: AuditLog = {
      id: newAuditLogId('log-code-gen'),
      adminId: adminId,
      adminName: adminName,
      targetStudentId: newCode.assignedStudentId || 'GENERAL-VOUCHER',
      studentName: newCode.assignedStudentName || 'Unassigned Voucher',
      actionSource: 'ADMIN',
      changedField: 'activationCodeGenerated',
      oldValue: 'None',
      newValue: `Generated Code: ${newCode.code} (${newCode.plan} - ${newCode.durationMonths} Mo)`,
      reason: newCode.notes || 'Super Admin generated new activation voucher code',
      timestamp: new Date().toISOString()
    };

    setAuditLogs(prev => [newAuditLog, ...prev]);
    pushAuditLog(newAuditLog);

    showToast(
      isArabic 
        ? `تم إنشاء كود التفعيل (${newCode.code}) بنجاح وتوثيقه في سجل العمليات!` 
        : `Activation code (${newCode.code}) generated and recorded in audit log!`
    );
  };

  // ---------- طلبات الاشتراك (إثبات التحويل) — الفجوة 3 ----------
  const handleApprovePaymentRequest = async (req: PaymentRequest): Promise<boolean> => {
    try {
      // 1) كود جديد بنفس قواعد مولّد الأكواد (نفس البادئة والسنة والصلاحية)
      const planPrefix = req.plan === 'Elite VIP' || req.plan === 'Elite'
        ? 'ELITE'
        : req.plan.toUpperCase().replace(/\s+/g, '');
      const codeString = generateActivationCodeString(`SSP-${planPrefix}`, new Date().getFullYear());
      const now = new Date();
      const newCode: GeneratedActivationCode = {
        id: codeString,
        code: codeString,
        plan: req.plan as SubscriptionPlan,
        durationMonths: req.months,
        maxDevices: 2,
        status: 'Active',
        createdAt: now.toISOString(),
        expiresAt: codeExpiry(now, req.months).toISOString(),
        assignedStudentId: req.studentId,
        assignedStudentName: req.studentName,
        notes: `Payment request #${req.id.slice(0, 6).toUpperCase()} (${req.priceEgp} EGP)`,
        createdByName: adminName
      };

      const saved = await saveActivationCode(newCode);
      if (!saved.ok) {
        showToast(
          isArabic
            ? `❌ الكود ما اتسجلش (${describeDataError(saved.error || 'unknown', isArabic)}) — الطلب فضل قيد المراجعة.`
            : `❌ Code was not saved (${describeDataError(saved.error || 'unknown', false)}) — the request stays pending.`
        );
        return false;
      }
      setActivationCodes(prev => [newCode, ...prev.filter(c => c.id !== newCode.id)]);

      // 2) إيميل الكود لطالب — السيرفر بيقرأ الكود نفسه من قاعدة البيانات
      let emailed = false;
      const idToken = await getCurrentIdToken();
      if (idToken) {
        const res = await sendActivationCodeEmail(idToken, {
          code: codeString,
          recipientEmail: req.email,
          studentName: req.studentName
        });
        emailed = res.ok;
      }

      // 3) تسجيل القرار على الطلب (pending ← approved + الكود)
      const decided = await decidePaymentRequest(req.id, {
        status: 'approved',
        decidedBy: adminName,
        code: codeString
      });
      if (!decided.ok) {
        showToast(
          isArabic
            ? `⚠️ الكود ${codeString} اتعمل لكن علامة الموافقة على الطلب فشلت (${decided.error}) — حدّث الطلب بإيدك.`
            : `⚠️ Code ${codeString} was created but marking the request failed (${decided.error}) — update it manually.`
        );
        return false;
      }

      // 4) سجل تدقيق زي باقي العمليات
      const log: AuditLog = {
        id: newAuditLogId('log-pay'),
        adminId,
        adminName,
        targetStudentId: req.studentId,
        studentName: req.studentName,
        actionSource: 'ADMIN',
        changedField: 'paymentRequestApproved',
        oldValue: 'pending',
        newValue: `approved → ${codeString} (${req.plan} ${req.months} mo, ${req.priceEgp} EGP)`,
        reason: 'Transfer proof approved',
        timestamp: new Date().toISOString()
      };
      setAuditLogs(prev => [log, ...prev]);
      pushAuditLog(log);

      showToast(
        emailed
          ? isArabic
            ? `✅ تمت الموافقة — الكود ${codeString} وصل لإيميل ${req.email}.`
            : `✅ Approved — code ${codeString} was emailed to ${req.email}.`
          : isArabic
          ? `✅ تمت الموافقة والكود ${codeString} جاهز، لكن الإيميل ما اتبعتش — ابعته بإيدك.`
          : `✅ Approved, code ${codeString} is ready, but the email did not go out — send it manually.`
      );
      return true;
    } catch (error) {
      showToast(
        isArabic
          ? `❌ حصل خطأ أثناء الموافقة (${String(error)}) — الطلب فضل قيد المراجعة.`
          : `❌ Approval failed (${String(error)}) — the request stays pending.`
      );
      return false;
    }
  };

  const handleRejectPaymentRequest = async (req: PaymentRequest, note: string): Promise<boolean> => {
    const decided = await decidePaymentRequest(req.id, {
      status: 'rejected',
      decidedBy: adminName,
      decisionNote: note
    });
    if (!decided.ok) {
      showToast(
        isArabic
          ? `❌ الرفض ما تسجلش (${decided.error}).`
          : `❌ Rejection was not saved (${decided.error}).`
      );
      return false;
    }
    const log: AuditLog = {
      id: newAuditLogId('log-payrej'),
      adminId,
      adminName,
      targetStudentId: req.studentId,
      studentName: req.studentName,
      actionSource: 'ADMIN',
      changedField: 'paymentRequestRejected',
      oldValue: 'pending',
      newValue: 'rejected',
      reason: note,
      timestamp: new Date().toISOString()
    };
    setAuditLogs(prev => [log, ...prev]);
    pushAuditLog(log);
    showToast(isArabic ? 'تم رفض الطلب وتحديث حالته.' : 'Request rejected and updated.');
    return true;
  };

  // Revoke Activation Code Handler
  const handleRevokeCode = async (codeId: string) => {
    const result = await revokeActivationCode(codeId);
    if (!result.ok) {
      showToast(
        isArabic
          ? `❌ تعذّر إلغاء الكود (${describeDataError(result.error || 'unknown', isArabic)})`
          : `❌ Could not revoke the code (${describeDataError(result.error || 'unknown', false)})`
      );
      return;
    }
    setActivationCodes(prev => prev.map(c => c.id === codeId ? { ...c, status: 'Revoked' } : c));
    showToast(isArabic ? 'تم إلغاء تفعيل الكود بنجاح.' : 'Code revoked successfully.');
  };

  // Student Redeemed Code Handler: Immediately transitions to Student Home Page
  /**
   * صفحة ولي الأمر: بيعمل حساب Firebase Auth لولي الأمر ويربطه بملف الطالب.
   * لو الطالب قفل الصفحة في النص، باقته «بطل» زي ما هي والصفحة ترجع له.
   */
  const handleParentSubmit = async (
    draft: ParentDraft
  ): Promise<{ ok: boolean; error?: string; code?: string }> => {
    if (!currentStudent) return { ok: false, error: 'parent-not-elite' };
    const result = await createParentInvite(currentStudent.id, draft);
    if (!result.ok || !result.code) return { ok: false, error: result.error || 'unknown' };
    const code = result.code;
    setCurrentStudent(prev =>
      prev
        ? {
            ...prev,
            parentInvite: {
              code,
              email: draft.email.trim().toLowerCase(),
              nameAr: draft.nameAr.trim(),
              nameEn: draft.nameEn.trim(),
              phone: draft.phone.replace(/[\s-]/g, ''),
              status: 'pending',
              createdAt: new Date().toISOString()
            }
          }
        : prev
    );
    setParentSetupComplete(true);
    return { ok: true, code };
  };

  const handleStudentRedeemCode = async (
    redeemedCodeString: string,
    matchedPlan?: string,
    studentName?: string,
    studentEmail?: string,
    studentPassword?: string
  ): Promise<{ success: boolean; error?: string }> => {
    const cleanCode = cleanActivationCode(redeemedCodeString);
    const nowIso = new Date().toISOString();

    // 1) طالب مسجّل بالفعل: بيرقّي باقته الحالية
    if (currentStudent) {
      // تجديد ذرّي: الخطة والمدة من الكود نفسه + استهلاكه في معاملة واحدة
      const renewed = await renewStudentWithCode({ code: cleanCode, student: currentStudent });
      if (!renewed.ok || !renewed.student) {
        const reason =
          renewed.error === 'code-redeemed'
            ? isArabic ? 'الكود مستخدم بالفعل.' : 'This code was already redeemed.'
            : renewed.error === 'code-revoked'
            ? isArabic ? 'الكود ملغي.' : 'This code was revoked.'
            : renewed.error === 'code-expired'
            ? isArabic ? 'الكود منتهي الصلاحية.' : 'This code has expired.'
            : renewed.error === 'code-missing'
            ? isArabic ? 'الكود غير موجود.' : 'Code not found.'
            : describeDataError(renewed.error || 'unknown', isArabic);
        return { success: false, error: `❌ ${reason}` };
      }
      const updatedStudent = renewed.student;
      setStudents(prev => prev.map(s => (s.id === updatedStudent.id ? updatedStudent : s)));
      setCurrentStudent(updatedStudent);
      setActiveTab('student_dashboard');
      return { success: true };
    }

    // 2) طالب جديد: تسجيل كامل بحساب دخول حقيقي
    if (!studentName?.trim() || !studentEmail?.trim() || !studentPassword) {
      return {
        success: false,
        error: isArabic
          ? 'لتفعيل كود جديد محتاج الاسم والبريد وكلمة المرور (أو سجّل من صفحة الدخول).'
          : 'To redeem a new code you need your name, email and password (or register from the login page).'
      };
    }

    const result = await handleRegisterStudent({
      fullName: studentName.trim(),
      email: studentEmail.trim(),
      password: studentPassword,
      activationCode: cleanCode
    });
    if (!result.success) return result;

    setActivationCodes(prev =>
      prev.map(c =>
        c.code.toUpperCase() === cleanCode ? { ...c, status: 'Redeemed', redeemedAt: nowIso } : c
      )
    );
    return { success: true };
  };

  // Admin Save Modifications with Immutable Audit Log Generation
  const handleSaveStudentModifications = async (
    updatedStudent: Student,
    newLogs: Omit<AuditLog, 'id' | 'timestamp'>[]
  ) => {
    // 1) الحفظ في قاعدة البيانات المشتركة الأول (المصدر الوحيد)
    const saved = await upsertStudent(updatedStudent);
    if (!saved.ok) {
      setDataError(describeDataError(saved.error || 'unknown', isArabic));
      showToast(
        isArabic
          ? `❌ لم يتم حفظ التعديلات (${saved.error})، مفيش أي حاجة اتغيرت.`
          : `❌ Changes were not saved (${saved.error}), nothing was modified.`
      );
      return { success: false, error: saved.error };
    }

    setStudents(prev => prev.map(s => s.id === updatedStudent.id ? updatedStudent : s));
    if (selectedStudent && selectedStudent.id === updatedStudent.id) {
      setSelectedStudent(updatedStudent);
    }
    if (currentStudent && currentStudent.id === updatedStudent.id) {
      setCurrentStudent(updatedStudent);
    }

    const nowIso = new Date().toISOString();
    const finalizedLogs: AuditLog[] = newLogs.map((l) => ({
      ...l,
      id: newAuditLogId('log-gen'),
      timestamp: nowIso
    }));

    setAuditLogs(prev => [...finalizedLogs, ...prev]);
    // 2) سجل التدقيق بيتحفظ على السيرفر كمان (إضافة فقط)
    finalizedLogs.forEach(log => pushAuditLog(log));

    showToast(
      isArabic
        ? `تم تحديث بيانات الطالب وتوثيق ${newLogs.length} سجل في سجل التدقيق الأمني بنجاح!`
        : `Student updated and ${newLogs.length} event(s) committed to the immutable audit trail!`
    );
    return { success: true };
  };

  // Revoke Device Handler
  const handleRevokeDevice = (studentId: string, deviceId: string) => {
    const targetStudent = students.find(s => s.id === studentId);
    if (!targetStudent) return;

    const revokedDevice = targetStudent.registeredDevices.find(d => d.id === deviceId);
    const updatedDevices = targetStudent.registeredDevices.filter(d => d.id !== deviceId);

    const updatedStudent: Student = {
      ...targetStudent,
      registeredDevices: updatedDevices
    };

    setStudents(prev => prev.map(s => s.id === studentId ? updatedStudent : s));
    syncStudentToCloud(updatedStudent);
    if (selectedStudent && selectedStudent.id === studentId) {
      setSelectedStudent(updatedStudent);
    }
    if (currentStudent && currentStudent.id === studentId) {
      setCurrentStudent(updatedStudent);
    }

    const newAuditLog: AuditLog = {
      id: newAuditLogId('log-dev-revoke'),
      adminId: adminId,
      adminName: adminName,
      targetStudentId: targetStudent.studentId,
      studentName: targetStudent.fullName,
      actionSource: 'ADMIN',
      changedField: 'registeredDevices (Revocation)',
      oldValue: `${revokedDevice?.deviceName || 'Device'} (Linked)`,
      newValue: 'Device Revoked & Session Terminated',
      reason: 'Admin revoked unauthorized/inactive device session to enforce device concurrency limit',
      timestamp: new Date().toISOString()
    };

    setAuditLogs(prev => [newAuditLog, ...prev]);

    showToast(
      isArabic
        ? `تم إلغاء ربط الجهاز بنجاح وفصل الجلسة وتوثيق العملية في سجل التدقيق.`
        : `Device session revoked and logged in the immutable audit trail.`
    );
  };

  /* ============================================================
     DELETE STUDENT (Super Admin only) + immutable audit entry
     ============================================================ */
  /** Persist a student document to the shared database */
  const syncStudentToCloud = (student: Student) => {
    upsertStudent(student);
  };

  const handleDeleteStudent = async (student: Student) => {
    // 1) حذف من قاعدة البيانات المشتركة الأول — هو المصدر الوحيد
    const result = await removeStudent(student);
    if (!result.ok) {
      setDataError(
        isArabic
          ? `فشل حذف الطالب: ${result.error}. مفيش أي حاجة اتغيرت.`
          : `Delete failed: ${result.error}. Nothing was changed.`
      );
      showToast(
        isArabic
          ? `❌ ماقدرتش أحذف (${student.fullNameAr || student.fullName}): ${result.error}`
          : `❌ Could not delete (${student.fullName}): ${result.error}`
      );
      return;
    }

    // 2) تأكيد فعلي إن المستند اختفى من السيرفر
    const gone = await verifyDeleted(student.id);
    if (!gone) {
      setDataError(
        isArabic
          ? 'السيرفر لسه بيرجّع الطالب بعد الحذف، راجع قواعد Firestore.'
          : 'The server still returns this student after deletion, check Firestore rules.'
      );
      return;
    }

    // 3) تحديث الواجهة بعد نجاح الحذف
    setStudents(prev => prev.filter(s => s.id !== student.id));

    // 4) تنظيف ذاكرة المتصفح القديمة (نسخ ما قبل الربط بالسحابة)
    forgetLocalStudent(student.id);

    if (currentStudent && currentStudent.id === student.id) {
      setCurrentStudent(null);
      localStorage.removeItem('ssp_student_id');
    }
    setSelectedStudent(null);
    setEditingStudent(null);

    const newAuditLog: AuditLog = {
      id: newAuditLogId('log-del'),
      adminId: adminId,
      adminName: adminName,
      targetStudentId: student.studentId,
      studentName: student.fullName,
      actionSource: 'ADMIN',
      changedField: 'accountDeletion',
      oldValue: `${student.fullNameAr || student.fullName} (${student.email})`,
      newValue: 'Account permanently deleted',
      reason:
        student.notes?.startsWith('[DELETE REASON]')
          ? student.notes.replace('[DELETE REASON]', '').trim()
          : 'Super Admin deleted the student account from the monitoring dashboard',
      timestamp: new Date().toISOString()
    };
    setAuditLogs(prev => [newAuditLog, ...prev]);
    pushAuditLog(newAuditLog);

    setDataError(null);
    showToast(
      isArabic
        ? `تم حذف حساب الطالب (${student.fullNameAr || student.fullName}) نهائياً من السحابة وتوثيق العملية.`
        : `Student (${student.fullName}) permanently deleted from the cloud and logged.`
    );
  };

  /* ============================================================
     تصفير النظام (Super Admin only)، بداية نظيفة
     ============================================================ */
  const handleResetAllData = async () => {
    const report = await wipeAllAppData();

    // بيانات الواجهة تتمسح فوراً — مفيش أي نسخة قديمة بتفضل معروضة
    setStudents([]);
    setActivationCodes([]);
    setAuditLogs([]);
    setStudentsLoaded(true);

    const summary = isArabic
      ? `اتحذف: ${Object.entries(report.deleted)
          .map(([key, value]) => `${key} ${value}`)
          .join(' • ')} • حسابك محفوظ`
      : `Deleted: ${Object.entries(report.deleted)
          .map(([key, value]) => `${key} ${value}`)
          .join(' • ')} • your account kept`;

    showToast(
      report.ok
        ? isArabic
          ? '✅ تم حذف كل البيانات، حسابك لسه شغّال ومحدش غيرك يقدر يدخل.'
          : '✅ All data deleted, your account still works and nobody else can sign in.'
        : isArabic
        ? '⚠️ تم الحذف لكن فيه عناصر فشلت، شوف التفاصيل.'
        : '⚠️ Deletion finished but some items failed, see details.'
    );

    return { ok: report.ok, summary, errors: report.errors };
  };

  /* ============================================================
     DELETE A BOOK FROM A STUDENT (Admin) + audit trail
     ============================================================ */
  /* ============================================================
     PROMOTE / DEMOTE STUDENT TO ADMIN (Super Admin only)
     ============================================================ */
  const handleToggleStudentAdmin = async (student: Student) => {
    const promoting = !student.isAdmin;
    const updated: Student = { ...student, isAdmin: promoting };

    // الدور على السيرفر (staff/{uid}) — القواعد بتعتمد عليه
    const roleSynced = await setStudentAdminRole(student.email, student.id, promoting);
    if (!roleSynced) {
      showToast(
        isArabic
          ? '⚠️ تم تحديث الملف لكن تعذّر تحديث دور الحساب في staff، سجّل دخول تاني للطالب.'
          : '⚠️ Profile updated but the account role in staff was not updated, the student must sign in again.'
      );
    }

    setStudents(prev => prev.map(s => (s.id === student.id ? updated : s)));
    syncStudentToCloud(updated);
    if (selectedStudent && selectedStudent.id === student.id) setSelectedStudent(updated);
    if (currentStudent && currentStudent.id === student.id) {
      setCurrentStudent(updated);
      if (!isAuthenticated) {
        setCurrentRole(promoting ? 'STUDENT_ADMIN' : 'STUDENT');
      }
    }

    const newAuditLog: AuditLog = {
      id: newAuditLogId('log-role'),
      adminId: adminId,
      adminName: adminName,
      targetStudentId: student.studentId,
      studentName: student.fullName,
      actionSource: 'ADMIN',
      changedField: 'role',
      oldValue: student.isAdmin ? 'STUDENT_ADMIN' : 'STUDENT',
      newValue: promoting ? 'STUDENT_ADMIN' : 'STUDENT',
      reason: promoting
        ? 'Super Admin granted admin panel access to this student'
        : 'Super Admin removed admin panel access from this student',
      timestamp: new Date().toISOString()
    };
    setAuditLogs(prev => [newAuditLog, ...prev]);
    if (cloudConnected) pushAuditLog(newAuditLog);

    showToast(
      promoting
        ? (isArabic ? `تم ترقية ${student.fullNameAr} ليصبح أدمن ويمكنه رؤية لوحة الإدارة.` : `${student.fullName} promoted to admin.`)
        : (isArabic ? `تم إلغاء صلاحيات الأدمن من ${student.fullNameAr}.` : `Admin access removed from ${student.fullName}.`)
    );
  };

  /* ============================================================
     STUDENT SELF-SERVICE SETTINGS (name / avatar / phone / stage)
     ============================================================ */
  const handleUpdateStudentProfile = async (updated: Student) => {
    // الحفظ على السيرفر الأول — لو فشل مانقولش للطالب إنه اتحفظ
    const saved = await upsertStudent(updated);
    if (!saved.ok) {
      showToast(
        isArabic
          ? `⚠️ تعذّر حفظ التعديلات: ${describeDataError(saved.error || 'unknown', true)}`
          : `⚠️ Could not save your changes: ${describeDataError(saved.error || 'unknown', false)}`
      );
      return;
    }
    setStudents(prev => prev.map(s => (s.id === updated.id ? updated : s)));
    if (currentStudent && currentStudent.id === updated.id) {
      setCurrentStudent(updated);
    }
  };

  /**
   * حفظ إعداد الطالب + الجدول في خطوة واحدة (ملف واحد، كتابة واحدة).
   * السنة + العادات اليومية + الجدول الكامل الموّزع على المنهج.
   */
  const handleSaveSetup = async (profile: StudyProfile, plan: GeneratedPlan, baseStudent?: Student) => {
    const student = baseStudent || currentStudent;
    if (!student) return;

    const daysRemaining = Math.max(
      0,
      Math.round(
        (new Date(`${plan.examDate}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) /
          (24 * 3600 * 1000)
      )
    );

    const stage = findAcademicStage(profile.stageId);

    const updated: Student = {
      ...student,
      curriculumStageId: profile.stageId,
      academicYear: stage?.labelEn || profile.academicYear,
      academicYearAr: stage?.labelAr || profile.academicYearAr,
      studyProfile: profile,
      generatedPlan: plan,
      studyPreferences: {
        examDate: plan.examDate,
        revisionRounds: plan.revisionRounds,
        dailyMinutes: plan.dailyMinutes,
        daysOff: profile.daysOff,
        stageId: profile.stageId,
        routineNotes: profile.routineNotes,
        subjectIds: profile.subjectIds
      },
      revisionPlanner: {
        targetExamDate: plan.examDate,
        daysRemaining,
        rounds: plan.rounds,
        weakPoints: student.revisionPlanner?.weakPoints || [],
        nextMockExam: plan.sessions.find(s => s.kind === 'mock')?.date || ''
      },
      lastActivity: new Date().toISOString()
    };

    // الحفظ في قاعدة البيانات المشتركة (المصدر الوحيد) قبل تحديث الواجهة
    const saved = await upsertStudent(updated);
    if (!saved.ok) {
      showToast(
        isArabic
          ? `⚠️ تعذّر حفظ الجدول: ${describeDataError(saved.error || 'unknown', true)}`
          : `⚠️ Could not save the schedule: ${describeDataError(saved.error || 'unknown', false)}`
      );
      return;
    }
    // تأكيد فعلي من السيرفر إن الجدول اتحفظ
    const verified = await getStudentFromServer(updated.id);
    if (!verified?.generatedPlan || !verified?.studyProfile) {
      showToast(
        isArabic
          ? '⚠️ السيرفر مارجّعش الجدول بعد الحفظ، جرّب تحديث الصفحة.'
          : '⚠️ The server did not return the schedule after saving, try refreshing.'
      );
    }

    setCurrentStudent(updated);
    setStudents(prev =>
      prev.some(st => st.id === updated.id)
        ? prev.map(st => (st.id === updated.id ? updated : st))
        : prev
    );

    showToast(
      isArabic
        ? 'تم توزيع منهج سنتك على أيامك وبناء الجدول الكامل!'
        : 'Your year’s curriculum was distributed across your days, schedule ready!'
    );
  };

  /** الحفاظ على الواجهة القديمة اللي بتنادي onSavePlan */
  const handleSaveGeneratedPlan = async (plan: GeneratedPlan, baseStudent?: Student) => {
    const student = baseStudent || currentStudent;
    if (!student) return;
    const profile: StudyProfile =
      student.studyProfile || {
        stageId: student.curriculumStageId || 'sec-3',
        academicYear: student.academicYear,
        academicYearAr: student.academicYearAr,
        dailyHours: Math.max(0.5, Math.round((plan.dailyMinutes / 60) * 10) / 10),
        daysOff: student.studyPreferences?.daysOff || [],
        revisionRounds: plan.revisionRounds,
        examDate: plan.examDate,
        subjectIds: student.studyPreferences?.subjectIds || [],
        routineNotes: student.studyPreferences?.routineNotes || '',
        updatedAt: new Date().toISOString()
      };
    await handleSaveSetup(profile, plan, student);
    void track('plan_created', {
      subject: plan.subject,
      hours: Math.round((plan.dailyMinutes / 60) * 10) / 10
    });
  };

  // Password Reset Log Handler
  const handleLogPasswordReset = (studentId: string, studentName: string) => {
    const newAuditLog: AuditLog = {
      id: newAuditLogId('log-pwd-rst'),
      adminId: adminId,
      adminName: adminName,
      targetStudentId: studentId,
      studentName: studentName,
      actionSource: 'ADMIN',
      changedField: 'passwordResetWorkflow',
      oldValue: '—',
      newValue: 'Firebase password-reset email sent',
      reason: 'Admin sent an official password reset email (no password exposed)',
      timestamp: new Date().toISOString()
    };

    setAuditLogs(prev => [newAuditLog, ...prev]);
    pushAuditLog(newAuditLog);

    showToast(
      isArabic
        ? 'تم إرسال رسالة إعادة ضبط كلمة المرور وتوثيق الإجراء في السجل.'
        : 'Password reset email sent and recorded in the audit log.'
    );
  };

  // BOOTSTRAP GATE: بنستنى Firebase Auth يرجّع الجلسة قبل ما نقرر نعرض الدخول
  // (من غير كده الأدمن المسجّل كان هيشوف شاشة الدخول لكل تحميل)
  // الهوكس دي فوق أي return مبكر: أي return قبلها بيخلي React يشوف
  // عدد hooks مختلف بين رسمة ورسمة، وده اللي بيطلع React #310 عند الريفريش
  // لطالب عنده جلسة محفوظة (سبينر الأول، وبعدها الشاشة الكاملة).
  const [updateReady, setUpdateReady] = useState(false);
  // الأسئلة المولّدة اللي الإدارة شالتها — الطالب مش بيشوفها
  const [hiddenQuestions, setHiddenQuestions] = useState<Set<string>>(new Set());
  // نفس الأسئلة مجمّعة لكل درس — بتخلي عدّاد الدرس يتقرا من فهرس البنوك
  const [hiddenByLesson, setHiddenByLesson] = useState<HiddenByLesson>(new Map());

  // أول فتح في يوم تاني — أهم رقم في التطبيق
  useEffect(() => {
    try {
      const FIRST = 'ssp_first_seen_day';
      const today = new Date();
      const key = `${today.getFullYear()}-${`${today.getMonth() + 1}`.padStart(2, '0')}-${`${today.getDate()}`.padStart(2, '0')}`;
      const first = localStorage.getItem(FIRST);
      if (!first) {
        localStorage.setItem(FIRST, key);
        return;
      }
      if (first !== key && localStorage.getItem('ssp_return_d1_sent') !== key) {
        const days = Math.round((new Date(`${key}T00:00:00`).getTime() - new Date(`${first}T00:00:00`).getTime()) / 86400000);
        localStorage.setItem('ssp_return_d1_sent', key);
        void track('return_d1', { days_since: days });
      }
    } catch {
      /* نتجاهل */
    }
  }, []);

  useEffect(() => {
    if (!isAdminRole(session?.role)) return;
    return subscribeHidden((ids, byLesson) => {
      setHiddenQuestions(ids);
      setHiddenByLesson(byLesson);
    });
  }, [session?.role]);

  useEffect(() => {
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener(UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(UPDATE_EVENT, onUpdate);
  }, []);

  // شاشة الدخول مش مستنية التحقق من الجلسة: الزائر الجديد بيشوف الفورم فوراً،
  // المدرس اللي خلّص دعوته بيرجع على /?teacher=1 بجلسة لسه بتترجع.
  const teacherHome = (() => {
    try {
      return new URLSearchParams(window.location.search).get('teacher') === '1';
    } catch {
      return false;
    }
  })();

  // السبينر بيغطي **كل** الحالات لحد ما أول قراءة جلسة تخلص — مش أصحاب
  // `ssp_student_id` بس (الطالب). الأدمن ماعندوش العلامة دي، فكان بيشوف
  // صفحة الدخول نفسها في كل ريفريش لحد ما دوره يتقرا من `staff`، ومع
  // ريفريشات سريعة متتالية القراءة بتقطع فيرجع كطالب فيفضل واقف على الدخول.
  // قراءة الجلسة نفسها محدودة بمهلة في authService، فلو النت مقطوع بيرجع
  // لصفحة الدخول بعد شوية — مش سبينر للأبد.
  if (!authReady) {
    return (
      <div className="min-h-screen bg-surface text-slate-700 flex flex-col items-center justify-center gap-4">
        <Logo variant="main" size="md" isArabic={isArabic} />
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <span className="w-4 h-4 border-2 border-brand-blue border-t-transparent rounded-full animate-spin" />
          <span>
            {isArabic
              ? (teacherHome ? 'بنجهّز شاشتك...' : 'جاري التحقق من الجلسة...')
              : (teacherHome ? 'Opening your screen...' : 'Verifying your session...')}
          </span>
        </div>
      </div>
    );
  }

  // INVITE GATE: لينك دعوة مدرس — المدرس بيعمل حسابه ويختار مادته هنا
  const teacherInviteToken = getTeacherInviteTokenFromUrl();
  if (teacherInviteToken) {
    return (
      <Suspense fallback={PageFallback}>
      <TeacherInviteAccept
        token={teacherInviteToken}
        isArabic={isArabic}
        onAccepted={() => window.location.replace('/?teacher=1')}
      />
      </Suspense>
    );
  }

  // المدرس ليه شاشته هو بس: مفيش لوحة إدارة ومفيش شاشة طالب
  if (session?.role === 'TEACHER') {
    return (
      <Suspense fallback={PageFallback}>
        <TeacherWorkspace isArabic={isArabic} uid={session.uid} onLogout={handleLogout} />
      </Suspense>
    );
  }

  // INVITE GATE: لينك دعوة أدمن — المدعو بيعمل كلمة مروره هنا وحسابه يبقى إدارة عليا
  const inviteToken = getInviteTokenFromUrl();
  if (inviteToken && !session) {
    return (
      <Suspense fallback={PageFallback}>
      <AdminInviteAccept
        token={inviteToken}
        isArabic={isArabic}
        onAccepted={() => window.location.replace('/?admin=1')}
      />
      </Suspense>
    );
  }

  // ROUTE PROTECTION: Admin views require either the Super Admin session or a student promoted to admin
  const isProtectedAdminTab =
    activeTab === 'students' ||
    activeTab === 'code_generator' ||
    activeTab === 'audit_logs' ||
    activeTab === 'payment_requests' ||
    activeTab === 'measurement' ||
    activeTab === 'questions' ||
    activeTab === 'teachers' ||
    activeTab === 'changes' ||
    activeTab === 'question_edit' ||
    activeTab === 'delete_students';

  if (isProtectedAdminTab && !canSeeAdminPanel) {
    return (
      <LoginPage
        isArabic={isArabic}
        activeCodes={activationCodes}
        onStudentSignIn={handleStudentSignIn}
        onAdminAuthSignIn={handleAdminAuthSignIn}
        onAdminPasswordReset={handleAdminPasswordReset}
        onRegisterStudent={handleRegisterStudent}
        onRegisterPending={handleRegisterPending}
        onGoToActivation={goToActivation}
        onGoToParent={() => setActiveTab('parent_redeem')}
        onToggleLanguage={toggleLanguage}
      />
    );
  }

  // حساب اتعمل وبيستنى كود التفعيل: التطبيق مقفول لحد ما يدخل كود صحيح
  if (currentStudent?.activationPending && !canSeeAdminPanel) {
    return (
      <Suspense fallback={PageFallback}>
      <PendingActivationPage
        student={currentStudent}
        isArabic={isArabic}
        emailSent={pendingEmailSent}
        onActivate={code => handleStudentRedeemCode(code)}
        onLogout={handleLogout}
      />
      </Suspense>
    );
  }

  // ولي الأمر بيستخدم كود الدعوة من هنا (قبل أي دخول)
  if (activeTab === 'parent_redeem') {
    return (
      <Suspense fallback={PageFallback}>
      <ParentInviteRedeemPage
        isArabic={isArabic}
        initialCode={parentInviteCode ?? undefined}
        onBack={() => setActiveTab('login')}
        // بعد ما يعمل كلمة مروره بيدخل صفحة المتابعة على طول، مش شاشة تسجيل
        onDone={() => setActiveTab(session?.role === 'PARENT' ? 'parent_dashboard' : 'login')}
      />
      </Suspense>
    );
  }

  // ولي الأمر اللي لسه ما أكدش بريده: مفيش وصول لملف الطالب قبل كده
  if (session?.role === 'PARENT' && session.emailVerified === false) {
    return (
      <Suspense fallback={PageFallback}>
      <ParentVerifyEmailPage
        email={session.email}
        isArabic={isArabic}
        onVerified={() => setSession(prev => (prev ? { ...prev, emailVerified: true } : prev))}
        onLogout={handleLogout}
      />
      </Suspense>
    );
  }

  // متابعة ولي الأمر لباقة «بطل» بس: الصفحة إلزامية وبتفضل ترجع لحد ما تتم.
  // الباقة نفسها مش مربوطة بيها: لو الطالب قفلها، باقته زي ما هي.
  if (
    !canSeeAdminPanel &&
    session?.role !== 'PARENT' &&
    currentStudent &&
    !parentSetupComplete &&
    needsParentSetup(currentStudent)
  ) {
    return (
      <Suspense fallback={PageFallback}>
      <ParentSetupPage
        student={currentStudent}
        isArabic={isArabic}
        onSubmit={handleParentSubmit}
        onLogout={handleLogout}
        onDone={() => {
          setParentSetupComplete(false);
          setActiveTab('student_dashboard');
        }}
      />
      </Suspense>
    );
  }

  // لوحة ولي الأمر: قراءة فقط لملف الطالب المرتبط بالحساب (قواعد Firestore هي الحارس)
  if (activeTab === 'parent_dashboard' && session?.role === 'PARENT') {
    return (
      <Suspense fallback={PageFallback}>
      <ParentDashboardView
        parent={parentProfile}
        student={currentStudent}
        isArabic={isArabic}
        onLogout={handleLogout}
      />
      </Suspense>
    );
  }

  // IF ON LOGIN PAGE:
  if (activeTab === 'login') {
    return (
      <LoginPage
        isArabic={isArabic}
        activeCodes={activationCodes}
        onStudentSignIn={handleStudentSignIn}
        onAdminAuthSignIn={handleAdminAuthSignIn}
        onAdminPasswordReset={handleAdminPasswordReset}
        onRegisterStudent={handleRegisterStudent}
        onRegisterPending={handleRegisterPending}
        onGoToActivation={goToActivation}
        onGoToParent={() => setActiveTab('parent_redeem')}
        onToggleLanguage={toggleLanguage}
      />
    );
  }

  // IF IN STUDENT SUPPORT MODE: Render the dedicated isolated support experience
  if (supportModeStudent) {
    return (
      <Suspense fallback={PageFallback}>
      <StudentSupportMode
        student={supportModeStudent}
        isArabic={isArabic}
        onExitSupportMode={() => setSupportModeStudent(null)}
      />
      </Suspense>
    );
  }

  // IF ON ACTIVATION PAGE:
  if (activeTab === 'activation_page') {
    return (
      <Suspense fallback={PageFallback}>
      <ActivationCodePage
        isArabic={isArabic}
        activeCodes={activationCodes}
        isLoggedIn={!!currentStudent}
        initialCode={activationPrefill}
        onBackToDashboard={() => setActiveTab(currentStudent ? 'student_dashboard' : canSeeAdminPanel ? 'students' : 'login')}
        onActivateSuccess={handleStudentRedeemCode}
      />
      </Suspense>
    );
  }

  // IF ON STUDENT DASHBOARD VIEW (الصفحة الرئيسية للطالب):
  if (activeTab === 'student_dashboard') {
    const activeStudentObj = currentStudent || students[0];
    if (!activeStudentObj) {
      // الجلسة رجعت بس ملف الطالب لسه بيتحمّل — مبنعرضش صفحة دخول كأنه خرج
      if (authReady && session && !isAdminRole(session?.role) && !studentDocLoaded) {
        return (
          <div className="min-h-screen bg-surface flex flex-col items-center justify-center gap-3 text-slate-500">
            <div className="w-10 h-10 rounded-full border-2 border-brand-blue-dark border-t-transparent animate-spin" />
            <p className="text-xs font-semibold">{isArabic ? 'جاري فتح صفحتك…' : 'Opening your page…'}</p>
          </div>
        );
      }
      return (
        <LoginPage
          isArabic={isArabic}
          activeCodes={activationCodes}
          onStudentSignIn={handleStudentSignIn}
          onAdminAuthSignIn={handleAdminAuthSignIn}
          onAdminPasswordReset={handleAdminPasswordReset}
          onRegisterStudent={handleRegisterStudent}
          onRegisterPending={handleRegisterPending}
          onGoToActivation={goToActivation}
          onGoToParent={() => setActiveTab('parent_redeem')}
          onToggleLanguage={toggleLanguage}
        />
      );
    }
    return (
      <Suspense fallback={<div className="min-h-screen bg-surface" aria-busy="true" />}>
      <StudentDashboardView
        key={activeStudentObj.id}
        initialDeepLink={pendingDeepLink}
        onDeepLinkConsumed={consumeDeepLink}
        student={activeStudentObj}
        isArabic={isArabic}
        isAdmin={canSeeAdminPanel}
        onGoToActivation={goToActivation}
        onSwitchToAdmin={() => {
          if (canSeeAdminPanel) {
            setActiveTab('students');
          } else {
            setActiveTab('login');
          }
        }}
        onLogout={async () => {
          if (!isAuthenticated) await adminSignOut();
          setCurrentStudent(null);
          setCurrentRole('STUDENT');
          localStorage.removeItem('ssp_student_id');
          localStorage.removeItem('ssp_role');
          setActiveTab('login');
          showToast(isArabic ? 'تم تسجيل الخروج بنجاح والعودة لصفحة الدخول.' : 'Logged out successfully.');
        }}
        onToggleLanguage={toggleLanguage}
        onPresence={screen => {
          // نبضة حضور للطالب نفسه بس (الأدمن في وضع المعاينة مش بيكتب باسمه)
          if (currentStudent?.id) void updateStudentPresence(currentStudent.id, { screen, at: new Date().toISOString() });
        }}
        onUpdateStudent={handleUpdateStudentProfile}
        onSaveSetup={handleSaveSetup}
        onSavePlan={handleSaveGeneratedPlan}
      />
      </Suspense>
    );
  }

  // DEFAULT: ADMIN DASHBOARD (Super Admin, or student promoted to admin)
  const activeCodesCount = activationCodes.filter(c => c.status === 'Active').length;

  // مصدر واحد لكل أقسام اللوحة: الديسكتوب والموبايل بيقروا نفس القايمة، فمفيش
  // قسم موجود في التصميم وناقص من الشريط (كانت «الأسئلة» و«الإدارة» ناقصين
  // من شريط الديسكتوب).
  type NavItem = {
    key: ViewTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
    tone?: 'default' | 'danger';
  };

  const navItems: NavItem[] = [
    {
      key: 'students',
      label: isArabic ? 'الطلاب' : 'Students',
      icon: <Users aria-hidden="true" className="w-4 h-4" />
    },
    {
      key: 'payment_requests',
      label: isArabic ? 'طلبات الاشتراك' : 'Requests',
      icon: <CreditCard aria-hidden="true" className="w-4 h-4" />,
      count: paymentRequests.filter(r => r.status === 'pending').length
    },
    {
      key: 'code_generator',
      label: isArabic ? 'أكواد التفعيل' : 'Codes',
      icon: <KeyRound aria-hidden="true" className="w-4 h-4" />,
      count: activeCodesCount
    },
    {
      key: 'audit_logs',
      label: isArabic ? 'سجلات التدقيق' : 'Audit Logs',
      icon: <FileCheck2 aria-hidden="true" className="w-4 h-4" />,
      count: auditLogs.length
    },
    {
      key: 'measurement',
      label: isArabic ? 'القياس' : 'Measurement',
      icon: <BarChart3 aria-hidden="true" className="w-4 h-4" />
    },
    {
      key: 'questions',
      label: isArabic ? 'الأسئلة' : 'Questions',
      icon: <ListChecks aria-hidden="true" className="w-4 h-4" />
    },
    {
      key: 'changes',
      label: isArabic ? 'اللي اتغير' : 'Changes',
      icon: <History aria-hidden="true" className="w-4 h-4" />
    },
    ...(isSuperAdmin
      ? [
          {
            key: 'question_edit' as ViewTab,
            label: isArabic ? 'تعديل الأسئلة' : 'Edit questions',
            icon: <Pencil aria-hidden="true" className="w-4 h-4" />
          },
          {
            key: 'teachers' as ViewTab,
            label: isArabic ? 'المدرسين' : 'Teachers',
            icon: <GraduationCap aria-hidden="true" className="w-4 h-4" />
          },
          {
            key: 'admins' as ViewTab,
            label: isArabic ? 'الإدارة' : 'Admins',
            icon: <ShieldCheck aria-hidden="true" className="w-4 h-4" />
          },
          {
            key: 'delete_students' as ViewTab,
            label: isArabic ? 'حذف الطلاب' : 'Delete Students',
            icon: <UserX aria-hidden="true" className="w-4 h-4" />,
            tone: 'danger' as const
          }
        ]
      : [])
  ];

  return (
    <div className="min-h-screen bg-surface text-slate-800 flex flex-col font-sans selection:bg-brand-blue selection:text-white">
      {updateReady && (
        <div className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-3 bg-slate-900 px-3 py-2 text-white">
          <span role="status" className="text-xs font-bold">{isArabic ? 'فيه نسخة جديدة من التطبيق' : 'A new version is ready'}</span>
          <Button variant="secondary" size="sm" onClick={() => void applyUpdate()}>
            {isArabic ? 'حدّث دلوقتي' : 'Update now'}
          </Button>
        </div>
      )}

      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed top-3 sm:top-5 left-1/2 -translate-x-1/2 layer-toast w-[calc(100%-1.5rem)] sm:w-auto sm:max-w-lg bg-emerald-900/95 border border-emerald-400/50 text-emerald-50 px-4 sm:px-6 py-3 rounded-2xl  text-[11px] sm:text-xs font-bold flex items-center gap-2 text-center">
          <ShieldCheck aria-hidden="true" className="w-4 h-4 text-emerald-300 shrink-0" />
          <span role="status" className="min-w-0 break-words">{toastMessage}</span>
        </div>
      )}

      {/* Admin Top Navigation Bar */}
      <header className="bg-slate-50/95 border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3">

          <Logo
            variant="admin-dash"
            size="sm"
            isArabic={isArabic}
            onClick={() => setActiveTab('students')}
          />

          {/* Desktop Navigation Tabs */}
          <TabList
            label={isArabic ? 'أقسام لوحة الإدارة' : 'Admin sections'}
            className="hidden md:inline-flex"
          >
            {navItems.map(item => (
              <Tab
                key={item.key}
                active={activeTab === item.key}
                tone={item.tone}
                onClick={() => setActiveTab(item.key)}
              >
                {item.icon}
                <span>{item.label}</span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className={tabBadgeClass(activeTab === item.key)}>{item.count}</span>
                )}
              </Tab>
            ))}
          </TabList>

          {/* Header Tools: language, WhatsApp, identity & logout */}
          <div className="flex items-center gap-1.5 sm:gap-2.5">

            {/* Firebase connection indicator */}
            <span
              className={`hidden sm:inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-[10px] font-bold border ${
                cloudConnected
                  ? 'bg-emerald-50/60 text-emerald-700 border-emerald-300/40'
                  : 'bg-amber-50/50 text-amber-700 border-amber-300/40'
              }`}
              title={
                cloudConnected
                  ? (isArabic ? `متصل بقاعدة البيانات المشتركة${sync.total !== undefined ? ` (${sync.total} طالب)` : ''}` : `Connected to the shared database${sync.total !== undefined ? ` (${sync.total} students)` : ''}`)
                  : sync.status === 'connecting'
                  ? (isArabic ? 'جاري الاتصال بقاعدة البيانات...' : 'Connecting to the database...')
                  : (isArabic ? 'غير متصل بقاعدة البيانات، البيانات مش هتتزامن' : 'Database offline، data will not sync')
              }
            >
              {cloudConnected ? <Cloud aria-hidden="true" className="w-3.5 h-3.5" /> : <CloudOff className="w-3.5 h-3.5" />}
              {sync.status === 'connecting'
                ? (isArabic ? 'جاري الاتصال...' : 'Connecting...')
                : cloudConnected
                ? (isArabic ? 'مزامنة' : 'Synced')
                : (isArabic ? 'غير متصل' : 'Offline')}
            </span>

            <Button
              variant="secondary"
              size="sm"
              onClick={toggleLanguage}
              title={isArabic ? 'Switch to English' : 'التحويل إلى العربية'}
              className="text-slate-600 hover:text-ink"
            >
              <Globe aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
              <span className="hidden sm:inline">{isArabic ? 'EN' : 'عربي'}</span>
            </Button>

            <div className="flex items-center gap-1.5 sm:gap-2 pl-1.5 rtl:pl-0 rtl:pr-1.5 border-l rtl:border-l-0 rtl:border-r border-slate-200">
              <div className="hidden sm:flex flex-col text-right rtl:text-left text-xs">
                <span className="font-bold text-slate-900 leading-none">
                  {isSuperAdmin ? adminName : (isArabic ? currentStudent?.fullNameAr : currentStudent?.fullName) || 'Student Admin'}
                </span>
                <span className="text-[10px] text-blue-700 font-mono mt-0.5 truncate max-w-[140px]" dir="ltr">
                  {isSuperAdmin ? adminEmail : (isArabic ? 'أدمن طالب' : 'Student Admin')}
                </span>
              </div>
              <div className="w-8 h-8 rounded-xl bg-brand-blue flex items-center justify-center font-bold text-xs text-white ">
                {isSuperAdmin ? 'AS' : (currentStudent?.fullNameAr || currentStudent?.fullName || 'ST').slice(0, 2)}
              </div>

              {/* Back to my student home page */}
              {!isSuperAdmin && (
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => setActiveTab('student_dashboard')}
                  aria-label={isArabic ? 'العودة لصفحتي' : 'Back to my page'}
                  title={isArabic ? 'العودة لصفحتي' : 'Back to my page'}
                >
                  <Home aria-hidden="true" className="w-4 h-4" />
                </Button>
              )}

              <Button
                variant="secondary"
                size="icon"
                onClick={handleLogout}
                aria-label={isArabic ? 'تسجيل الخروج وقفل اللوحة' : 'Lock & Sign Out'}
                title={isArabic ? 'تسجيل الخروج وقفل اللوحة' : 'Lock & Sign Out'}
                className="text-slate-500 hover:bg-red-50 hover:text-red-700"
              >
                <LogOut aria-hidden="true" className="w-4 h-4" />
              </Button>
            </div>

          </div>
        </div>
      </header>

      {/* Main Body Content (padding bottom so the mobile nav never covers content) */}
      <main className="max-w-7xl mx-auto w-full p-3 sm:p-6 lg:p-8 flex-1 space-y-6 pb-24 md:pb-8">

        {/* Data-layer banner: shows exactly why the shared DB is not reachable */}
        {(activeTab === 'students' || activeTab === 'delete_students' || activeTab === 'audit_logs') && !cloudConnected && (
          <div className="rounded-2xl border border-amber-300/40 bg-amber-50/30 p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-amber-700 text-xs font-bold">
              {sync.status === 'connecting' ? <Cloud aria-hidden="true" className="w-4 h-4 animate-pulse" /> : <CloudOff className="w-4 h-4" />}
              {sync.status === 'connecting'
                ? (isArabic ? 'جاري الاتصال بقاعدة البيانات المشتركة...' : 'Connecting to the shared database...')
                : (isArabic ? 'مش متصل بقاعدة البيانات المشتركة' : 'Not connected to the shared database')}
            </div>
            <p className="text-[11px] text-amber-800/90 leading-relaxed">
              {dataError
                ? dataError
                : (isArabic
                    ? 'لو الحالة دي مستمرة: Firebase Console → Firestore → Rules → الصق محتوى firestore.rules → Publish.'
                    : 'If this persists: Firebase Console → Firestore → Rules → paste firestore.rules → Publish.')}
            </p>
            {!studentsLoaded && sync.status !== 'connecting' && (
              <p className="text-[11px] text-slate-500">
                {isArabic
                  ? 'التطبيق مش بيعرض بيانات تجريبية، كل الطلاب اللي هتشوفهم جايين من قاعدة البيانات بس.'
                  : 'No demo data is shown, every student you see comes from the database only.'}
              </p>
            )}
          </div>
        )}

        {activeTab === 'students' && (
          <div className="space-y-3">
          <Suspense fallback={TabFallback}>
          <StudentMonitoring
            students={students}
            isArabic={isArabic}
            canDelete={isSuperAdmin}
            onSelectStudent={(stu: Student) => setSelectedStudent(stu)}
            onEditStudent={(stu: Student) => setEditingStudent(stu)}
            onSupportMode={(stu: Student) => setSupportModeStudent(stu)}
            onDeleteStudent={handleDeleteStudent}
            onToggleStudentAdmin={handleToggleStudentAdmin}
          />
          </Suspense>
          </div>
        )}

        {activeTab === 'admins' && isSuperAdmin && (
          <Suspense fallback={TabFallback}>
            <AdminInvites isArabic={isArabic} adminUid={adminId} adminName={adminName} />
          </Suspense>
        )}

        {activeTab === 'code_generator' && (
          <Suspense fallback={TabFallback}>
          <ActivationCodeGenerator
            isArabic={isArabic}
            adminName={adminName}
            codes={activationCodes}
            students={students}
            onGenerateCode={handleGenerateCode}
            onRevokeCode={handleRevokeCode}
          />
          </Suspense>
        )}

        {activeTab === 'questions' && (
          <Suspense fallback={TabFallback}>
            <QuestionsReview isArabic={isArabic} hidden={hiddenQuestions} hiddenByLesson={hiddenByLesson} />
          </Suspense>
        )}

        {activeTab === 'teachers' && isSuperAdmin && (
          <Suspense fallback={TabFallback}>
            <TeacherInvites isArabic={isArabic} adminUid={adminId} adminName={adminName} />
          </Suspense>
        )}

        {activeTab === 'changes' && (
          <Suspense fallback={TabFallback}>
          <QuestionChanges
            isArabic={isArabic}
            adminUid={adminId}
            adminName={adminName}
            adminRole={session?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'STUDENT_ADMIN'}
          />
          </Suspense>
        )}

        {activeTab === 'question_edit' && isSuperAdmin && (
          <Suspense fallback={TabFallback}>
          <TeacherWorkspace
            isArabic={isArabic}
            uid={adminId}
            displayName={adminName}
            adminMode
            onLogout={() => setActiveTab('students')}
          />
          </Suspense>
        )}

        {activeTab === 'measurement' && (
          <Suspense fallback={<div className="min-h-[40vh]" aria-busy="true" />}>
            <MeasurementDashboard isArabic={isArabic} students={students} />
          </Suspense>
        )}

        {activeTab === 'audit_logs' && (
          <Suspense fallback={TabFallback}>
          <AuditLogViewer
            logs={auditLogs}
            isArabic={isArabic}
          />
          </Suspense>
        )}

        {activeTab === 'payment_requests' && (
          <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">{isArabic ? 'جاري التحميل…' : 'Loading…'}</div>}>
            <PaymentRequests
              isArabic={isArabic}
              requests={paymentRequests}
              onApprove={handleApprovePaymentRequest}
              onReject={handleRejectPaymentRequest}
            />
          </Suspense>
        )}

        {/* View 4: Delete Students (Super Admin only) */}
        {activeTab === 'delete_students' && isSuperAdmin && (
          <Suspense fallback={TabFallback}>
          <StudentDeletionPanel
            students={students}
            isArabic={isArabic}
            cloudConnected={cloudConnected}
            cloudError={dataError}
            onDeleteStudent={handleDeleteStudent}
            onResetAllData={handleResetAllData}
          />
          </Suspense>
        )}

      </main>

      {/* Mobile Bottom Navigation (app-like, thumb friendly) */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line bg-surface-raised px-1.5 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))]"
        aria-label={isArabic ? 'أقسام لوحة الإدارة' : 'Admin sections'}
      >
        <div className="flex items-stretch gap-1 overflow-x-auto">
          {navItems.map(item => (
            <button
              key={item.key}
              onClick={() => setActiveTab(item.key)}
              aria-current={activeTab === item.key ? 'page' : undefined}
              className={bottomTabClass(activeTab === item.key, 'flex-1 min-w-[68px]')}
            >
              {item.icon}
              <span className="max-w-full">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Full 10-Section Student Profile Modal */}
      {selectedStudent && (
        <StudentProfileModal
          student={selectedStudent}
          isOpen={!!selectedStudent}
          isArabic={isArabic}
          onClose={() => setSelectedStudent(null)}
          onEdit={(stu: Student) => {
            setEditingStudent(stu);
            setSelectedStudent(null);
          }}
          onLaunchSupportMode={(stu: Student) => {
            setSupportModeStudent(stu);
            setSelectedStudent(null);
          }}
          onGeneratePasswordReset={(stu: Student) => setPasswordResetStudent(stu)}
          onRevokeDevice={(studentId: string, deviceId: string) => handleRevokeDevice(studentId, deviceId)}
          onDeleteStudent={isSuperAdmin ? handleDeleteStudent : undefined}
          onToggleStudentAdmin={isSuperAdmin ? handleToggleStudentAdmin : undefined}
        />
      )}

      {/* Admin Modification with Justification Note Modal */}
      {editingStudent && (
        <AdminEditModal
          student={editingStudent}
          isOpen={!!editingStudent}
          isArabic={isArabic}
          onClose={() => setEditingStudent(null)}
          onSave={handleSaveStudentModifications}
        />
      )}

      {/* Cryptographic Password Reset Workflow Modal */}
      {passwordResetStudent && (
        <PasswordResetModal
          student={passwordResetStudent}
          isOpen={!!passwordResetStudent}
          isArabic={isArabic}
          onClose={() => setPasswordResetStudent(null)}
          onLogResetAction={handleLogPasswordReset}
        />
      )}

      {/* Footer */}
      <footer className="max-w-7xl mx-auto w-full text-center text-xs text-slate-500 py-5 border-t border-slate-200/80 mb-16 md:mb-0">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-4">
          <p>© 2026 SSP • {isArabic ? 'لوحة التحكم' : 'Control Center'}</p>
          <div className="flex items-center gap-4 text-slate-500">
            <span>{isArabic ? 'الخادم: نشط' : 'Server: Active'}</span>
            <span>{isArabic ? 'حماية: سجل تدقيق مشفر' : 'Security: SHA-256 Audit'}</span>
          </div>
        </div>
      </footer>

    </div>
  );
};

import React, { useState } from 'react';
import { useModalEscape } from '../../lib/useModalEscape';
import { Student, SubscriptionPlan, AccountStatus, AuditLog } from '../../types';
import { 
  X, 
  ShieldAlert, 
  Save, 
  AlertTriangle, 
  CheckCircle2, 
  Info, 
  Lock, 
  KeyRound, 
  ArrowRight,
  ShieldCheck
} from 'lucide-react';

interface AdminEditModalProps {
  student: Student;
  isOpen: boolean;
  isArabic: boolean;
  onClose: () => void;
  /** بيرجع نتيجة الحفظ — لو فشل نعرض الخطأ ونفضل في نفس النافذة */
  onSave: (
    updatedStudent: Student,
    generatedLogs: Omit<AuditLog, 'id' | 'timestamp'>[]
  ) => Promise<{ success: boolean; error?: string }> | { success: boolean; error?: string };
}

export const AdminEditModal: React.FC<AdminEditModalProps> = ({
  student,
  isOpen,
  isArabic,
  onClose,
  onSave
}) => {
  if (!isOpen) return null;

  // Form State
  const [fullNameAr, setFullNameAr] = useState(student.fullNameAr);
  const [fullName, setFullName] = useState(student.fullName);
  const [phoneNumber, setPhoneNumber] = useState(student.phoneNumber);
  const [guardianPhoneNumber, setGuardianPhoneNumber] = useState(student.guardianPhoneNumber);
  const [academicYearAr, setAcademicYearAr] = useState(student.academicYearAr);
  const [status, setStatus] = useState<AccountStatus>(student.status);
  const [subscriptionPlan, setSubscriptionPlan] = useState<SubscriptionPlan>(student.subscriptionPlan);
  const [subscriptionExpiryDate, setSubscriptionExpiryDate] = useState(
    student.subscriptionExpiryDate.split('T')[0]
  );
  const [overallProgress, setOverallProgress] = useState(student.overallProgress);
  const [notes, setNotes] = useState(student.notes || '');
  
  // Mandatory Reason for Audit Log
  const [adminReason, setAdminReason] = useState('');
  const [showConfirmation, setShowConfirmation] = useState(false);
  useModalEscape(true, showConfirmation ? () => setShowConfirmation(false) : onClose);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Compute what actually changed
  const getChanges = () => {
    const changes: { field: string; label: string; oldVal: string; newVal: string }[] = [];

    if (fullNameAr !== student.fullNameAr) {
      changes.push({ field: 'fullNameAr', label: isArabic ? 'الاسم بالعربية' : 'Arabic Name', oldVal: student.fullNameAr, newVal: fullNameAr });
    }
    if (fullName !== student.fullName) {
      changes.push({ field: 'fullName', label: isArabic ? 'الاسم بالإنجليزية' : 'English Name', oldVal: student.fullName, newVal: fullName });
    }
    if (phoneNumber !== student.phoneNumber) {
      changes.push({ field: 'phoneNumber', label: isArabic ? 'رقم هاتف الطالب' : 'Student Phone', oldVal: student.phoneNumber, newVal: phoneNumber });
    }
    if (guardianPhoneNumber !== student.guardianPhoneNumber) {
      changes.push({ field: 'guardianPhoneNumber', label: isArabic ? 'رقم ولي الأمر' : 'Guardian Phone', oldVal: student.guardianPhoneNumber, newVal: guardianPhoneNumber });
    }
    if (status !== student.status) {
      changes.push({ field: 'status', label: isArabic ? 'حالة الحساب' : 'Account Status', oldVal: student.status, newVal: status });
    }
    if (subscriptionPlan !== student.subscriptionPlan) {
      changes.push({ field: 'subscriptionPlan', label: isArabic ? 'خطة الاشتراك' : 'Subscription Plan', oldVal: student.subscriptionPlan, newVal: subscriptionPlan });
    }
    const oldExpiryFormatted = student.subscriptionExpiryDate.split('T')[0];
    if (subscriptionExpiryDate !== oldExpiryFormatted) {
      changes.push({ field: 'subscriptionExpiryDate', label: isArabic ? 'تاريخ انتهاء الاشتراك' : 'Subscription Expiry', oldVal: oldExpiryFormatted, newVal: subscriptionExpiryDate });
    }
    if (overallProgress !== student.overallProgress) {
      changes.push({ field: 'overallProgress', label: isArabic ? 'نسبة التقدم الكلي' : 'Overall Progress', oldVal: `${student.overallProgress}%`, newVal: `${overallProgress}%` });
    }
    if (notes !== (student.notes || '')) {
      changes.push({ field: 'notes', label: isArabic ? 'ملاحظات الإدارة' : 'Admin Notes', oldVal: student.notes || 'None', newVal: notes });
    }

    return changes;
  };

  const handleInitialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const changes = getChanges();
    if (changes.length === 0) {
      setValidationError(isArabic ? 'لم تقم بإجراء أي تغييرات على بيانات الطالب.' : 'No modifications detected.');
      return;
    }

    if (!adminReason.trim() || adminReason.trim().length < 5) {
      setValidationError(
        isArabic 
          ? 'يجب إدخال سبب التعديل بوضوح لتوثيقه في سجل التدقيق غير القابل للتعديل (Audit Log).' 
          : 'Please provide a justification note (min 5 characters) for the immutable audit log.'
      );
      return;
    }

    // Trigger confirmation modal
    setShowConfirmation(true);
  };

  const handleConfirmSave = async () => {
    const changes = getChanges();
    const generatedLogs: Omit<AuditLog, 'id' | 'timestamp'>[] = changes.map(ch => ({
      adminId: 'ADMIN-SUPER-01',
      adminName: 'Super Admin (Security Authority)',
      targetStudentId: student.studentId,
      studentName: student.fullName,
      actionSource: 'ADMIN',
      changedField: ch.field,
      oldValue: ch.oldVal,
      newValue: ch.newVal,
      reason: adminReason.trim()
    }));

    const updatedStudent: Student = {
      ...student,
      fullNameAr,
      fullName,
      phoneNumber,
      guardianPhoneNumber,
      academicYearAr,
      status,
      subscriptionPlan,
      subscriptionExpiryDate: `${subscriptionExpiryDate}T23:59:59Z`,
      overallProgress: Number(overallProgress),
      notes: notes.trim()
    };

    const result = await onSave(updatedStudent, generatedLogs);
    if (!result.success) {
      setShowConfirmation(false);
      return;
    }
    setShowConfirmation(false);
    onClose();
  };

  const changesList = getChanges();

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-50/50 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div className="panel w-full max-w-3xl rounded-3xl border border-slate-200 shadow-md overflow-hidden bg-surface">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30">
              <ShieldCheck aria-hidden="true" className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {isArabic ? 'تعديل بيانات الطالب وصلاحيات الحساب' : 'Edit Student & Academic Parameters'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isArabic ? `الطالب: ${student.fullNameAr} (${student.studentId})` : `Student: ${student.fullName} (${student.studentId})`}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-300 text-slate-500 hover:text-slate-900 transition-colors"
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleInitialSubmit} className="p-6 space-y-5">
          
          {validationError && (
            <div className="p-4 rounded-xl bg-red-50/60 border border-red-300/40 text-red-800 text-xs flex items-start gap-2.5">
              <AlertTriangle aria-hidden="true" className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'الاسم بالكامل (بالعربية)' : 'Full Name (Arabic)'}
              </label>
              <input
                type="text"
                value={fullNameAr}
                onChange={(e) => setFullNameAr(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'الاسم بالكامل (بالإنجليزية)' : 'Full Name (English)'}
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'رقم هاتف الطالب' : 'Student Phone Number'}
              </label>
              <input
                type="text"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm"
                dir="ltr"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'رقم هاتف ولي الأمر' : 'Guardian Phone Number'}
              </label>
              <input
                type="text"
                value={guardianPhoneNumber}
                onChange={(e) => setGuardianPhoneNumber(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm"
                dir="ltr"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'حالة الحساب' : 'Account Status'}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AccountStatus)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm"
              >
                <option value="Active">{isArabic ? 'نشط (Active)' : 'Active'}</option>
                <option value="Suspended">{isArabic ? 'معلّق (Suspended)' : 'Suspended'}</option>
                <option value="Expired">{isArabic ? 'منتهي (Expired)' : 'Expired'}</option>
                <option value="Pending">{isArabic ? 'قيد الانتظار (Pending)' : 'Pending'}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'باقة الاشتراك' : 'Subscription Plan'}
              </label>
              <select
                value={subscriptionPlan}
                onChange={(e) => setSubscriptionPlan(e.target.value as SubscriptionPlan)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm"
              >
                <option value="Free">Free Trial</option>
                <option value="Basic">Basic Plan</option>
                <option value="Pro">Pro Plan</option>
                <option value="Elite VIP">Elite VIP</option>
                <option value="Elite">Elite</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'تاريخ انتهاء الاشتراك' : 'Subscription Expiry Date'}
              </label>
              <input
                type="date"
                value={subscriptionExpiryDate}
                onChange={(e) => setSubscriptionExpiryDate(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                {isArabic ? 'نسبة التقدم الكلي (%)' : 'Overall Progress (%)'}
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={overallProgress}
                onChange={(e) => setOverallProgress(Number(e.target.value))}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              {isArabic ? 'ملاحظات الإدارة' : 'Admin Internal Notes'}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isArabic ? 'ملاحظات خاصة بمتابعة مستوى الطالب...' : 'Internal notes on student pacing...'}
              className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-sm"
            />
          </div>

          {/* Mandatory Audit Reason */}
          <div className="p-4 rounded-2xl bg-amber-50/30 border border-amber-300/30">
            <label className="block text-xs font-bold text-amber-700 mb-1.5 flex items-center gap-1.5">
              <ShieldAlert aria-hidden="true" className="w-4 h-4" />
              <span>{isArabic ? 'سبب التعديل (إلزامي لتوثيق سجل التدقيق Immutable Audit Log)' : 'Reason for Modification (Mandatory for Audit Trail)'}</span>
            </label>
            <input
              type="text"
              required
              value={adminReason}
              onChange={(e) => setAdminReason(e.target.value)}
              placeholder={isArabic ? 'مثال: تمديد الاشتراك لشهر إضافي بناءً على سداد إيصال فودافون كاش' : 'e.g. Extended subscription 1 month upon payment confirmation'}
              className="w-full px-4 py-2 rounded-xl bg-surface border border-amber-300/40 focus:border-amber-400 text-slate-900 text-xs"
            />
          </div>

          {/* Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-300 text-slate-600 transition-colors"
            >
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl text-xs font-bold bg-brand-blue hover:bg-brand-blue-dark text-white transition-colors  flex items-center gap-2"
            >
              <Save aria-hidden="true" className="w-4 h-4" />
              <span>{isArabic ? 'حفظ التعديلات وتوثيق السجل' : 'Save & Log Changes'}</span>
            </button>
          </div>
        </form>

        {/* CONFIRMATION MODAL OVERLAY */}
        {showConfirmation && (
          <div className="fixed inset-0 z-60 bg-slate-50/50 backdrop-blur-md flex items-center justify-center p-4">
            <div className="panel max-w-lg w-full rounded-3xl p-6 border-2 border-amber-300/50 shadow-md space-y-4 bg-slate-50">
              <div className="flex items-center gap-3 text-amber-700">
                <AlertTriangle aria-hidden="true" className="w-8 h-8 shrink-0" />
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    {isArabic ? 'تأكيد اعتماد التعديلات على حساب الطالب' : 'Confirm Student Record Modification'}
                  </h4>
                  <p className="text-xs text-amber-700/80">
                    {isArabic ? 'سيتم تسجيل هذه التعديلات في سجل التدقيق الأمني الدائم.' : 'This modification will be permanently logged in the Immutable Audit Log.'}
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-surface border border-slate-200 space-y-2.5 max-h-56 overflow-y-auto">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">{isArabic ? 'ملخص التغييرات المطلوبة:' : 'Summary of Changes:'}</div>
                {changesList.map((ch, idx) => (
                  <div key={idx} className="text-xs p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="font-semibold text-slate-600">{ch.label}:</span>
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-red-700 line-through">{ch.oldVal}</span>
                      <span>➔</span>
                      <span className="text-emerald-700 font-bold">{ch.newVal}</span>
                    </div>
                  </div>
                ))}
                <div className="pt-2 border-t border-slate-200 text-xs text-slate-500">
                  <span className="font-semibold text-amber-700">{isArabic ? 'سبب التعديل: ' : 'Reason: '}</span>
                  {adminReason}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => setShowConfirmation(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-300 text-slate-600"
                >
                  {isArabic ? 'مراجعة وتعديل' : 'Go Back'}
                </button>
                <button
                  onClick={handleConfirmSave}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-slate-900  flex items-center gap-1.5"
                >
                  <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
                  <span>{isArabic ? 'تأكيد وحفظ الآن' : 'Confirm & Write to Audit'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

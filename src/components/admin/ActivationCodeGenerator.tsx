import React, { useState } from 'react';
import { useModalEscape } from '../../lib/useModalEscape';
import { GeneratedActivationCode, SubscriptionPlan, Student } from '../../types';
import { Button } from '../ui/button';
import { generateActivationCodeString } from '../../lib/ids';
import { TRIAL_DAYS, codeExpiry, planDisplayName } from '../../lib/plans';
import { 
  KeyRound, 
  Plus, 
  Copy, 
  Check, 
  Share2, 
  Search, 
  Filter, 
  Trash2, 
  ShieldCheck, 
  CheckCircle2, 
  Clock, 
  Smartphone, 
  Calendar,
  AlertCircle,
  X
} from 'lucide-react';

interface ActivationCodeGeneratorProps {
  codes: GeneratedActivationCode[];
  students: Student[];
  isArabic: boolean;
  adminName: string;
  onGenerateCode?: (newCode: GeneratedActivationCode) => void;
  onSaveGeneratedCode?: (newCode: GeneratedActivationCode) => Promise<boolean>;
  onRevokeCode: (codeId: string) => void;
}

export const ActivationCodeGenerator: React.FC<ActivationCodeGeneratorProps> = ({
  codes,
  students,
  isArabic,
  adminName,
  onGenerateCode,
  onSaveGeneratedCode,
  onRevokeCode
}) => {
  // Form State
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [savingCode, setSavingCode] = useState(false);
  const canGenerate = !!(onGenerateCode || onSaveGeneratedCode);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan>('Pro');
  const [durationMonths, setDurationMonths] = useState<number>(3);
  /** كود تجربة: مدته بالأيام (بتتجاهل الشهور) */
  const [trialMode, setTrialMode] = useState<boolean>(false);
  const [maxDevices, setMaxDevices] = useState<number>(2);
  const [assignedStudentId, setAssignedStudentId] = useState<string>('');
  const [customPrefix, setCustomPrefix] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Generated Result Modal
  const [latestCode, setLatestCode] = useState<GeneratedActivationCode | null>(null);
  useModalEscape(showGenerateModal, () => setShowGenerateModal(false));
  useModalEscape(!!latestCode, () => setLatestCode(null));
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  // Filters State
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [planFilter, setPlanFilter] = useState<string>('ALL');

  // Handle Generate
  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGenerate || savingCode) return;

    const planPrefix = selectedPlan === 'Elite VIP' || selectedPlan === 'Elite' ? 'ELITE' : selectedPlan.toUpperCase().replace(/\s+/g, '');
    const prefix = customPrefix.trim() ? customPrefix.trim().toUpperCase() : `SSP-${planPrefix}`;
    const year = new Date().getFullYear();
    const codeString = generateActivationCodeString(prefix, year);

    const now = new Date();
    const expiry = new Date(now);
    expiry.setTime(codeExpiry(now, Number(durationMonths), trialMode ? TRIAL_DAYS : undefined).getTime());

    const targetStudent = students.find(s => s.id === assignedStudentId);

    const newCode: GeneratedActivationCode = {
      id: codeString,
      code: codeString,
      plan: selectedPlan,
      durationMonths: trialMode ? 0 : Number(durationMonths),
      ...(trialMode ? { durationDays: TRIAL_DAYS } : {}),
      maxDevices: Number(maxDevices),
      status: 'Active',
      createdAt: now.toISOString(),
      expiresAt: expiry.toISOString(),
      assignedStudentId: targetStudent?.studentId,
      assignedStudentName: targetStudent ? (isArabic ? targetStudent.fullNameAr : targetStudent.fullName) : undefined,
      notes: notes.trim() || undefined,
      createdByName: adminName,
    };

    if (onSaveGeneratedCode) {
      setSavingCode(true);
      try {
        if (!(await onSaveGeneratedCode(newCode))) return;
      } finally {
        setSavingCode(false);
      }
    } else {
      onGenerateCode?.(newCode);
    }
    setLatestCode(newCode);
    setShowGenerateModal(false);

    // Reset Form
    setCustomPrefix('');
    setNotes('');
    setAssignedStudentId('');
  };

  const copyToClipboard = (code: string, id: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCodeId(id);
    setTimeout(() => setCopiedCodeId(null), 2500);
  };

  const shareViaWhatsApp = (codeObj: GeneratedActivationCode) => {
    const studentName = codeObj.assignedStudentName ? ` للطالب (${codeObj.assignedStudentName})` : '';
    const message = isArabic
      ? `🎉 أهلاً بك في SSP!\n\nكود تفعيل باقة (${planDisplayName(codeObj.plan, true)})${studentName}:\n🔑 *${codeObj.code}*\n\n⏱️ الصلاحية: ${codeObj.durationDays ? `${codeObj.durationDays} أيام (تجربة مجانية)` : `${codeObj.durationMonths} شهر`}\n📱 الأجهزة المسموحة: ${codeObj.maxDevices}\n\nلتفعيل حسابك مباشرة تفضل بزيارة صفحة التفعيل:\nhttps://study-psi-ashen.vercel.app`
      : `🎉 Welcome to SSP!\n\nYour activation code for (${planDisplayName(codeObj.plan, false)})${studentName}:\n🔑 *${codeObj.code}*\n\n⏱️ Duration: ${codeObj.durationDays ? `${codeObj.durationDays} days (free trial)` : `${codeObj.durationMonths} months`}\n📱 Devices: ${codeObj.maxDevices}\n\nActivate your account directly at:\nhttps://study-psi-ashen.vercel.app`;

    const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  // Filtered Codes
  const filteredCodes = codes.filter(code => {
    const matchesSearch = !searchTerm || 
      code.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (code.assignedStudentName && code.assignedStudentName.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (code.notes && code.notes.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesStatus = statusFilter === 'ALL' || code.status === statusFilter;
    const matchesPlan = planFilter === 'ALL' || code.plan === planFilter;

    return matchesSearch && matchesStatus && matchesPlan;
  });

  // Counters
  const activeCount = codes.filter(c => c.status === 'Active').length;
  const redeemedCount = codes.filter(c => c.status === 'Redeemed').length;

  return (
    <div className="space-y-6">
      
      {/* Top Banner & Quick Generation Button */}
      <div className="panel rounded-3xl p-6 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30 ">
            <KeyRound aria-hidden="true" className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <span>{isArabic ? 'إنشاء وإدارة أكواد التفعيل' : 'Activation Code Generator & Vouchers'}</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/40">
                Super Admin Exclusive
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isArabic 
                ? 'توليد أكواد التفعيل المخصصة للطلاب للاشتراكات الشهرية والسنوية ومشاركتها عبر واتساب فوراً.'
                : 'Generate tailored student activation codes for monthly & annual plans and distribute via WhatsApp.'}
            </p>
          </div>
        </div>

        {canGenerate && (
          <Button onClick={() => setShowGenerateModal(true)} className="shrink-0 gap-2">
            <Plus aria-hidden="true" className="w-4 h-4" />
            <span>{isArabic ? '+ إنشاء كود تفعيل جديد' : '+ Generate New Code'}</span>
          </Button>
        )}
      </div>

      {/* KPI Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="panel p-4 rounded-2xl border border-slate-200 text-center">
          <div className="text-xs text-slate-500 font-semibold">{isArabic ? 'إجمالي الأكواد' : 'Total Codes'}</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{codes.length}</div>
        </div>
        <div className="panel p-4 rounded-2xl border border-slate-200 text-center">
          <div className="text-xs text-slate-500 font-semibold">{isArabic ? 'أكواد جاهزة وغير مستخدمة' : 'Available Active'}</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{activeCount}</div>
        </div>
        <div className="panel p-4 rounded-2xl border border-slate-200 text-center">
          <div className="text-xs text-slate-500 font-semibold">{isArabic ? 'أكواد تم تفعيلها' : 'Redeemed'}</div>
          <div className="text-2xl font-black text-brand-blue-dark mt-1">{redeemedCount}</div>
        </div>
        <div className="panel p-4 rounded-2xl border border-slate-200 text-center">
          <div className="text-xs text-slate-500 font-semibold">{isArabic ? 'أكواد ملغاة' : 'Revoked'}</div>
          <div className="text-2xl font-black text-red-700 mt-1">{codes.filter(c => c.status === 'Revoked').length}</div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50/60 p-4 rounded-2xl border border-slate-200">
        <div className="relative w-full sm:w-80">
          <Search aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 right-3 rtl:right-3 rtl:left-auto" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={isArabic ? 'بحث بالرمز، اسم الطالب، الملاحظات...' : 'Search code, student, notes...'}
            className="w-full pr-9 pl-4 rtl:pr-9 rtl:pl-4 py-2 rounded-xl bg-surface border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-surface border border-slate-300 text-slate-900 text-xs"
          >
            <option value="ALL">{isArabic ? 'جميع الحالات' : 'All Statuses'}</option>
            <option value="Active">{isArabic ? 'نشط وغير مستخدم' : 'Active (Available)'}</option>
            <option value="Redeemed">{isArabic ? 'تم تفعيله' : 'Redeemed'}</option>
            <option value="Revoked">{isArabic ? 'ملغي' : 'Revoked'}</option>
          </select>

          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-surface border border-slate-300 text-slate-900 text-xs"
          >
            <option value="ALL">{isArabic ? 'جميع الباقات' : 'All Plans'}</option>
            <option value="Free">مجاني</option>
            <option value="Basic">شاطر</option>
            <option value="Pro">دحيح (كل المواد)</option>
            <option value="Elite VIP">دحيح (٨ مواد)</option>
            <option value="Elite">بطل (كل المواد)</option>
          </select>
        </div>
      </div>

      {/* Codes Table */}
      <div className="panel rounded-3xl border border-slate-200 overflow-hidden shadow-md">
        <div className="overflow-x-auto">
          <table className="w-full text-right rtl:text-right ltr:text-left text-xs">
            <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase font-bold tracking-wider">
              <tr>
                <th className="py-4 px-4">{isArabic ? 'رمز التفعيل (Code)' : 'Activation Code'}</th>
                <th className="py-4 px-4">{isArabic ? 'الباقة والمدة' : 'Plan & Duration'}</th>
                <th className="py-4 px-4">{isArabic ? 'الحد الأقصى للأجهزة' : 'Max Devices'}</th>
                <th className="py-4 px-4">{isArabic ? 'الطالب المستهدف / المفعل' : 'Assigned Student'}</th>
                <th className="py-4 px-4">{isArabic ? 'تاريخ الإنشاء والانتهاء' : 'Dates'}</th>
                <th className="py-4 px-4">{isArabic ? 'الحالة' : 'Status'}</th>
                <th className="py-4 px-4 text-center">{isArabic ? 'الإجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {filteredCodes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 text-sm">
                    {isArabic ? 'لا توجد أكواد تفعيل مطابقة للبحث.' : 'No activation codes found.'}
                  </td>
                </tr>
              ) : (
                filteredCodes.map((code) => {
                  const isRedeemed = code.status === 'Redeemed';
                  const isRevoked = code.status === 'Revoked';

                  return (
                    <tr key={code.id} className="hover:bg-slate-100/50 transition-colors">
                      
                      {/* Code String */}
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-black text-brand-blue-dark tracking-wider bg-surface px-2.5 py-1 rounded-lg border border-slate-200">
                            {code.code}
                          </span>
                          <Button
                            variant="ghost"
                            size="iconSm"
                            onClick={() => copyToClipboard(code.code, code.id)}
                            title="Copy code"
                            aria-label={isArabic ? 'نسخ الكود' : 'Copy code'}
                          >
                            {copiedCodeId === code.id ? <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-700" /> : <Copy aria-hidden="true" className="w-3.5 h-3.5" />}
                          </Button>
                        </div>
                        {code.notes && (
                          <div className="text-[10px] text-slate-500 mt-1 truncate max-w-xs">{code.notes}</div>
                        )}
                      </td>

                      {/* Plan & Duration */}
                      <td className="py-4 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-black ${
                          code.plan === 'Elite VIP' ? 'bg-brand-blue text-white border border-transparent' :
                          code.plan === 'Elite' ? 'bg-amber-50 text-amber-700 border border-amber-300/40' :
                          code.plan === 'Pro' ? 'bg-blue-50 text-brand-blue-dark border border-brand-blue/40' :
                          'bg-slate-100 text-slate-600'
                        }`}>
                          {planDisplayName(code.plan, isArabic)}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {code.durationDays ? `${code.durationDays} ${isArabic ? 'أيام (تجربة)' : 'days (trial)'}` : `${code.durationMonths} ${isArabic ? 'أشهر' : 'months'}`}
                        </div>
                      </td>

                      {/* Max Devices */}
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-1 text-slate-600">
                          <Smartphone aria-hidden="true" className="w-3.5 h-3.5 text-brand-blue-dark" />
                          <span>{code.maxDevices} {isArabic ? 'أجهزة' : 'devices'}</span>
                        </div>
                      </td>

                      {/* Student */}
                      <td className="py-4 px-4">
                        {code.assignedStudentName ? (
                          <div>
                            <div className="font-bold text-slate-900 text-xs">{code.assignedStudentName}</div>
                            {code.assignedStudentId && (
                              <div className="text-[10px] font-mono text-slate-500">{code.assignedStudentId}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500 text-xs italic">{isArabic ? 'غير مخصص (عام)' : 'Unassigned / Voucher'}</span>
                        )}
                      </td>

                      {/* Dates */}
                      <td className="py-4 px-4 text-[11px] text-slate-500">
                        <div>{new Date(code.createdAt).toLocaleDateString()}</div>
                        <div className="text-[10px] text-slate-500">{isArabic ? 'ينتهي: ' : 'Exp: '}{new Date(code.expiresAt).toLocaleDateString()}</div>
                      </td>

                      {/* Status */}
                      <td className="py-4 px-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          code.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border border-emerald-300/30' :
                          code.status === 'Redeemed' ? 'bg-blue-50 text-blue-700 border border-blue-300/30' :
                          'bg-red-50 text-red-700 border border-red-300/30'
                        }`}>
                          {code.status === 'Active' ? (isArabic ? 'متاح' : 'Active') :
                           code.status === 'Redeemed' ? (isArabic ? 'مفعل' : 'Redeemed') :
                           (isArabic ? 'ملغي' : 'Revoked')}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-4 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="iconSm"
                            onClick={() => shareViaWhatsApp(code)}
                            title={isArabic ? 'مشاركة عبر واتساب' : 'Share on WhatsApp'}
                            aria-label={isArabic ? 'مشاركة عبر واتساب' : 'Share on WhatsApp'}
                          >
                            <Share2 aria-hidden="true" className="w-3.5 h-3.5" />
                          </Button>

                          {!isRevoked && !isRedeemed && (
                            <Button
                              variant="dangerQuiet"
                              size="iconSm"
                              onClick={() => onRevokeCode(code.id)}
                              title={isArabic ? 'إلغاء تفعيل الكود' : 'Revoke Code'}
                              aria-label={isArabic ? 'إلغاء تفعيل الكود' : 'Revoke code'}
                            >
                              <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>

                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* GENERATE CODE FORM MODAL */}
      {showGenerateModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-50/50 backdrop-blur-md flex items-center justify-center p-4">
          <div className="panel max-w-lg w-full rounded-3xl p-6 border border-slate-200 shadow-md space-y-4 bg-slate-50">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-brand-blue/20 text-brand-blue-dark">
                  <KeyRound aria-hidden="true" className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-slate-900 text-base">
                  {isArabic ? 'توليد كود تفعيل جديد' : 'Generate New Activation Code'}
                </h3>
              </div>
              <Button variant="ghost" size="iconSm" onClick={() => setShowGenerateModal(false)} aria-label={isArabic ? 'إغلاق' : 'Close'}>
                <X aria-hidden="true" className="w-4 h-4" />
              </Button>
            </div>

            <form onSubmit={handleGenerate} className="space-y-4 text-xs">
              
              <div>
                <label className="block font-semibold text-slate-600 mb-1">{isArabic ? 'باقة الاشتراك' : 'Subscription Tier'}</label>
                <select
                  value={selectedPlan}
                  onChange={(e) => setSelectedPlan(e.target.value as SubscriptionPlan)}
                  className="w-full px-3 py-2 rounded-xl bg-surface border border-slate-300 text-slate-900"
                >
                  <option value="Free">مجاني</option>
                  <option value="Basic">شاطر</option>
                  <option value="Pro">دحيح (كل المواد) — موصى به</option>
                  <option value="Elite">بطل (كل المواد)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">{isArabic ? 'مدة الصلاحية' : 'Duration'}</label>
                  <label className="flex items-center gap-2 mb-1.5 text-[11px] text-slate-600 cursor-pointer">
                    <input type="checkbox" checked={trialMode} onChange={e => setTrialMode(e.target.checked)} />
                    {isArabic ? `كود تجربة مجانية (${TRIAL_DAYS} أيام)` : `Free trial code (${TRIAL_DAYS} days)`}
                  </label>
                  <select
                    disabled={trialMode}
                    value={durationMonths}
                    onChange={(e) => setDurationMonths(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-surface border border-slate-300 text-slate-900"
                  >
                    <option value={1}>1 {isArabic ? 'شهر' : 'Month'}</option>
                    <option value={3}>3 {isArabic ? 'أشهر' : 'Months'}</option>
                    <option value={6}>6 {isArabic ? 'أشهر' : 'Months'}</option>
                    <option value={10}>10 {isArabic ? 'أشهر (سنة دراسية)' : 'Months (Full Year)'}</option>
                    <option value={12}>12 {isArabic ? 'شهر (سنة كاملة)' : 'Months (1 Year)'}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">{isArabic ? 'الحد الأقصى للأجهزة' : 'Max Devices'}</label>
                  <select
                    value={maxDevices}
                    onChange={(e) => setMaxDevices(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-surface border border-slate-300 text-slate-900"
                  >
                    <option value={1}>1 {isArabic ? 'جهاز واحد' : 'Device'}</option>
                    <option value={2}>2 {isArabic ? 'جهازان' : 'Devices'}</option>
                    <option value={3}>3 {isArabic ? 'أجهزة (الحد الأقصى)' : 'Devices (Max)'}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  {isArabic ? 'تخصيص لطالب محدد (اختياري)' : 'Assign to Specific Student (Optional)'}
                </label>
                <select
                  value={assignedStudentId}
                  onChange={(e) => setAssignedStudentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface border border-slate-300 text-slate-900"
                >
                  <option value="">{isArabic ? '-- بدون تخصيص (كود عام / قسيمة) --' : '-- Generic / Voucher Code --'}</option>
                  {students.map(s => (
                    <option key={s.id} value={s.id}>
                      {isArabic ? s.fullNameAr : s.fullName} ({s.studentId})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  {isArabic ? 'بادئة الكود المخصصة (اختياري)' : 'Custom Prefix (Optional)'}
                </label>
                <input
                  type="text"
                  value={customPrefix}
                  onChange={(e) => setCustomPrefix(e.target.value)}
                  placeholder="e.g. SSP-PRO-VIP"
                  className="w-full px-3 py-2 rounded-xl bg-surface border border-slate-300 text-slate-900 font-mono"
                  dir="ltr"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  {isArabic ? 'ملاحظات / مرجع الدفع' : 'Payment Reference / Notes'}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isArabic ? 'مثال: فودافون كاش رقم الإيصال 99410' : 'e.g. Vodafone Cash Ref #99410'}
                  className="w-full px-3 py-2 rounded-xl bg-surface border border-slate-300 text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <Button variant="secondary" onClick={() => setShowGenerateModal(false)}>
                  {isArabic ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button variant="primary" type="submit" disabled={savingCode}>
                  <KeyRound aria-hidden="true" className="w-4 h-4" />
                  <span>{isArabic ? 'توليد الكود الآن' : 'Generate Code Now'}</span>
                </Button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* RESULT MODAL UPON GENERATION */}
      {latestCode && (
        <div className="fixed inset-0 z-60 overflow-y-auto bg-slate-50/50 backdrop-blur-md flex items-center justify-center p-4">
          <div className="panel max-w-md w-full rounded-3xl p-6 border-2 border-emerald-300/50 shadow-md space-y-4 bg-slate-50 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-300/40 flex items-center justify-center mx-auto">
              <CheckCircle2 aria-hidden="true" className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {isArabic ? 'تم إنشاء كود التفعيل بنجاح!' : 'Activation Code Created!'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {isArabic ? 'يمكنك نسخه ومشاركته مباشرة مع الطالب عبر واتساب.' : 'Ready to be dispatched to the student via WhatsApp.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-surface border border-slate-200 space-y-2">
              <div className="font-mono text-base font-black text-brand-blue-dark tracking-widest select-all">
                {latestCode.code}
              </div>
              <div className="text-xs text-slate-500">
                {planDisplayName(latestCode.plan, isArabic)} • {latestCode.durationDays ? `${latestCode.durationDays} ${isArabic ? 'أيام (تجربة)' : 'days (trial)'}` : `${latestCode.durationMonths} ${isArabic ? 'أشهر' : 'months'}`} • {latestCode.maxDevices} {isArabic ? 'أجهزة' : 'devices'}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => copyToClipboard(latestCode.code, 'latest')}
              >
                {copiedCodeId === 'latest' ? <Check aria-hidden="true" className="w-4 h-4 text-emerald-700" /> : <Copy aria-hidden="true" className="w-4 h-4" />}
                <span>{copiedCodeId === 'latest' ? (isArabic ? 'تم النسخ!' : 'Copied!') : (isArabic ? 'نسخ الكود' : 'Copy Code')}</span>
              </Button>

              <Button
                className="flex-1 bg-brand-whatsapp text-ink hover:bg-brand-whatsapp-hover"
                onClick={() => shareViaWhatsApp(latestCode)}
              >
                <Share2 aria-hidden="true" className="w-4 h-4" />
                <span>{isArabic ? 'إرسال عبر واتساب' : 'WhatsApp Share'}</span>
              </Button>
            </div>

            <Button variant="ghost" className="w-full" onClick={() => setLatestCode(null)}>
              {isArabic ? 'إغلاق' : 'Close'}
            </Button>
          </div>
        </div>
      )}

    </div>
  );
};

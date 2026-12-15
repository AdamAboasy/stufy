import React, { useState } from 'react';
import { Student } from '../../types';
import { Logo } from '../brand/Logo';
import { 
  Eye, 
  ShieldAlert, 
  LogOut, 
  CheckCircle2, 
  Clock, 
  BookOpen, 
  Zap, 
  Calendar, 
  FileText, 
  Award, 
  Flame,
  CheckCircle,
  GraduationCap
} from 'lucide-react';

interface StudentSupportModeProps {
  student: Student;
  isArabic: boolean;
  onExitSupportMode: () => void;
}

export const StudentSupportMode: React.FC<StudentSupportModeProps> = ({
  student,
  isArabic,
  onExitSupportMode
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'tasks' | 'subjects' | 'revision'>('overview');
  const [notice, setNotice] = useState<string | null>(null);

  const showReadOnlyNotice = () => {
    setNotice(
      isArabic
        ? 'تنبيه: أنت في وضع المعاينة الآمنة (Support Mode). التعديلات محجوبة لحماية بيانات الطالب.'
        : 'Notice: You are in Student Support Mode (Read-Only). Direct actions are locked to protect student data.'
    );
    setTimeout(() => setNotice(null), 3500);
  };

  return (
    <div className="min-h-screen bg-surface text-slate-800 flex flex-col font-sans">
      {/* Top Prominent Support Mode Security Banner */}
      <div className="bg-gradient-to-r from-amber-50 via-slate-50 to-amber-50 border-b border-amber-300/40 px-4 py-3 sticky top-0 z-50 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/20 text-amber-700 border border-amber-300/30">
              <ShieldAlert aria-hidden="true" className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-amber-700 text-sm tracking-wide">
                  {isArabic ? 'وضع الدعم الفني الآمن (معاينة تجربة الطالب)' : 'SECURE STUDENT SUPPORT MODE (INSPECTION)'}
                </span>
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/20 text-amber-800 border border-amber-300/40">
                  {isArabic ? 'للقراءة فقط - عزل أمني كامل' : 'Read-Only • Zero Data Mutation'}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                {isArabic
                  ? `أنت تشاهد حالياً ما يراه الطالب (${isArabic ? student.fullNameAr : student.fullName}) - كود: ${student.studentId}`
                  : `Viewing live interface as seen by student (${student.fullName}) - ID: ${student.studentId}`}
              </p>
            </div>
          </div>

          <button
            onClick={onExitSupportMode}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-900 transition-colors shadow-md"
          >
            <LogOut aria-hidden="true" className="w-4 h-4" />
            <span>{isArabic ? 'إنهاء المعاينة والعودة للوحة الإدارة' : 'Exit Support Mode'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="bg-amber-500/90 text-slate-900 font-bold text-center py-2 px-4 text-xs transition-all">
          {notice}
        </div>
      )}

      {/* Simulated Student Portal Header */}
      <header className="bg-slate-50/90 border-b border-slate-200 px-4 sm:px-8 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-6">
            <Logo variant="student-dash" size="sm" isArabic={isArabic} />
            <nav className="hidden md:flex items-center gap-1">
              {[
                { id: 'overview', labelAr: 'نظرة عامة', labelEn: 'Overview' },
                { id: 'tasks', labelAr: 'المهام اليومية', labelEn: 'Daily Tasks' },
                { id: 'subjects', labelAr: 'المواد والمناهج', labelEn: 'Subjects' },
                { id: 'revision', labelAr: 'مخطط المراجعة', labelEn: 'Revision Planner' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    activeTab === tab.id
                      ? 'bg-brand-blue/20 text-brand-blue-dark border border-brand-blue/30'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {isArabic ? tab.labelAr : tab.labelEn}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-100/80 px-3 py-1.5 rounded-xl border border-slate-300/60 text-xs">
              <Flame aria-hidden="true" className="w-4 h-4 text-amber-700" />
              <span className="font-bold text-amber-700">{student.performanceReport.studyStreakDays} {isArabic ? 'أيام متتالية' : 'Day Streak'}</span>
            </div>
            <img
              src={student.avatarUrl}
              alt={student.fullName}
              className="w-8 h-8 rounded-full border border-brand-blue/40 object-cover"
            />
          </div>
        </div>
      </header>

      {/* Simulated Student Content Body */}
      <main className="max-w-7xl mx-auto w-full p-4 sm:p-6 lg:p-8 flex-1">
        
        {/* Welcome Hero Widget */}
        <div className="panel rounded-3xl p-6 mb-8 border border-slate-200 relative overflow-hidden">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-brand-blue/15 text-brand-blue-dark border border-brand-blue/30">
                <GraduationCap aria-hidden="true" className="w-3.5 h-3.5" />
                <span>{isArabic ? student.academicYearAr : student.academicYear}</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                {isArabic ? `أهلاً بك يا ${student.fullNameAr}` : `Welcome Back, ${student.fullName}`}
              </h2>
              <p className="text-sm text-slate-600 max-w-xl">
                {isArabic
                  ? 'جدول مذاكرتك اليوم مجهز وفقاً لمعدل استيعابك الذكي، ومتبقي لك مهمتين لإكمال هدف اليوم.'
                  : 'Your daily study schedule is dynamically calibrated. 2 focus tasks remain to hit today’s milestone.'}
              </p>
            </div>

            <div className="flex items-center gap-4 bg-slate-50/80 p-4 rounded-2xl border border-slate-200 shrink-0">
              <div className="text-center">
                <div className="text-xs text-slate-500 font-medium">{isArabic ? 'نسبة الإنجاز الكلي' : 'Overall Progress'}</div>
                <div className="text-3xl font-black bg-gradient-to-r from-brand-blue-dark to-brand-blue-dark bg-clip-text text-transparent mt-1">
                  {student.overallProgress}%
                </div>
              </div>
              <div className="w-16 h-16 relative flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-slate-800"
                    strokeWidth="3.5"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-brand-blue-dark"
                    strokeDasharray={`${student.overallProgress}, 100`}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <Award aria-hidden="true" className="w-6 h-6 text-brand-blue-dark absolute" />
              </div>
            </div>
          </div>
        </div>

        {/* Grid: Tasks & Subjects */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Today's Tasks */}
          <div className="lg:col-span-2 panel rounded-2xl p-6 border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Clock aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
                <span>{isArabic ? 'مهام اليوم المجدولة' : "Today's Study Schedule"}</span>
              </h3>
              <span className="text-xs text-slate-500">
                {student.dailyTasks.length} {isArabic ? 'مهام' : 'Tasks'}
              </span>
            </div>

            <div className="space-y-3">
              {student.dailyTasks.map((task) => (
                <div
                  key={task.id}
                  onClick={showReadOnlyNotice}
                  className={`p-4 rounded-xl border transition-all cursor-pointer ${
                    task.isCompleted
                      ? 'bg-slate-50/50 border-emerald-300/30'
                      : 'bg-slate-50/90 border-slate-300/80 hover:border-brand-blue/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          showReadOnlyNotice();
                        }}
                        className={`mt-1 w-5 h-5 rounded-md flex items-center justify-center transition-colors ${
                          task.isCompleted
                            ? 'bg-emerald-500 text-slate-900'
                            : 'border-2 border-slate-300 hover:border-brand-blue'
                        }`}
                      >
                        {task.isCompleted && <CheckCircle aria-hidden="true" className="w-4 h-4" />}
                      </button>
                      <div>
                        <h4 className={`text-sm font-bold ${task.isCompleted ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                          {isArabic ? task.titleAr : task.title}
                        </h4>
                        <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-500">
                          <span className="text-brand-blue-dark font-medium">{task.subject}</span>
                          <span>•</span>
                          <span>{task.scheduledTime}</span>
                          <span>•</span>
                          <span>{task.durationMinutes} {isArabic ? 'دقيقة' : 'min'}</span>
                        </div>
                      </div>
                    </div>

                    {task.isCompleted ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50/80 text-emerald-700 border border-emerald-300/30 shrink-0">
                        {isArabic ? 'مكتمل' : 'Completed'}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50/80 text-blue-700 border border-blue-300/30 shrink-0">
                        {isArabic ? 'قيد المذاكرة' : 'Pending'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Revision & Progress Sidebar */}
          <div className="space-y-6">
            
            {/* Exam Countdown & Current Revision */}
            <div className="panel rounded-2xl p-6 border border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-3">
                <Calendar aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
                <span>{isArabic ? 'مخطط مراجعة الثانوية' : 'Exam Revision Countdown'}</span>
              </h3>
              
              <div className="p-3.5 rounded-xl bg-blue-50/40 border border-blue-300/30 mb-4">
                <div className="text-xs text-blue-700 font-semibold">{isArabic ? 'موعد امتحانات الدور الأول' : 'Target Exam Date'}</div>
                <div className="text-xl font-black text-slate-900 mt-0.5">{student.revisionPlanner.targetExamDate}</div>
                <div className="text-xs text-slate-500 mt-1">
                  {isArabic ? `متبقي ${student.revisionPlanner.daysRemaining} يوماً على بدء الامتحانات` : `${student.revisionPlanner.daysRemaining} days remaining`}
                </div>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                  {isArabic ? 'الجولة الحالية' : 'Current Round'}
                </div>
                {student.revisionPlanner.rounds.slice(0, 1).map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div className="font-bold text-slate-900">{isArabic ? r.titleAr : r.title}</div>
                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-2">
                      <div className="bg-brand-blue h-full" style={{ width: `${r.progressPercent}%` }} />
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                      <span>{isArabic ? 'إنجاز الجولة' : 'Round Progress'}</span>
                      <span className="font-bold text-brand-blue-dark">{r.progressPercent}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Curriculum & schedule */}
            <div className="panel rounded-2xl p-6 border border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-3">
                <BookOpen aria-hidden="true" className="w-5 h-5 text-emerald-700" />
                <span>{isArabic ? 'المنهج والجدول' : 'Curriculum & schedule'}</span>
              </h3>

              <div className="space-y-2.5">
                {student.studyProfile ? (
                  <>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                      <div className="truncate mr-2 rtl:mr-0 rtl:ml-2">
                        <div className="font-bold text-slate-900 truncate">
                          {isArabic ? student.studyProfile.academicYearAr : student.studyProfile.academicYear}
                        </div>
                        <div className="text-slate-500 text-[11px]">
                          {student.studyProfile.dailyHours} {isArabic ? 'ساعة/يوم' : 'h/day'} •{' '}
                          {student.studyProfile.examDate}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300/30 shrink-0">
                        {student.generatedPlan ? 'Scheduled' : 'Setup done'}
                      </span>
                    </div>

                    {student.generatedPlan && (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1">
                        <div className="text-slate-600 font-bold">
                          {student.generatedPlan.chapters.length} {isArabic ? 'باب' : 'topics'} •{' '}
                          {student.generatedPlan.sessions.length} {isArabic ? 'جلسة' : 'sessions'}
                        </div>
                        <div className="text-slate-500 leading-relaxed">
                          {student.generatedPlan.sessions
                            .slice(0, 4)
                            .map(sess => (isArabic ? sess.titleAr : sess.title))
                            .join(' • ')}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500">
                    {isArabic ? 'الطالب لسه ما اختارش سنته.' : 'The student has not picked a year yet.'}
                  </div>
                )}
              </div>
            </div>

          </div>

        </div>

      </main>
    </div>
  );
};

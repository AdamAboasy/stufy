/**
 * معاينة تطوير بس: بترندر صفحة «أسئلتي» ببيانات طالب ثابتة عشان تشوفها بعينك
 * من غير Firestore. مش جزء من التطبيق ومش مستوردة من أي حاجة فيه.
 *
 *   /preview.html?case=free | pro | english
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '../index.css';
import { StudentQuestions } from '../components/student/StudentQuestions';
import { LessonQuiz } from '../components/student/LessonQuiz';
import statisticsBankJson from '../data/questions/g_sec-3_statistics_ar.json';
import type { QuestionBank } from '../lib/questions';
import { PlanScreen } from '../components/student/PlanScreen';
import { buildCurriculumPlan } from '../lib/curriculumPlanner';
import { buildPathCurriculum } from '../data/pathCurriculum';
import type { AcademicPath, Student } from '../types';

const cases: Record<string, { path: AcademicPath; subjects: string[]; plan: Student['subscriptionPlan'] }> = {
  free: {
    path: { system: 'general', languageTrack: 'arabic', secondLanguage: undefined, religiousEducation: 'islamic' } as AcademicPath,
    subjects: ['arabic', 'english'],
    plan: 'Free'
  },
  pro: {
    path: { system: 'general', languageTrack: 'arabic', secondLanguage: undefined, religiousEducation: 'islamic' } as AcademicPath,
    subjects: ['arabic', 'english', 'chemistry', 'biology', 'physics'],
    plan: 'Pro'
  },
  english: {
    path: { system: 'general', languageTrack: 'languages', studyLanguage: 'english', secondLanguage: 'french', religiousEducation: 'islamic' } as AcademicPath,
    subjects: ['chemistry', 'biology', 'physics'],
    plan: 'Basic'
  }
};

const caseName = new URLSearchParams(location.search).get('case') || 'free';
const config = cases[caseName] ?? cases.free;
const stageId = 'sec-3';
const curriculum = buildPathCurriculum({ stageId, path: config.path });

const student = {
  id: `preview-${caseName}`,
  name: 'طالب تجربة',
  curriculumStageId: stageId,
  academicPath: config.path,
  studyProfile: { stageId, subjectIds: config.subjects, dailyHours: 3, examDate: '2027-06-01', daysOff: [5] },
  subscriptionPlan: config.plan,
  subscriptionExpiryDate: '2027-12-31',
  usage: null,
  quizResults: [],
  mistakeNotebook: [],
  preferredDailyHours: 3
} as unknown as Student;

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

const step = new URLSearchParams(location.search).get('step') || 'collapsed';
const view = new URLSearchParams(location.search).get('view') || 'questions';
const state = new URLSearchParams(location.search).get('state') || 'before';

// نفس طالب التجربة في الخطة: ٣ ساعات في اليوم، امتحان ٢٠٢٧-٠٥-٢٠
const basePlan = buildCurriculumPlan({
  curriculum: curriculum!,
  examDate: '2027-05-20',
  dailyHours: 3,
  daysOff: [5],
  revisionRounds: 1,
  startDate: '2026-12-06'
});

/** «بعد»: الطالب خلّص درس النحو الأول وفصل الفيزياء الأول، فالأوراق بتاعتهم بتفتح */
const DONE_AFTER = ['sec-3|arabic|sec-3-arabic-m5|1', 'sec-3|physics|sec-3-physics-m1|1'];
const plan = {
  ...basePlan,
  sessions: basePlan.sessions.map(session =>
    state === 'after' && session.lessonId && DONE_AFTER.includes(session.lessonId)
      ? { ...session, isCompleted: true, completedAt: session.date }
      : session
  )
};

const clickByText = (needle: string): void => {
  const button = [...document.querySelectorAll('button')].find(node => (node.textContent || '').includes(needle));
  if (button) (button as HTMLButtonElement).click();
};

/** شرائح النطاق لازم تتضغط بنصها بالحرف، وإلا «باب» بتلاقي عنوان الكارت */
const clickExact = (label: string): void => {
  const button = [...document.querySelectorAll('button')].find(node => (node.textContent || '').trim() === label);
  if (button) (button as HTMLButtonElement).click();
};

const Preview: React.FC = () => {
  // للقطات: بنزحلق جدول الخطة لجوه عشان صفوف الأوراق تبان في الصورة
  React.useEffect(() => {
    const px = Number(new URLSearchParams(location.search).get('scroll') || '0');
    if (!px) return;
    const timer = window.setTimeout(() => {
      const box = document.querySelector('.overflow-y-auto') as HTMLElement | null;
      if (box) box.scrollTop = px;
      window.scrollTo(0, px);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, []);
  React.useEffect(() => {
    if (step === 'collapsed') return;
    const timers: number[] = [];
    timers.push(window.setTimeout(() => clickByText('تدريب شامل'), 600));
    if (step === 'lessonquiz') {
      timers.push(
        window.setTimeout(() => {
          const row = [...document.querySelectorAll('button')].find(node => /من \d+/.test(node.textContent || ''));
          (row as HTMLButtonElement | undefined)?.click();
        }, 1200)
      );
    }
    if (step === 'chapter') timers.push(window.setTimeout(() => clickExact('باب'), 1100));
    if (step === 'lesson') timers.push(window.setTimeout(() => clickExact('درس'), 1100));
    if (step === 'start') timers.push(window.setTimeout(() => clickByText('ابدأ التدريب'), 1600));
    if (step === 'done') {
      timers.push(window.setTimeout(() => clickByText('ابدأ التدريب'), 1600));
      // إجابة كل سؤال وانتقال، وبعدين تصحيح: عشان نشوف شاشة النتيجة
      const tick = window.setInterval(() => {
        const buttons = [...document.querySelectorAll('button')];
        const submit = buttons.find(node => (node.textContent || '').includes('صحّح إجاباتي')) as HTMLButtonElement | undefined;
        if (submit && !submit.disabled) {
          submit.click();
          window.clearInterval(tick);
          return;
        }
        const next = buttons.find(node => (node.textContent || '').includes('السؤال اللي بعده')) as HTMLButtonElement | undefined;
        const radio = document.querySelector('[role="radio"]') as HTMLButtonElement | null;
        const input = document.querySelector('input[aria-label]') as HTMLInputElement | null;
        if (radio) {
          radio.click();
          if (next && !next.disabled) next.click();
          return;
        }
        if (input) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
          setter?.call(input, 'إجابة');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          if (next && !next.disabled) window.setTimeout(() => next.click(), 30);
        }
      }, 220);
      timers.push(tick);
    }
    return () => timers.forEach(id => window.clearTimeout(id));
  }, []);
  if (view === 'plan') {
    const full = new URLSearchParams(location.search).get('schedule') === 'full';
    return (
      <div className="mx-auto max-w-lg p-3">
        {full && (
          <style>{'.overflow-y-auto{max-height:none!important;overflow:visible!important}'}</style>
        )}
        <div className="mb-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2 text-[11px] text-slate-600">
          معاينة تطوير: الخطة · {state === 'after' ? 'بعد إتمام دروس' : 'قبل أي إتمام'}
        </div>
        <PlanScreen
          plan={plan}
          isArabic
          progress={0}
          today={new Date().toISOString().slice(0, 10)}
          estimatedSubjects={0}
          onDelete={() => undefined}
          onToggleSession={() => undefined}
          onRebuild={() => undefined}
        />
      </div>
    );
  }
  return (
  <div className="mx-auto max-w-lg p-3">
    <div className="mb-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2 text-[11px] text-slate-600">
      معاينة تطوير: {caseName} · {config.plan} · {config.subjects.join(' + ')} · {state === 'after' ? 'بعد إتمام دروس' : 'قبل'}
    </div>
    <StudentQuestions
      isArabic
      stageId={stageId}
      todaySessions={[]}
      academicPath={config.path}
      subjectIds={config.subjects}
      student={student}
      curriculum={curriculum}
      planSessions={plan.sessions}
      today={new Date().toISOString().slice(0, 10)}
      onQuizResults={() => undefined}
      onQuizResult={() => undefined}
    />
  </div>
  );
};

/**
 * معاينة شاشة الدرس نفسها (خريطة الدرس + طريقة المذاكرة + الأسئلة) من غير
 * Firestore ولا سيرفر: البنك بيتقرأ من ملفه في الريبو، والإجابات معاه.
 *
 *   /preview.html?case=lesson&lesson=0&scroll=0
 *
 * `scroll` بيلفّ جوّه نافذة الدرس بعد التحميل، عشان صورة الموبايل تبان من
 * مكان معيّن (الخريطة فوق، طريقة المذاكرة تحت).
 */
const LessonPreview: React.FC = () => {
  const params = new URLSearchParams(location.search);
  const lessonIndex = params.get('lesson') || '0';
  const scroll = Number(params.get('scroll') || '0');
  const bank = statisticsBankJson as unknown as QuestionBank;
  const lessonId = `g|sec-3|statistics|ar|${lessonIndex}`;
  const lessonTitle = bank.lessons?.find(item => item.lessonId === lessonId)?.title ?? lessonId;

  React.useEffect(() => {
    // تركيز الحوار بيرسم حلقة تركيز على زرار الإقفال؛ المعاينة بتشيلها عشان
    // الصورة تبان زي الشاشة العادية، وبعدها بتلفّ لمكان معيّن لو اتطلب.
    const blur = window.setInterval(() => (document.activeElement as HTMLElement | null)?.blur(), 250);
    const timer = window.setTimeout(() => {
      const dialog = document.querySelector('[role="dialog"]') as HTMLElement | null;
      if (dialog && scroll) dialog.scrollTop = scroll;
    }, 700);
    const stop = window.setTimeout(() => window.clearInterval(blur), 3000);
    return () => {
      window.clearInterval(blur);
      window.clearTimeout(timer);
      window.clearTimeout(stop);
    };
  }, [scroll]);

  return (
    <div className="min-h-screen bg-surface p-3">
      <LessonQuiz
        isArabic
        bank={bank}
        lessonId={lessonId}
        lessonTitle={lessonTitle}
        mode="practice"
        onClose={() => undefined}
      />
    </div>
  );
};

createRoot(document.getElementById('root') as HTMLElement).render(
  <QueryClientProvider client={client}>
    {caseName === 'lesson' ? <LessonPreview /> : <Preview />}
  </QueryClientProvider>
);

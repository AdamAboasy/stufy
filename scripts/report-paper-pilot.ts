/**
 * تقرير التجربة: أوراق تالتة ثانوي عام في خطة طالب حقيقي.
 *
 * بيبني الخطة بنفس محرك التطبيق (`buildCurriculumPlan`) لمنهج تالتة ثانوي
 * عام، بعدين بيحسب حالة كل ورقة من خريطة `src/data/papers/paper-lessons.json`
 * وبيحط الأوراق اللي استحقت في الخطة. بيطبع الأسبوع قبل وبعد، وكام ورقة
 * مستنية وليه.
 *
 *   npx tsx scripts/report-paper-pilot.ts
 */
import { readFileSync } from 'node:fs';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';
import { buildCurriculumPlan } from '../src/lib/curriculumPlanner.ts';
import {
  attachPapersToPlan,
  paperSummary,
  papersFor,
  type PaperCoverage,
  type PaperMap
} from '../src/lib/paperRevision.ts';
import type { GeneratedPlan } from '../src/types/index.ts';

const map: PaperMap = JSON.parse(readFileSync('src/data/papers/paper-lessons.json', 'utf8'));
const STAGE = 'sec-3';
const START = '2026-12-06';
const WEEK_END = '2026-12-12';

const curriculum = buildPathCurriculum({
  stageId: STAGE,
  path: { languageTrack: 'arabic', system: 'general', generalStream: 'science', secondLanguage: 'french' }
})!;

const plan = buildCurriculumPlan({
  curriculum,
  examDate: '2027-05-20',
  dailyHours: 3,
  daysOff: [5],
  revisionRounds: 1,
  startDate: START
});

const titles: Record<string, string> = {};
for (const subject of curriculum.subjects) {
  for (const chapter of subject.chapters) {
    for (let n = 1; n <= chapter.lessons; n++) {
      const real = chapter.lessonList?.[n - 1];
      titles[`${STAGE}|${subject.id}|${chapter.id}|${n}`] = real?.title ?? `${chapter.titleAr} (${n})`;
    }
  }
}

const papers = papersFor(map, { stageId: STAGE });
const subjectNames = Object.fromEntries(curriculum.subjects.map(s => [s.id, s.nameAr]));

/** طالب خلّص درس النحو الأول والفيزياء فصل 1 (اللي الأوراق بتغطيهم) */
const arabic = plan.sessions.filter(s => s.subjectId === 'arabic' && s.lessonId);
const physics = plan.sessions.filter(s => s.subjectId === 'physics' && s.lessonId);
const completed = new Set<string>([
  arabic.find(s => s.lessonId === `${STAGE}|arabic|${STAGE}-arabic-m5|1`)?.lessonId ?? '',
  physics.find(s => s.lessonId === `${STAGE}|physics|${STAGE}-physics-m1|1`)?.lessonId ?? ''
].filter(Boolean));
for (const session of plan.sessions) if (completed.has(session.lessonId ?? '')) session.isCompleted = true;

const summary = paperSummary(papers, completed, titles);
const { plan: withPapers, placed, notPlaced } = attachPapersToPlan(plan, papers, completed, { subjectNames });

const week = (target: GeneratedPlan) =>
  target.sessions
    .filter(s => s.date >= START && s.date <= WEEK_END)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

const label = (s: { kind: string; titleAr: string; durationMinutes: number; paper?: unknown }) =>
  `${s.kind === 'study' ? 'مذاكرة' : s.kind === 'revision' ? (s.paper ? 'ورقة مراجعة' : 'مراجعة') : 'تجريبي'} · ${s.durationMinutes}د · ${s.titleAr.slice(0, 62)}`;

console.log('== خريطة الأوراق (تالتة ثانوي عام) ==');
console.log(`أوراق: ${papers.length} · أسئلة: ${papers.reduce((n, p) => n + p.questions, 0)} · متغطية: ${papers.reduce((n, p) => n + p.mappedQuestions, 0)} · مش لاقية درس: ${papers.reduce((n, p) => n + p.unmappedQuestions, 0)}`);
const basisCount = new Map<string, number>();
for (const paper of papers) basisCount.set(paper.basis, (basisCount.get(paper.basis) ?? 0) + 1);
console.log('أصل التغطية:', [...basisCount].map(([k, v]) => `${k}=${v}`).join(' · '));
console.log(`حالة الأوراق عند الطالب: متاحة ${summary.available} · مستنية ${summary.locked} · بلا تغطية ${summary.unmapped}`);

console.log('\n== قبل: أسبوع الخطة زي ما هو ==');
for (const s of week(plan)) console.log(`${s.date}  ${label(s)}`);

console.log('\n== بعد: نفس الأسبوع + الأوراق اللي استحقت ==');
for (const s of week(withPapers)) console.log(`${s.date}  ${label(s)}`);

console.log('\n== الأوراق اللي دخلت الخطة ==');
for (const item of placed) {
  console.log(`${item.session.date}  ${item.paper.title}`);
  console.log(`   بتغطي: ${item.paper.lessonEvidence.map(e => e.title).join(' · ')}`);
}
console.log('\n== أوراق مستنية (أمثلة) ==');
for (const status of summary.papers.filter(p => p.state === 'locked').slice(0, 6)) {
  console.log(`${status.paper.title.slice(0, 55)} — ${status.reasonAr}`);
}
console.log('\n== أوراق مش داخلة ==');
for (const status of summary.papers.filter(p => p.state === 'unmapped')) {
  console.log(`${status.paper.title.slice(0, 55)} — ${status.reasonAr}`);
}
console.log(`\nمش متحط في الخطة: ${notPlaced.length} (منها ${notPlaced.filter(p => /no lesson coverage/.test(p.reason)).length} بلا تغطية)`);
const paperMinutesAdded = placed.reduce((n, p) => n + p.session.durationMinutes, 0);
console.log(`زمن الأوراق اللي اتضاف: ${paperMinutesAdded} دقيقة على ${placed.length} ورقة`);

/**
 * فحص تصادم الاختيارات بعد التطبيع — سكربت مستقل عن البوابة.
 *
 *   node --experimental-strip-types scripts/curriculum/collide_check.mts
 *   node --experimental-strip-types scripts/curriculum/collide_check.mts g_sec-3_statistics_ar
 *   node --experimental-strip-types scripts/curriculum/collide_check.mts --types
 *
 * ليه السكربت ده موجود: في ١٦ ديسمبر ٢٠٢٦، فحص بالعين والكود على ٦٨ بنك لقى
 * **١١٢ تصادم في ٢٣ بنك + ٨ أسئلة جوابها بيطبع فاضي**، وكلهم اتصلحوا.
 * أنواع التصادم اللي اتلقت (١١٢): إشارة ٥١ (`-3` مقابل `3`) · عملية ٣٧ (`×` مقابل `+`)
 * · تشكيل ١٠ (`فَعَلَ` مقابل `فَعِلَ`، لأن الحركات بتتشال في التطبيع) · أخرى ١١
 * · رسم حروف ٢ (`مستوفى` مقابل `مستوفي`، لأن ى بتتوحّد مع ي) · رموز ١ (`~` مقابل `≅`).
 * البوابة الحالية (`check_banks`) مش بتفحص الاختيارات بعد التطبيع، فبتقول «٠ تصادم»
 * من غير ما تشوف المشكلة. السكربت ده بيقيسها.
 *
 * بيستورد `normalizeAnswer` الحقيقية من `src/lib/questions.ts` — مش نسخة تانية.
 * لو النسخة الحقيقية اتغيرت، الفحص بيتغير معاها.
 *
 * بيخرج بكود 1 لو فيه تصادم أو جواب فاضي، عشان ينفع يتحط في CI.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { normalizeAnswer } from '../../src/lib/questions.ts';
import type { GeneratedQuestion } from '../../src/lib/questions.ts';

const DIR = process.env.COLLIDE_DIR ?? './src/data/questions';

type Kind = 'إشارة' | 'تشكيل' | 'رسم' | 'عملية' | 'رموز' | 'أخرى';

const DIA = /[\u064B-\u0652\u0670\u06D6-\u06ED]/g;
const SIGN = /[-−–—+]/g;

const optionText = (o: unknown): string =>
  typeof o === 'string' ? o : String((o as { text?: unknown })?.text ?? '');

/**
 * تصنيف سبب التصادم لمجموعة اختيارات بتتطبع لنفس النص:
 *   تشكيل  — نفس الحروف، الحركات بس مختلفة (فَعَلَ / فَعِلَ) والتطبيع بيشيل الحركات.
 *   رسم    — نفس الحروف برسم مختلف (ى/ي، أ/ا، ة/ه) والتطبيع بيوحّدها.
 *   إشارة  — نفس الأرقام، الإشارة بس مختلفة (-3 / 3، × / + بين حدين).
 *   عملية  — نفس الحروف، العملية الحسابية بس مختلفة (× / ÷ / + / ^).
 *   رموز   — الاختيارات كلها رموز، والتطبيع بيرميها فبتتطبع فاضية.
 */
const kindOf = (group: string[]): Kind => {
  if (group.every((o) => normalizeAnswer(o) === '')) return 'رموز';
  const noDia = group.map((o) => o.replace(DIA, ''));
  if (new Set(noDia).size === 1) return 'تشكيل';
  const sameLetters = noDia.map((o) =>
    o.replace(/[ىي]/g, 'ي').replace(/[أإآٱا]/g, 'ا').replace(/ة/g, 'ه').replace(/\s/g, ''),
  );
  if (new Set(sameLetters).size === 1) return 'رسم';
  const noSign = group.map((o) => o.replace(SIGN, '').replace(/سالب|موجب|ناقص|زائد/g, ''));
  if (new Set(noSign).size === 1) return 'إشارة';
  const op = /[×÷*/^=<>≤≥±]|مضروب|مقسوم|على|زائد|ناقص/;
  if (group.every((o) => op.test(o))) return 'عملية';
  return 'أخرى';
};

interface Finding {
  bank: string;
  id: string;
  kind: Kind;
  options: string[];
}

const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const withTypes = process.argv.includes('--types');
const names = readdirSync(DIR)
  .filter((n) => n.endsWith('.json'))
  .filter((n) => only.length === 0 || only.some((o) => n === o || n === `${o}.json`))
  .sort();

const findings: Finding[] = [];
const emptyAnswers: Array<{ bank: string; id: string; answer: string }> = [];

for (const name of names) {
  const bank = JSON.parse(readFileSync(`${DIR}/${name}`, 'utf8')) as {
    bookKey?: string;
    questions?: GeneratedQuestion[];
  };
  const key = bank.bookKey ?? name.replace(/\.json$/, '');
  for (const q of bank.questions ?? []) {
    const opts = (q.options ?? []).map(optionText);
    if (opts.length > 1) {
      const seen = new Map<string, string[]>();
      for (const o of opts) {
        const k = normalizeAnswer(o);
        seen.set(k, [...(seen.get(k) ?? []), o]);
      }
      for (const group of seen.values()) {
        if (group.length > 1) findings.push({ bank: key, id: q.id, kind: kindOf(group), options: group });
      }
    }
    if ((q.format === 'blank' || q.format === 'mcq') && normalizeAnswer(String(q.answer ?? '')) === '') {
      emptyAnswers.push({ bank: key, id: q.id, answer: String(q.answer ?? '') });
    }
  }
}

if (names.length === 0) {
  console.error('collide_check: مفيش بنوك مطابقة للفلتر');
  process.exit(1);
}

for (const f of findings) {
  console.log(`COLLIDE ${f.bank} ${f.id} [${f.kind}] ${JSON.stringify(f.options)}`);
}
for (const e of emptyAnswers) {
  console.log(`EMPTY-ANSWER ${e.bank} ${e.id} ${JSON.stringify(e.answer)}`);
}

const byKind = new Map<Kind, number>();
for (const f of findings) byKind.set(f.kind, (byKind.get(f.kind) ?? 0) + 1);

console.log(
  `collide_check: banks=${names.length} collisions=${findings.length} emptyAnswers=${emptyAnswers.length}` +
    (withTypes ? ` types=${JSON.stringify(Object.fromEntries(byKind))}` : ''),
);

process.exit(findings.length + emptyAnswers.length > 0 ? 1 : 0);

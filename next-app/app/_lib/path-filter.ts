/**
 * فلترة بنوك الأسئلة حسب مسار الطالب.
 *
 * الباج اللي آدم بلّغ عنه: اختيار «عام» أو «بكالوريا» أو «أزهر» كان بيوري كل
 * مواد المرحلة. السبب إن `metasForStage` بتفلتر على المرحلة بس.
 *
 * بنك الأسئلة معرّفه في الفهرس بمفتاح `بادئة|مرحلة|مادة|مسار`:
 *   البادئة هي النظام — g = عام، a = أزهر، b = بكالوريا.
 * فالفصل ممكن من غير أي حقل جديد.
 *
 * القواعد:
 * 1. المرحلة تفضل زي ما هي.
 * 2. مادة ليها نسخة في أكتر من نظام → بتظهر لصاحب نظامها بس.
 * 3. مادة ليها نسخة واحدة → بتظهر للكل (قاعدة آدم: «عربي أو دراسات
 *    يتسابوا» — مادة موجودة في نسخة واحدة ما تختفيش عن حد).
 * 4. المسار اللغوي (عربي/لغات) **مش مفلتر هنا**: التطبيق مفيهوش حقل «اللغة
 *    الأولى»، و`languageTrack` بيقول لغات/عربي بس. الفلترة عليه محتاجة قرار.
 */
import type { BankMeta } from '../../../src/lib/questionIndex';

export type EducationSystemKey = 'general' | 'azhar' | 'baccalaureate';

const PREFIX_SYSTEM: Record<string, EducationSystemKey> = {
  g: 'general',
  a: 'azhar',
  b: 'baccalaureate'
};

interface Parts {
  prefix: string;
  stage: string;
  subject: string;
  track: string;
}

export const partsOf = (bookKey: string): Parts => {
  const [prefix = '', stage = '', subject = '', track = ''] = bookKey.split('|');
  return { prefix, stage, subject, track };
};

export const systemOfBank = (bookKey: string): EducationSystemKey | null =>
  PREFIX_SYSTEM[partsOf(bookKey).prefix] ?? null;

export interface PathFilter {
  stageId?: string;
  system?: EducationSystemKey | null;
}

export const filterBanksForPath = (banks: BankMeta[], { stageId, system }: PathFilter): BankMeta[] => {
  const inStage = stageId ? banks.filter(bank => partsOf(bank.bookKey).stage === stageId) : banks;
  if (!system) return inStage;

  const systemsBySubject = new Map<string, Set<EducationSystemKey>>();
  for (const bank of inStage) {
    const { subject } = partsOf(bank.bookKey);
    const bankSystem = systemOfBank(bank.bookKey);
    if (!bankSystem) continue;
    const seen = systemsBySubject.get(subject) ?? new Set<EducationSystemKey>();
    seen.add(bankSystem);
    systemsBySubject.set(subject, seen);
  }

  return inStage.filter(bank => {
    const { subject } = partsOf(bank.bookKey);
    const available = systemsBySubject.get(subject);
    if (!available || available.size <= 1) return true;
    return systemOfBank(bank.bookKey) === system;
  });
};

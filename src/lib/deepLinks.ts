/**
 * روابط عميقة للطالب واختصارات التطبيق المثبّت (PWA shortcuts).
 * ============================================================
 * الاختصار بيفتح `/?tab=today|focus|plan|questions`، والتطبيق بيترجم
 * القيمة لتبويب جوّه لوحة الطالب. القاعدة زي `parseRegStep` بالظبط:
 * قائمة سماح مغلقة ومطابقة حرفية، وأي قيمة برّاها بتتجاهل في صمت —
 * مفيش توجيه لشاشات إدارة/تفعيل/إعدادات من رابط، ومفيش أي بيانات
 * حساسة في الرابط أو بتتخزن بسببه (النية بتفضل في ذاكرة الصفحة بس
 * لحد ما الطالب يدخل، فالرابط وهو برّه بيوديه لنفس القسم بعد الدخول).
 *
 * ملحوظة: `?tab=activation_page` رابط قديم لشاشة التفعيل وبيفضل
 * شغال زي ما هو؛ هو مش من قائمة الطالب هنا فمش بيتلغي ولا بيتمسح.
 */

export type StudentDeepLink = 'today' | 'focus' | 'plan' | 'questions';

/** تبويب لوحة الطالب اللي كل رابط بيفتحه (التركيز كارت في شاشة النهاردة) */
export type StudentDeepLinkSubTab = 'home' | 'plan' | 'questions';

export const STUDENT_DEEP_LINKS: readonly StudentDeepLink[] = [
  'today',
  'focus',
  'plan',
  'questions'
];

const SUB_TAB: Record<StudentDeepLink, StudentDeepLinkSubTab> = {
  today: 'home',
  focus: 'home',
  plan: 'plan',
  questions: 'questions'
};

export interface ParsedStudentDeepLink {
  tab: StudentDeepLink;
  subTab: StudentDeepLinkSubTab;
  /** رابط التركيز: نفس شاشة النهاردة، بس كارت التركيز يظهر ويتعلّم */
  highlightFocus: boolean;
}

const isStudentDeepLink = (raw: string): raw is StudentDeepLink =>
  (STUDENT_DEEP_LINKS as readonly string[]).includes(raw);

const toParams = (search: string | URLSearchParams | null | undefined): URLSearchParams | null => {
  if (!search) return null;
  if (search instanceof URLSearchParams) return search;
  try {
    // نقبل «?tab=today» و«tab=today»؛ أي حاجة قبل ؟ مش من شغلنا هنا
    const query = search.includes('?') ? search.slice(search.indexOf('?') + 1) : search;
    return new URLSearchParams(query);
  } catch {
    return null;
  }
};

/**
 * يقرأ `tab` من رابط. بيرجع null لأي قيمة مش في القائمة بالحرف
 * (كبيرة/عربي/مسافات/حقن)، ولو `tab` اتكررت بقيم مختلفة الرابط
 * ملتبس فبيتجاهل كله؛ التكرار بنفس القيمة مقبول.
 */
export const parseStudentDeepLink = (
  search: string | URLSearchParams | null | undefined
): ParsedStudentDeepLink | null => {
  const params = toParams(search);
  if (!params) return null;
  const values = params.getAll('tab');
  if (values.length === 0) return null;
  const [first] = values;
  if (!values.every(value => value === first)) return null;
  if (!isStudentDeepLink(first)) return null;
  return { tab: first, subTab: SUB_TAB[first], highlightFocus: first === 'focus' };
};

export const deepLinkSubTab = (
  tab: StudentDeepLink | null | undefined
): StudentDeepLinkSubTab | null => (tab ? SUB_TAB[tab] : null);

/** رابط الاختصار زي ما هو مكتوب في المانيفست */
export const studentDeepLinkUrl = (tab: StudentDeepLink): string => `/?tab=${tab}`;

/**
 * يشيل `tab` من الرابط بعد ما الرابط العميق اتنفّذ، ويسيب باقي
 * الباراميترات زي ما هي (خطوة التسجيل، دعوات، تفعيل…). لو `tab`
 * مش رابط طالب صالح أصلًا، الرابط بيرجع زي ما دخل من غير لمس.
 * الناتج بيبدأ بـ؟ أو فاضي لو مفيش باراميترات باقية.
 */
export const stripStudentDeepLinkParam = (search: string): string => {
  if (!parseStudentDeepLink(search)) return search;
  const params = toParams(search);
  if (!params) return search;
  params.delete('tab');
  const rest = params.toString();
  return rest ? `?${rest}` : '';
};

/**
 * اتجاه نص السؤال.
 *
 * الواجهة عربية (RTL)، وبنك إنجليزي أو فرنسي أو صيني جوّاها بيتقلب: رقم السؤال
 * بيروح آخر السطر، وعلامة الاستفهام والشرطة بيتقلبوا. فالنص اللاتيني بنعطيه
 * dir="ltr" ويسيب باقي الكارت RTL.
 */

/** نسبة الحروف اللاتينية في النص، والفراغ والعلامات مش حروف */
const latinShare = (value: string): number => {
  const letters = String(value ?? '').match(/\p{L}/gu);
  if (!letters || letters.length === 0) return 0;
  const latin = letters.filter(ch => /[A-Za-z]/.test(ch)).length;
  return latin / letters.length;
};

/**
 * ltr لو أغلب حروف النص لاتينية، وإلا rtl.
 * النص المخلوط (عربي وفيه مصطلح إنجليزي) بيفضل rtl لأن أكتر حروفه عربي.
 */
export const textDir = (value: string): 'ltr' | 'rtl' => (latinShare(value) > 0.5 ? 'ltr' : 'rtl');

/** خصائص جاهزة لعنصر نص: الاتجاه والمحاذاة */
export const dirProps = (value: string): { dir: 'ltr' | 'rtl'; style: { textAlign: 'left' | 'right' } } => {
  const dir = textDir(value);
  return { dir, style: { textAlign: dir === 'ltr' ? 'left' : 'right' } };
};

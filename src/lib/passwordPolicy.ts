/**
 * سياسة كلمة المرور للحسابات الجديدة فقط (الدخول للحسابات القديمة مايتأثرش).
 * المطلوب: ٨ أحرف فأكتر، مش حرف واحد متكرر، ومش من الكلمات الشائعة.
 */
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', 'password', 'password1',
  'qwertyui', 'qwerty123', 'iloveyou', 'abc12345', 'abcd1234', '12341234', '01234567', '987654321'
]);

export const MIN_PASSWORD_LENGTH = 8;

export type PasswordIssue = 'short' | 'repeated' | 'common' | null;

export const passwordIssue = (password: string): PasswordIssue => {
  if (password.length < MIN_PASSWORD_LENGTH) return 'short';
  if (new Set(password).size === 1) return 'repeated';
  if (COMMON.has(password.toLowerCase())) return 'common';
  return null;
};

export const passwordIssueMessage = (issue: PasswordIssue, isArabic: boolean): string => {
  switch (issue) {
    case 'short':
      return isArabic ? `كلمة المرور لازم ${MIN_PASSWORD_LENGTH} أحرف أو أرقام على الأقل.` : `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    case 'repeated':
      return isArabic ? 'كلمة المرور ضعيفة (حرف واحد متكرر). اختار كلمة أصعب.' : 'Password is too weak (one repeated character).';
    case 'common':
      return isArabic ? 'كلمة المرور دي شائعة جدًا وسهل تخمينها. اختار غيرها.' : 'That password is too common. Choose another.';
    default:
      return '';
  }
};

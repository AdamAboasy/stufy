/** دمج أسماء كلاسات مع حل التعارض (نفس clsx + tailwind-merge المستخدم في next-app). */
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

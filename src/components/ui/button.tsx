/**
 * زر واحد لكل اللوحة: نفس الشكل، نفس الارتفاع، نفس حلقة التركيز.
 * كل الأزرار في لوحة الأدمن والشاشات المشتركة بتستعمل المكوّن ده بدل كلاسات
 * مكتوبة بالإيد، عشان اللون الوظيفي (أحمر/أخضر) يبان كحالة مش كزينة.
 */
import React from 'react';
import { cn } from '../../lib/cn';

/** الحالة الوظيفية بس هي اللي بتغيّر اللون: أحمر للحذف، أخضر للنجاح. */
export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'dangerQuiet'
  | 'success';

/** md وsm بنفس الارتفاع (44px) عشان مساحة اللمس؛ اللي بيتغيّر الحشو وحجم الخط. */
export type ButtonSize = 'md' | 'sm' | 'icon' | 'iconSm';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-blue text-white hover:bg-brand-blue-dark',
  secondary: 'border border-line bg-surface-raised text-ink hover:bg-slate-100',
  ghost: 'border border-transparent text-slate-600 hover:bg-slate-100 hover:text-ink',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  dangerQuiet: 'border border-red-200 bg-surface-raised text-red-700 hover:bg-red-50',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700'
};

const SIZES: Record<ButtonSize, string> = {
  md: 'min-h-[44px] px-4 text-xs',
  sm: 'min-h-[44px] px-3 text-[11px]',
  icon: 'h-11 w-11 p-0',
  iconSm: 'h-9 w-9 p-0'
};

export const buttonBaseClass =
  'inline-flex items-center justify-center gap-2 rounded-xl font-bold transition-colors cursor-pointer ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 focus-visible:ring-offset-1 ' +
  'disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-inherit';

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string
): string {
  return cn(buttonBaseClass, VARIANTS[variant], SIZES[size], className);
}

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export const Button: React.FC<ButtonProps> = ({ variant = 'primary', size = 'md', className, type = 'button', ...rest }) => (
  <button type={type} className={buttonClass(variant, size, className)} {...rest} />
);
